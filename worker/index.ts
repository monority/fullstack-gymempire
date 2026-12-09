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

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    if (!env.DB) {
      return json({ error: 'Database binding DB is not configured yet.' }, 503);
    }

    const methods = API_ROUTES[pathname];
    if (!methods) {
      return json({ error: 'not_found' }, 404);
    }

    const handler = methods[request.method];
    if (!handler) {
      return json({ error: 'method_not_allowed' }, 405, {
        Allow: Object.keys(methods).join(', '),
      });
    }

    return handler({
      request,
      env: { ...env, DB: env.DB },
      params: {},
      waitUntil: () => {},
      next: () => env.ASSETS.fetch(request),
    });
  },
};
