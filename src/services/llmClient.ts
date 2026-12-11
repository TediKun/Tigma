import type { AgentProfile, ProxyRequestPayload } from '../types';

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  imagesBase64?: string[];
}

export class LLMHttpError extends Error {
  status: number;
  details?: string;

  constructor(status: number, message: string, details?: string) {
    super(details ? `${message}: ${details}` : message);
    this.name = 'LLMHttpError';
    this.status = status;
    this.details = details;
  }
}

export interface ChatRequestOptions {
  agent: AgentProfile;
  systemPrompt: string;
  userPrompt?: string;
  messages?: ChatTurn[];
  imagesBase64?: string[];
  stream?: boolean;
  onChunk?: (delta: string, accumulated: string) => void;
  timeoutMs?: number;
  maxTokens?: number;
}

function parseDataUri(dataUri: string): { mimeType: string; data: string } {
  const match = dataUri.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], data: match[2] };
  }
  return { mimeType: 'image/png', data: dataUri };
}

function extractReadableError(rawDetails: string): string {
  if (!rawDetails) return '';
  try {
    const parsed = JSON.parse(rawDetails);
    if (typeof parsed?.error?.message === 'string') return parsed.error.message;
    if (typeof parsed?.message === 'string') return parsed.message;
    if (typeof parsed?.error === 'string') return parsed.error;
  } catch {
    // Plain text error
  }
  return rawDetails.slice(0, 260);
}

