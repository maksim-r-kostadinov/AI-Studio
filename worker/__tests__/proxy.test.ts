import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import worker from '../index';

interface Env {
  BACKEND_URL?: string;
}

const BASE_URL = 'https://studio.example';
const BACKEND_ENV: Env = { BACKEND_URL: 'https://api.example.com' };
const MAX_BYTES = 10 * 1024 * 1024;

type FetchMock = ReturnType<typeof vi.fn>;

let fetchMock: FetchMock;

function jsonResponse(status = 200, body: unknown = { ok: true }): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'x-upstream': 'yes' },
  });
}

async function readBody(init?: RequestInit): Promise<Uint8Array> {
  if (!init?.body) return new Uint8Array();
  return new Uint8Array(await new Response(init.body).arrayBuffer());
}

function streamOf(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

function streamedRequest(
  method: string,
  chunks: Uint8Array[],
  headers: HeadersInit = {},
): Request {
  const init: RequestInit & { duplex: 'half' } = {
    method,
    body: streamOf(chunks),
    headers,
    duplex: 'half',
  };
  return new Request(`${BASE_URL}/api/upload/image`, init);
}

beforeEach(() => {
  fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    const body = await readBody(init);
    return jsonResponse(200, { received: body.byteLength });
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Worker proxy request handling', () => {
  it('forwards an ordinary GET without a body', async () => {
    const response = await worker.fetch(
      new Request(`${BASE_URL}/api/health`),
      BACKEND_ENV,
    );

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0][1] as RequestInit | undefined;
    expect(init?.body ?? null).toBeNull();
  });

  it('handles a POST with a null request body', async () => {
    const response = await worker.fetch(
      new Request(`${BASE_URL}/api/upload/image`, { method: 'POST' }),
      BACKEND_ENV,
    );

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0][1] as RequestInit | undefined;
    expect(init?.body ?? null).toBeNull();
  });

  it('rejects a declared Content-Length over the limit without forwarding', async () => {
    const response = await worker.fetch(
      streamedRequest('POST', [new Uint8Array(1)], {
        'content-length': String(MAX_BYTES + 1),
      }),
      BACKEND_ENV,
    );

    expect(response.status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects an invalid Content-Length header', async () => {
    const response = await worker.fetch(
      streamedRequest('POST', [new Uint8Array(1)], {
        'content-length': 'not-a-number',
      }),
      BACKEND_ENV,
    );

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('forwards a streamed body without Content-Length intact', async () => {
    const payload = new TextEncoder().encode('hello streamed body');
    const response = await worker.fetch(
      streamedRequest('POST', [payload.slice(0, 4), payload.slice(4)]),
      BACKEND_ENV,
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      received: payload.byteLength,
    });
  });

  it('forwards a chunked body under the limit intact', async () => {
    const payload = new TextEncoder().encode('chunked body');
    const response = await worker.fetch(
      streamedRequest('POST', [payload], {
        'transfer-encoding': 'chunked',
      }),
      BACKEND_ENV,
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      received: payload.byteLength,
    });
  });

  it('returns 413 for a streamed body over the limit', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const chunks = Array.from(
      { length: 10 },
      () => new Uint8Array(1024 * 1024),
    );
    chunks.push(new Uint8Array(1));

    const response = await worker.fetch(
      streamedRequest('POST', chunks),
      BACKEND_ENV,
    );

    expect(response.status).toBe(413);
  });

  it('enforces the limit when Content-Length understates the body', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const chunks = Array.from(
      { length: 10 },
      () => new Uint8Array(1024 * 1024),
    );
    chunks.push(new Uint8Array(1));

    const response = await worker.fetch(
      streamedRequest('POST', chunks, { 'content-length': '1' }),
      BACKEND_ENV,
    );

    expect(response.status).toBe(413);
  });

  it('forwards a body of exactly 10 MiB', async () => {
    const chunks = Array.from(
      { length: 10 },
      () => new Uint8Array(1024 * 1024),
    );

    const response = await worker.fetch(
      streamedRequest('POST', chunks, {
        'content-length': String(MAX_BYTES),
      }),
      BACKEND_ENV,
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ received: MAX_BYTES });
  });

  it('returns 503 when BACKEND_URL is empty', async () => {
    const response = await worker.fetch(
      new Request(`${BASE_URL}/api/health`),
      { BACKEND_URL: '' },
    );

    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('forwards session credentials and preserves Set-Cookie', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'set-cookie':
            'ai_studio_session=test-token; HttpOnly; Path=/; SameSite=lax',
        },
      }),
    );

    const response = await worker.fetch(
      new Request(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: {
          authorization: 'Bearer test-token',
          cookie: 'ai_studio_session=test-token',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ email: 'user@example.com', password: 'secret' }),
      }),
      BACKEND_ENV,
    );

    expect(response.status).toBe(200);
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const sent = new Headers(init.headers);
    expect(sent.get('authorization')).toBe('Bearer test-token');
    expect(sent.get('cookie')).toBe('ai_studio_session=test-token');
    expect(response.headers.get('set-cookie')).toContain(
      'ai_studio_session=test-token',
    );
  });

  it('forwards session headers and adds proxy and security headers', async () => {
    const response = await worker.fetch(
      new Request(`${BASE_URL}/api/health`, {
        headers: {
          authorization: 'Bearer test-token',
          cookie: 'session=test',
          origin: 'https://evil.example',
          'x-custom': 'preserved',
        },
      }),
      BACKEND_ENV,
    );

    expect(response.status).toBe(200);
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const sent = new Headers(init.headers);
    expect(sent.get('authorization')).toBe('Bearer test-token');
    expect(sent.get('cookie')).toBe('session=test');
    expect(sent.get('origin')).toBeNull();
    expect(sent.get('x-custom')).toBe('preserved');
    expect(sent.get('x-forwarded-host')).toBe('studio.example');
    expect(sent.get('x-forwarded-proto')).toBe('https');

    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('x-frame-options')).toBe('DENY');
    expect(response.headers.get('content-security-policy')).toContain(
      "default-src 'self'",
    );
  });
});
