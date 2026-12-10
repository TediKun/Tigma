export const config = {
  runtime: 'edge',
};

type LLMProvider = 'gemini' | 'openrouter' | 'openai_compatible';

interface ProxyBody {
  action?: 'chat' | 'list_models';
  provider: LLMProvider;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  stream?: boolean;
  timeoutMs?: number;
  payload?: Record<string, unknown>;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function jsonResponse(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS,
    },
  });
}

function buildUpstreamRequest(reqBody: ProxyBody): {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
} {
  const { provider, stream = false, payload = {} } = reqBody;
  const model = reqBody.model || '';
  const apiKey = (reqBody.apiKey || '').trim();
  const baseUrl = reqBody.baseUrl?.trim();

  if (provider === 'gemini') {
    const cleanModel = model.replace(/^models\//, '');
    const action = stream ? 'streamGenerateContent?alt=sse' : 'generateContent';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:${action}`;
    return {
      url,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: payload,
    };
  }

  if (provider === 'openrouter') {
    return {
      url: 'https://openrouter.ai/api/v1/chat/completions',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': 'https://tigma.vercel.app',
        'X-Title': 'Tigma AI Design Studio',
      },
      body: {
        ...payload,
        model,
        stream,
      },
    };
  }

  const normalizedBase = (baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const endpoint = normalizedBase.endsWith('/chat/completions')
    ? normalizedBase
    : `${normalizedBase}/chat/completions`;

  return {
    url: endpoint,
    headers: {
      'Content-Type': 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: {
      ...payload,
      model,
      stream,
    },
  };
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed. Use POST.' }, 405);
  }

  let body: Partial<ProxyBody>;
  try {
    body = (await req.json()) as Partial<ProxyBody>;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  if (!body || !body.provider) {
    return jsonResponse({ error: 'Invalid proxy payload. Required field: provider.' }, 400);
  }

  const validProviders: LLMProvider[] = ['gemini', 'openrouter', 'openai_compatible'];
  if (!validProviders.includes(body.provider)) {
    return jsonResponse({ error: `Unsupported provider: ${String(body.provider)}` }, 400);
  }

  if (body.provider !== 'openai_compatible' && !body.apiKey?.trim()) {
    return jsonResponse({ error: `Missing apiKey for provider: ${body.provider}` }, 400);
  }

  // Action: list live available models for the user's API key
  if (body.action === 'list_models') {
    try {
      const apiKey = (body.apiKey || '').trim();
      let url = '';
      const headers: Record<string, string> = {};

      if (body.provider === 'gemini') {
        url = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100';
        headers['x-goog-api-key'] = apiKey;
      } else if (body.provider === 'openrouter') {
        url = 'https://openrouter.ai/api/v1/models';
        if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      } else {
        const normalizedBase = (body.baseUrl || 'https://api.openai.com/v1')
          .trim()
          .replace(/\/+$/, '')
          .replace(/\/chat\/completions$/, '');
        url = `${normalizedBase}/models`;
        if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      }

      const upstreamRes = await fetch(url, { method: 'GET', headers });
      const text = await upstreamRes.text();
      if (!upstreamRes.ok) {
        return jsonResponse(
          { error: `Failed to fetch models (${upstreamRes.status})`, details: text },
          upstreamRes.status
        );
      }

      const parsed = JSON.parse(text);
      let models: string[] = [];
      if (body.provider === 'gemini' && Array.isArray(parsed.models)) {
        models = parsed.models
          .filter(
            (m: any) =>
              Array.isArray(m.supportedGenerationMethods) &&
              m.supportedGenerationMethods.includes('generateContent')
          )
          .map((m: any) => String(m.name || '').replace(/^models\//, ''))
          .filter(Boolean);
      } else if (Array.isArray(parsed.data)) {
        models = parsed.data.map((m: any) => String(m.id || '')).filter(Boolean);
      }

      return jsonResponse({ models }, 200);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to list models';
      return jsonResponse({ error: message }, 502);
    }
  }

  if (!body.model || !body.payload) {
    return jsonResponse(
      { error: 'Invalid proxy payload. Required fields: provider, model, payload.' },
      400
    );
  }

  try {
    const upstream = buildUpstreamRequest({
      provider: body.provider,
      apiKey: body.apiKey || '',
      baseUrl: body.baseUrl,
      model: body.model,
      stream: Boolean(body.stream),
      payload: body.payload,
    });

    const upstreamRes = await fetch(upstream.url, {
      method: 'POST',
      headers: upstream.headers,
      body: JSON.stringify(upstream.body),
    });

    if (!upstreamRes.ok) {
      const errorText = await upstreamRes.text();
      return jsonResponse(
        {
          error: `Upstream ${body.provider} error (${upstreamRes.status})`,
          status: upstreamRes.status,
          details: errorText,
        },
        upstreamRes.status
      );
    }

    if (body.stream && upstreamRes.body) {
      return new Response(upstreamRes.body, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          ...CORS_HEADERS,
        },
      });
    }

    const contentType = upstreamRes.headers.get('content-type') || 'application/json';
    const text = await upstreamRes.text();
    return new Response(text, {
      status: upstreamRes.status,
      headers: {
        'Content-Type': contentType,
        ...CORS_HEADERS,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown proxy error';
    return jsonResponse({ error: message, status: 502 }, 502);
  }
}