function buildProviderPayload(
  opts: ChatRequestOptions,
  inlineSystemIntoUser = false
): Record<string, unknown> {
  const { agent, systemPrompt, userPrompt = '', messages, imagesBase64 = [] } = opts;

  const turns: ChatTurn[] =
    messages && messages.length > 0
      ? messages
      : [{ role: 'user', content: userPrompt, imagesBase64 }];

  if (agent.provider === 'gemini') {
    const contents = turns.map((turn, idx) => {
      const text =
        inlineSystemIntoUser && idx === 0 && systemPrompt
          ? `[System Instructions]\n${systemPrompt}\n\n[User]\n${turn.content}`
          : turn.content;
      const parts: Record<string, unknown>[] = [{ text }];
      const imgs = turn.imagesBase64 || (idx === turns.length - 1 ? imagesBase64 : []);
      if (agent.supportsVision && imgs.length > 0 && turn.role === 'user') {
        for (const img of imgs) {
          const { mimeType, data } = parseDataUri(img);
          parts.push({
            inline_data: {
              mime_type: mimeType,
              data,
            },
          });
        }
      }
      return {
        role: turn.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });

    return {
      ...(inlineSystemIntoUser || !systemPrompt
        ? {}
        : {
            system_instruction: {
              parts: [{ text: systemPrompt }],
            },
          }),
      contents,
      generationConfig: {
        temperature: 0.5,
        ...(opts.maxTokens ? { maxOutputTokens: opts.maxTokens } : {}),
      },
    };
  }

  // OpenRouter & OpenAI-compatible
  const formattedMessages: Array<Record<string, unknown>> = [];
  if (systemPrompt) {
    formattedMessages.push({ role: 'system', content: systemPrompt });
  }

  turns.forEach((turn, idx) => {
    const imgs = turn.imagesBase64 || (idx === turns.length - 1 ? imagesBase64 : []);
    if (agent.supportsVision && imgs.length > 0 && turn.role === 'user') {
      formattedMessages.push({
        role: 'user',
        content: [
          { type: 'text', text: turn.content },
          ...imgs.map((url) => ({
            type: 'image_url',
            image_url: { url },
          })),
        ],
      });
    } else {
      formattedMessages.push({
        role: turn.role,
        content: turn.content,
      });
    }
  });

  return {
    messages: formattedMessages,
    temperature: 0.5,
    ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
  };
}

function extractTextFromJson(provider: AgentProfile['provider'], json: any): string {
  if (provider === 'gemini') {
    const parts = json?.candidates?.[0]?.content?.parts;
    if (Array.isArray(parts)) {
      return parts.map((p: any) => p?.text || '').join('');
    }
    return '';
  }
  return json?.choices?.[0]?.message?.content || '';
}

function extractDeltaFromSseJson(provider: AgentProfile['provider'], json: any): string {
  if (provider === 'gemini') {
    const parts = json?.candidates?.[0]?.content?.parts;
    if (Array.isArray(parts)) {
      return parts.map((p: any) => p?.text || '').join('');
    }
    return '';
  }
  return json?.choices?.[0]?.delta?.content || '';
}

async function sendProxyRequest(
  opts: ChatRequestOptions,
  inlineSystemIntoUser = false
): Promise<Response> {
  const { agent, stream = false, timeoutMs = 60000 } = opts;

  const body: ProxyRequestPayload = {
    provider: agent.provider,
    apiKey: agent.apiKey,
    baseUrl: agent.baseUrl,
    model: agent.modelId,
    stream,
    timeoutMs,
    payload: buildProviderPayload(opts, inlineSystemIntoUser),
  };

  let res: Response;
  try {
    res = await fetch('/api/llm-proxy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw new LLMHttpError(
      0,
      'Tidak bisa menghubungi Local Proxy (/api/llm-proxy)',
      err instanceof Error ? err.message : 'Pastikan server Tigma sedang berjalan.'
    );
  }
  return res;
}

export async function callLLM(opts: ChatRequestOptions): Promise<string> {
  const { agent, stream = false, onChunk } = opts;

  let res = await sendProxyRequest(opts, false);

  // Auto-retry for Gemini 404 when Google recommends a replacement model
  if (!res.ok && agent.provider === 'gemini' && res.status === 404) {
    const errText = await res.text();
    const match = errText.match(/use\s+models\/([a-zA-Z0-9._-]+)/i);
    if (match?.[1] && match[1] !== agent.modelId.replace(/^models\//, '')) {
      const recommendedModel = match[1];
      res = await sendProxyRequest(
        { ...opts, agent: { ...agent, modelId: recommendedModel } },
        false
      );
    } else {
      const readable = extractReadableError(errText);
      throw new LLMHttpError(res.status, `AI Error (${res.status})`, readable);
    }
  }

  // Auto-retry for Gemini/Gemma models that reject `system_instruction`
  if (!res.ok && agent.provider === 'gemini' && res.status === 400) {
    const errText = await res.text();
    if (/developer instruction|system_instruction/i.test(errText)) {
      res = await sendProxyRequest(opts, true);
    } else {
      const readable = extractReadableError(errText);
      throw new LLMHttpError(res.status, `AI Error (${res.status})`, readable);
    }
  }

  if (!res.ok) {
    // Read response body ONCE as text to avoid "body stream already read"
    const rawText = await res.text();
    let details = '';
    try {
      const errJson = JSON.parse(rawText);
      details = extractReadableError(
        typeof errJson.details === 'string'
          ? errJson.details
          : errJson.error || rawText
      );
    } catch {
      details = extractReadableError(rawText);
    }
    throw new LLMHttpError(
      res.status,
      `AI Error (${res.status})`,
      details || res.statusText || 'Request failed'
    );
  }

  if (stream && res.body) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let accumulated = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const dataStr = line.slice(5).trim();
          if (!dataStr || dataStr === '[DONE]') continue;

          try {
            const parsed = JSON.parse(dataStr);
            const delta = extractDeltaFromSseJson(agent.provider, parsed);
            if (delta) {
              accumulated += delta;
              onChunk?.(delta, accumulated);
            }
          } catch {
            // Ignore partial JSON frames
          }
        }
      }
    } finally {
      reader.releaseLock();
    }

    if (!accumulated.trim()) {
      throw new LLMHttpError(502, 'Model mengembalikan respons kosong saat streaming.');
    }
    return accumulated;
  }

  const rawSuccessText = await res.text();
  let json: unknown;
  try {
    json = JSON.parse(rawSuccessText);
  } catch {
    throw new LLMHttpError(
      502,
      'Respons /api/llm-proxy bukan JSON valid',
      'Pastikan Express Local Proxy server berjalan (npm run dev atau npm start).'
    );
  }
  const text = extractTextFromJson(agent.provider, json);
  if (!text.trim()) {
    throw new LLMHttpError(502, 'Model mengembalikan respons kosong.');
  }
  return text;
}

export async function fetchAvailableModels(params: {
  provider: AgentProfile['provider'];
  apiKey: string;
  baseUrl?: string;
}): Promise<string[]> {
  const res = await fetch('/api/llm-proxy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'list_models',
      provider: params.provider,
      apiKey: params.apiKey,
      baseUrl: params.baseUrl,
    }),
  });
  const rawText = await res.text();
  if (!res.ok) {
    let details = '';
    try {
      const errJson = JSON.parse(rawText);
      details = extractReadableError(errJson.details || errJson.error || rawText);
    } catch {
      details = extractReadableError(rawText);
    }
    throw new Error(details || `Gagal mengambil daftar model (${res.status})`);
  }
  const parsed = JSON.parse(rawText);
  return Array.isArray(parsed.models) ? parsed.models : [];
}

export async function testAgentConnection(
  agent: AgentProfile
): Promise<{ ok: boolean; message: string }> {
  try {
    const reply = await callLLM({
      agent,
      systemPrompt: 'Reply with OK only.',
      userPrompt: 'Ping',
      stream: false,
      timeoutMs: 15000,
    });
    return {
      ok: true,
      message: reply.trim().slice(0, 60) || 'Connection OK',
    };
  } catch (err: unknown) {
    if (err instanceof LLMHttpError) {
      return { ok: false, message: err.message };
    }
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Connection failed',
    };
  }
}
