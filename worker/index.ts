import type { ExportedHandler } from '@cloudflare/workers-types';

// Simplified worker for local development (R2 disabled)

// Process-like object with PORT for local dev
const process = { env: {} as any };

export default {
  async fetch(request: Request, _env: any, _ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    
    // Handle API routes via FastAPI backend
    if (url.pathname.startsWith('/api/')) {
      try {
        const baseUrl = 'https://backend.example.com';
        const response = await fetch(`${baseUrl}${url.pathname}`, {
          method: request.method,
          headers: request.headers,
        });
        
        // Forward CORS headers from backend
        const newHeaders = new Headers();
        for (const [key, value] of response.headers) {
          if (!['cf-request-id', 'cf-ray', 'server'].includes(key)) {
            newHeaders.set(key, value);
          }
        }
        
        return new Response(response.body, {
          status: response.status,
          headers: newHeaders,
        });
      } catch (error) {
        console.error('API fetch error:', error);
        return new Response('Backend unavailable', { status: 503 });
      }
    }
    
    // Serve static files from local dev server or Vite build
    if (url.pathname.startsWith('/')) {
      const path = url.pathname + url.search;
      
      try {
        // Try local development server first
        const port = parseInt(process.env.PORT || '5173', 10);
        const staticFile = await fetch(`http://localhost:${port}${path}`, { 
          method: request.method,
          headers: request.headers,
        });
        
        if (staticFile.ok) return new Response(staticFile.body, {
          status: staticFile.status,
          headers: new Headers(Object.entries(staticFile.headers)),
        });
      } catch (e) {
        console.error('Static file fetch error:', e);
      }
      
      // Return a simple HTML page for SPA fallback
      if (url.pathname === '/') {
        return new Response('<html><body><h1>AI Studio - Virtual Fashion Try-On</h1></body></html>', { status: 200 });
      }
      return new Response(null, { status: 404 });
    }
    
    return new Response(null, { status: 404 });
  },
  
  async scheduled(_trigger: any, _env: any, _ctx: ExecutionContext): Promise<void> {
    console.log('Cron trigger:', _trigger);
  }
} satisfies ExportedHandler<any>;

export type Env = any;
