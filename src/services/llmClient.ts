import type { AgentProfile, ProxyRequestPayload } from '../types';

export class LLMHttpError extends Error {
  status: number;
  details?: string;

  constructor(status: number, message: string, details?: string) {
    super(message);
    this.name = 'LLMHttpError';
    this.status = status;
    this.details = details;
  }
}

export interface ChatRequestOptions {
  agent: AgentProfile;
  systemPrompt: string;
  userPrompt: string;
  imagesBase64?: string[];
  stream?: boolean;
  onChunk?: (delta: string, accumulated: string) => void;
  timeoutMs?: number;
}

function parseDataUri(dataUri: string): { mimeType: string; data: string } {
  const match = dataUri.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], data: match[2] };
  }
  return { mimeType: 'image/png', data: dataUri };
}

function buildProviderPayload(opts: ChatRequestOptions): Record<string, unknown> {
  const { agent, systemPrompt, userPrompt, imagesBase64 = [] } = opts;

  if (agent.provider === 'gemini') {
    const parts: Record<string, unknown>[] = [{ text: userPrompt }];
    if (agent.supportsVision && imagesBase64.length > 0) {
      for (const img of imagesBase64) {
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
      system_instruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.4,
      },
    };
  }

  // OpenRouter & OpenAI-compatible
  const userContent: unknown =
    agent.supportsVision && imagesBase64.length > 0
      ? [
          { type: 'text', text: userPrompt },
          ...imagesBase64.map((url) => ({
            type: 'image_url',
            image_url: { url },
          })),
        ]
      : userPrompt;

  return {
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userContent },
    ],
    temperature: 0.4,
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

export async function callLLM(opts: ChatRequestOptions): Promise<string> {
  const { agent, stream = false, onChunk, timeoutMs = 60000 } = opts;

  const body: ProxyRequestPayload = {
    provider: agent.provider,
    apiKey: agent.apiKey,
    baseUrl: agent.baseUrl,
    model: agent.modelId,
    stream,
    timeoutMs,
    payload: buildProviderPayload(opts),
  };

  const res = await fetch('/api/llm-proxy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    let details = '';
    try {
      const errJson = await res.json();
      details = errJson.details || errJson.error || '';
    } catch {
      details = await res.text();
    }
    throw new LLMHttpError(
      res.status,
      `LLM request failed (${res.status})`,
      details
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

    return accumulated;
  }

  const json = await res.json();
  return extractTextFromJson(agent.provider, json);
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
      return { ok: false, message: `HTTP ${err.status}: ${err.details || err.message}` };
    }
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Connection failed',
    };
  }
}
