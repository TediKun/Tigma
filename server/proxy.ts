import express, { type Request, type Response } from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { LLMProvider, ProxyRequestPayload } from '../src/types/index.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3001);
const IS_PROD = process.env.NODE_ENV === 'production';

app.use(cors());
app.use(express.json({ limit: '25mb' }));

interface UpstreamConfig {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function buildUpstreamRequest(reqBody: ProxyRequestPayload): UpstreamConfig {
  const { provider, model, stream = false, payload } = reqBody;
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
        'HTTP-Referer': 'http://localhost:5173',
        'X-Title': 'Tigma Local Design Studio',
      },
      body: {
        ...payload,
        model,
        stream,
      },
    };
  }

  // openai_compatible (Groq, DeepSeek, Ollama, LM Studio, Together, etc.)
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

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'tigma-local-proxy',
    mode: IS_PROD ? 'production' : 'development',
    timestamp: Date.now(),
  });
});

app.post('/api/llm-proxy', async (req: Request, res: Response) => {
  const body = req.body as Partial<ProxyRequestPayload> & { action?: 'chat' | 'list_models' };

  if (!body || !body.provider) {
    res.status(400).json({
      error: 'Invalid proxy payload. Required field: provider.',
    });
    return;
  }

  const validProviders: LLMProvider[] = ['gemini', 'openrouter', 'openai_compatible'];
  if (!validProviders.includes(body.provider)) {
    res.status(400).json({ error: `Unsupported provider: ${String(body.provider)}` });
    return;
  }

  if (body.provider !== 'openai_compatible' && !body.apiKey) {
    res.status(400).json({ error: `Missing apiKey for provider: ${body.provider}` });
    return;
  }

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
        res.status(upstreamRes.status).json({
          error: `Failed to fetch models (${upstreamRes.status})`,
          details: text,
        });
        return;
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
      res.json({ models });
    } catch (err: unknown) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to list models',
      });
    }
    return;
  }

  if (!body.model || !body.payload) {
    res.status(400).json({
      error: 'Invalid proxy payload. Required fields: provider, model, payload.',
    });
    return;
  }

  const timeoutMs = Math.min(Math.max(Number(body.timeoutMs) || 60000, 5000), 180000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  // Abort upstream ONLY if client response socket disconnects prematurely
  // (Note: req.on('close') fires as soon as request body finishes parsing in Node 18+!)
  res.on('close', () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  });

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
      signal: controller.signal,
    });

    if (!upstreamRes.ok) {
      const errorText = await upstreamRes.text();
      res.status(upstreamRes.status).json({
        error: `Upstream ${body.provider} error (${upstreamRes.status})`,
        status: upstreamRes.status,
        details: errorText,
      });
      return;
    }

    if (body.stream && upstreamRes.body) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const reader = upstreamRes.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            res.write(Buffer.from(value));
          }
        }
      } finally {
        reader.releaseLock();
        res.end();
      }
      return;
    }

    const contentType = upstreamRes.headers.get('content-type') || 'application/json';
    const text = await upstreamRes.text();
    res.status(upstreamRes.status).setHeader('Content-Type', contentType).send(text);
  } catch (err: unknown) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    if (isAbort) {
      if (!res.headersSent) {
        res.status(504).json({ error: 'Upstream request timed out', status: 504 });
      } else {
        res.end();
      }
      return;
    }

    const message = err instanceof Error ? err.message : 'Unknown proxy error';
    if (!res.headersSent) {
      res.status(502).json({ error: message, status: 502 });
    } else {
      res.end();
    }
  } finally {
    clearTimeout(timer);
  }
});

// Serve static production build when NODE_ENV=production
if (IS_PROD) {
  const distDir = path.resolve(__dirname, '../dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }
}

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[Tigma Proxy] Listening on http://127.0.0.1:${PORT} (${IS_PROD ? 'prod' : 'dev'})`);
});
