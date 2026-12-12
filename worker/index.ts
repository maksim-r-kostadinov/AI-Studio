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
    headers.delete('cf-connecting-ip');
    headers.delete('cf-ipcountry');
    headers.delete('cf-ray');
    headers.delete('x-forwarded-for');
    headers.delete('x-forwarded-host');
    headers.delete('x-forwarded-proto');
    for (const name of HOP_BY_HOP_HEADERS) headers.delete(name);
    headers.set('x-forwarded-host', url.host);
    headers.set('x-forwarded-proto', url.protocol.replace(':', ''));

    const init: RequestInit = {
      method: request.method,
      headers,
      redirect: 'manual',
    };
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      init.body = request.body;
    }

    try {
      const response = await fetch(target.toString(), init);
      const responseHeaders = new Headers(response.headers);
      responseHeaders.delete('content-encoding');
      responseHeaders.delete('content-length');
      responseHeaders.delete('access-control-allow-origin');
      responseHeaders.delete('access-control-allow-credentials');
      for (const name of HOP_BY_HOP_HEADERS) responseHeaders.delete(name);

      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
      });
    } catch (error) {
      console.error('Backend proxy request failed', error);
      return jsonError(502, 'The backend is unreachable.');
    }
  },
} satisfies ExportedHandler<Env>;
