import { json, type PagesFunction } from '../functions/api/_lib/session';
import type { D1Database, Env } from '../functions/api/_lib/types';
import { onRequestPost as loginPost } from '../functions/api/auth/login';
import { onRequestPost as logoutPost } from '../functions/api/auth/logout';
import { onRequestGet as meGet } from '../functions/api/auth/me';
import { onRequestPost as registerPost } from '../functions/api/auth/register';
import { onRequestGet as syncGet, onRequestPut as syncPut } from '../functions/api/sync';

interface AssetsFetcher {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
}

export interface WorkerEnv extends Omit<Env, 'DB'> {
  DB?: D1Database;
  ASSETS: AssetsFetcher;
}

const API_ROUTES: Record<string, Record<string, PagesFunction>> = {
  '/api/auth/register': { POST: registerPost },
  '/api/auth/login': { POST: loginPost },
  '/api/auth/logout': { POST: logoutPost },
  '/api/auth/me': { GET: meGet },
  '/api/sync': { GET: syncGet, PUT: syncPut },
};

const MUTATING_METHODS = new Set(['POST', 'PUT', 'DELETE']);
const JSON_REQUIRED_ROUTES = new Set([
  'POST /api/auth/register',
  'POST /api/auth/login',
  'PUT /api/sync',
]);

function withSecurityHeaders(response: Response, isApi: boolean): Response {
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  if (isApi) {
    headers.set('Cache-Control', 'no-store');
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function isAllowedOrigin(request: Request, expectedOrigin: string): boolean {
  const origin = request.headers.get('Origin');
  if (origin !== null) {
    return origin === expectedOrigin;
  }
  const referer = request.headers.get('Referer');
  if (!referer) return false;
  try {
    return new URL(referer).origin === expectedOrigin;
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    if (!pathname.startsWith('/api/')) {
      return withSecurityHeaders(await env.ASSETS.fetch(request), false);
    }

    try {
      if (MUTATING_METHODS.has(request.method) && !isAllowedOrigin(request, url.origin)) {
        return withSecurityHeaders(json({ error: 'forbidden_origin' }, 403), true);
      }

      const methods = API_ROUTES[pathname];
      if (!methods) {
        return withSecurityHeaders(json({ error: 'not_found' }, 404), true);
      }

      const handler = methods[request.method];
      if (!handler) {
        return withSecurityHeaders(
          json({ error: 'method_not_allowed' }, 405, {
            Allow: Object.keys(methods).join(', '),
          }),
          true
        );
      }

      if (JSON_REQUIRED_ROUTES.has(`${request.method} ${pathname}`)) {
        const contentType = request.headers.get('Content-Type') ?? '';
        if (!contentType.toLowerCase().includes('application/json')) {
          return withSecurityHeaders(json({ error: 'unsupported_media_type' }, 415), true);
        }
      }

      if (!env.DB) {
        return withSecurityHeaders(
          json({ error: 'Database binding DB is not configured yet.' }, 503),
          true
        );
      }

      const response = await handler({
        request,
        env: { ...env, DB: env.DB },
        params: {},
        waitUntil: () => {},
        next: () => env.ASSETS.fetch(request),
      });
      return withSecurityHeaders(response, true);
    } catch {
      return withSecurityHeaders(json({ error: 'internal_error' }, 500), true);
    }
  },
};
