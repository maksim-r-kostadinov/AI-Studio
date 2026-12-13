import type { ExportedHandler } from '@cloudflare/workers-types';

/**
 * Same-origin proxy for the optional FastAPI backend.
 *
 * The Vite/Workers assets layer serves the SPA. Requests under /api/ and
 * /uploads/ are routed to this Worker first (see `assets.run_worker_first`)
 * and forwarded to BACKEND_URL. Keeping the proxy same-origin avoids CORS
 * configuration on the deployed site and lets the frontend use relative URLs.
 */
interface Env {
  BACKEND_URL?: string;
}

const HOP_BY_HOP_HEADERS = [
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
];

function jsonError(status: number, detail: string): Response {
  return new Response(JSON.stringify({ detail }), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

const MAX_REQUEST_BYTES = 10 * 1024 * 1024; // 10 MiB

/**
 * Wrap an incoming request body in a pass-through byte counter.
 *
 * The stream is forwarded as it is read, so the Worker never consumes a body
 * that it later forwards. Backpressure from the upstream fetch is preserved.
 * If the limit is exceeded, the stream errors; the proxy catch block turns
 * that into a 413 instead of a 502.
 */
function limitRequestBody(
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
): { body: ReadableStream<Uint8Array>; exceeded: () => boolean } {
  let received = 0;
  let exceeded = false;

  const limited = body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (received > maxBytes) {
          exceeded = true;
          controller.error(
            new Error('Request body exceeds the maximum allowed size.'),
          );
          return;
        }
        controller.enqueue(chunk);
      },
    }),
  );

  return { body: limited, exceeded: () => exceeded };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const isApi = url.pathname.startsWith('/api/');
    const isUpload = url.pathname.startsWith('/uploads/');

    if (!isApi && !isUpload) {
      return new Response('Not Found', { status: 404 });
    }

    const backendUrl = (env.BACKEND_URL ?? '').trim().replace(/\/+$/, '');
    if (!backendUrl) {
      return jsonError(
        503,
        'BACKEND_URL is not configured. The AI Studio UI works without the optional backend; set BACKEND_URL to enable uploads and avatar APIs.',
      );
    }

    // Reject declared-oversized requests before touching the body. Requests
    // without a trusted Content-Length are bounded while they stream below.
    const contentLengthHeader = request.headers.get('content-length');
    if (contentLengthHeader !== null) {
      const normalizedLength = contentLengthHeader.trim();
      if (!/^\d+$/.test(normalizedLength)) {
        return jsonError(400, 'Invalid Content-Length header.');
      }
      const contentLength = Number(normalizedLength);
      if (!Number.isSafeInteger(contentLength)) {
        return jsonError(400, 'Invalid Content-Length header.');
      }
      if (contentLength > MAX_REQUEST_BYTES) {
        return jsonError(413, 'Request body exceeds the maximum allowed size.');
      }
    }

    let forwardedBody: ReadableStream<Uint8Array> | null = request.body;
    let bodyLimitExceeded = () => false;
    const forwardsBody =
      request.method !== 'GET' && request.method !== 'HEAD' && request.body !== null;

    if (forwardedBody !== null && forwardsBody) {
      const limited = limitRequestBody(forwardedBody, MAX_REQUEST_BYTES);
      forwardedBody = limited.body;
      bodyLimitExceeded = limited.exceeded;
    } else if (!forwardsBody) {
      forwardedBody = null;
    }

    // /api/upload/image -> {BACKEND_URL}/upload/image
    // /uploads/foo.png   -> {BACKEND_URL}/uploads/foo.png
    const targetPath = isApi ? url.pathname.slice('/api'.length) : url.pathname;
    let target: URL;
    try {
      target = new URL(`${backendUrl}${targetPath}${url.search}`);
    } catch {
      return jsonError(500, 'BACKEND_URL is not a valid absolute URL.');
    }

    const headers = new Headers(request.headers);
    headers.delete('host');
    headers.delete('origin');
    headers.delete('referer');
    headers.delete('cookie');
    headers.delete('authorization');
    headers.delete('cf-connecting-ip');
    headers.delete('cf-ipcountry');
    headers.delete('cf-ray');
    headers.delete('x-forwarded-for');
    headers.delete('x-forwarded-host');
    headers.delete('x-forwarded-proto');
    // Add security headers
    headers.set('x-content-type-options', 'nosniff');
    headers.set('x-frame-options', 'DENY');
    headers.set('content-security-policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self';");
    for (const name of HOP_BY_HOP_HEADERS) headers.delete(name);
    headers.set('x-forwarded-host', url.host);
    headers.set('x-forwarded-proto', url.protocol.replace(':', ''));

    const init: RequestInit = {
      method: request.method,
      headers,
      redirect: 'manual',
    };
    if (forwardedBody !== null) {
      init.body = forwardedBody;
    }

    try {
      const response = await fetch(target.toString(), init);
      const responseHeaders = new Headers(response.headers);
      responseHeaders.delete('content-encoding');
      responseHeaders.delete('content-length');
      responseHeaders.delete('access-control-allow-origin');
      responseHeaders.delete('access-control-allow-credentials');
      responseHeaders.delete('set-cookie');
      responseHeaders.delete('authorization');
      responseHeaders.delete('cookie');
      for (const name of HOP_BY_HOP_HEADERS) responseHeaders.delete(name);

      // Add security headers to response
      responseHeaders.set('x-content-type-options', 'nosniff');
      responseHeaders.set('x-frame-options', 'DENY');
      responseHeaders.set('content-security-policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self';");

      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
      });
    } catch (error) {
      if (bodyLimitExceeded()) {
        return jsonError(
          413,
          'Request body exceeds the maximum allowed size.',
        );
      }
      console.error('Backend proxy request failed', error);
      return jsonError(502, 'The backend is unreachable.');
    }
  },
} satisfies ExportedHandler<Env>;
