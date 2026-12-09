import { describe, expect, it, vi } from 'vitest';
import worker, { type WorkerEnv } from '../../../worker/index';
import { checkRateLimit, getClientIp, rateLimitResponse } from '../_lib/rate-limit';
import { createSession, readJson } from '../_lib/session';
import type { D1Database, D1PreparedStatement, D1Result } from '../_lib/types';
import { onRequestPost as loginPost } from '../auth/login';
import { onRequestPost as registerPost } from '../auth/register';
import { isSafeJsonValue, isValidSnapshotPayload, onRequestPut as syncPut } from '../sync';

interface MockRateLimitRow {
  key: string;
  count: number;
  reset_at: number;
}

interface MockUserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  created_at: string;
}

interface MockSessionRow {
  token_hash: string;
  user_id: string;
  expires_at: number;
  created_at: string;
}

function createMockDb(options?: {
  users?: MockUserRow[];
  sessions?: MockSessionRow[];
  throwOnPrepare?: boolean;
}): D1Database & {
  rateLimits: Map<string, MockRateLimitRow>;
  users: MockUserRow[];
  sessions: MockSessionRow[];
} {
  const rateLimits = new Map<string, MockRateLimitRow>();
  const users: MockUserRow[] = [...(options?.users ?? [])];
  const sessions: MockSessionRow[] = [...(options?.sessions ?? [])];

  const db = {
    rateLimits,
    users,
    sessions,
    prepare(query: string): D1PreparedStatement {
      if (options?.throwOnPrepare) {
        throw new Error('SQLITE_ERROR: simulated internal failure');
      }
      let params: unknown[] = [];

      const executeFirst = async <T>(): Promise<T | null> => {
        if (query.includes('INSERT INTO rate_limits')) {
          const [key, nextResetAt, nowSec, _nowSec2, nextResetAt2] = params as [
            string,
            number,
            number,
            number,
            number,
          ];
          const existing = rateLimits.get(key);
          if (!existing) {
            const row = { key, count: 1, reset_at: nextResetAt };
            rateLimits.set(key, row);
            return { count: row.count, reset_at: row.reset_at } as T;
          }
          if (existing.reset_at <= nowSec) {
            existing.count = 1;
            existing.reset_at = nextResetAt2;
          } else {
            existing.count += 1;
          }
          return { count: existing.count, reset_at: existing.reset_at } as T;
        }

        if (query.includes('SELECT COUNT(*) AS count FROM users')) {
          return { count: users.length } as T;
        }

        if (query.includes('SELECT id FROM users WHERE email = ?')) {
          const [email] = params as [string];
          const found = users.find((u) => u.email === email);
          return found ? ({ id: found.id } as T) : null;
        }

        if (query.includes('SELECT id, email, name, password_hash FROM users WHERE email = ?')) {
          const [email] = params as [string];
          const found = users.find((u) => u.email === email);
          return found ? ({ ...found } as T) : null;
        }

        if (query.includes('FROM auth_sessions s JOIN users u')) {
          const [tokenHash] = params as [string];
          const session = sessions.find((s) => s.token_hash === tokenHash);
          if (!session) return null;
          const user = users.find((u) => u.id === session.user_id);
          if (!user) return null;
          return {
            id: user.id,
            email: user.email,
            name: user.name,
            expires_at: session.expires_at,
          } as T;
        }

        return null;
      };

      const executeRun = async <T>(): Promise<D1Result<T>> => {
        if (query.includes('DELETE FROM rate_limits WHERE reset_at <= ?')) {
          const [nowSec] = params as [number];
          for (const [k, v] of rateLimits.entries()) {
            if (v.reset_at <= nowSec) rateLimits.delete(k);
          }
          return { success: true };
        }

        if (query.includes('DELETE FROM auth_sessions WHERE user_id = ? AND expires_at <= ?')) {
          const [userId, nowSec] = params as [string, number];
          for (let i = sessions.length - 1; i >= 0; i--) {
            if (sessions[i].user_id === userId && sessions[i].expires_at <= nowSec) {
              sessions.splice(i, 1);
            }
          }
          return { success: true };
        }

        if (query.includes('DELETE FROM auth_sessions') && query.includes('token_hash NOT IN')) {
          const [userId, _userId2, keepLimit] = params as [string, string, number];
          const userSessions = sessions
            .filter((s) => s.user_id === userId)
            .sort(
              (a, b) => b.expires_at - a.expires_at || b.created_at.localeCompare(a.created_at)
            );
          const keepHashes = new Set(userSessions.slice(0, keepLimit).map((s) => s.token_hash));
          for (let i = sessions.length - 1; i >= 0; i--) {
            if (sessions[i].user_id === userId && !keepHashes.has(sessions[i].token_hash)) {
              sessions.splice(i, 1);
            }
          }
          return { success: true };
        }

        if (query.includes('INSERT INTO auth_sessions')) {
          const [tokenHash, userId, expiresAt, createdAt] = params as [
            string,
            string,
            number,
            string,
          ];
          sessions.push({
            token_hash: tokenHash,
            user_id: userId,
            expires_at: expiresAt,
            created_at: createdAt,
          });
          return { success: true };
        }

        if (query.includes('INSERT INTO users')) {
          const [id, email, name, passwordHash, createdAt] = params as [
            string,
            string,
            string,
            string,
            string,
          ];
          users.push({ id, email, name, password_hash: passwordHash, created_at: createdAt });
          return { success: true };
        }

        return { success: true };
      };

      const stmt: D1PreparedStatement = {
        bind(...values: unknown[]) {
          params = values;
          return stmt;
        },
        first: executeFirst,
        run: executeRun,
        all: async <T>(): Promise<D1Result<T>> => ({ success: true, results: [] }),
      };
      return stmt;
    },
  };

  return db;
}

describe('rate-limit', () => {
  it('allows requests within limit and blocks once exceeded with Retry-After', async () => {
    const db = createMockDb();
    const now = 1_700_000_000;

    for (let i = 0; i < 5; i++) {
      const res = await checkRateLimit(db, 'register:1.2.3.4', 5, 900, now + i);
      expect(res).toEqual({ allowed: true, retryAfter: 0 });
    }

    const blocked = await checkRateLimit(db, 'register:1.2.3.4', 5, 900, now + 10);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfter).toBe(890);

    const response = rateLimitResponse(blocked.retryAfter);
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('890');
    expect(await response.json()).toEqual({ error: 'rate_limited' });
  });

  it('resets counter once window expires', async () => {
    const db = createMockDb();
    const now = 1_700_000_000;

    await checkRateLimit(db, 'login:ip:1.2.3.4', 2, 60, now);
    await checkRateLimit(db, 'login:ip:1.2.3.4', 2, 60, now + 5);
    const blocked = await checkRateLimit(db, 'login:ip:1.2.3.4', 2, 60, now + 10);
    expect(blocked.allowed).toBe(false);

    const afterWindow = await checkRateLimit(db, 'login:ip:1.2.3.4', 2, 60, now + 60);
    expect(afterWindow).toEqual({ allowed: true, retryAfter: 0 });
  });

  it('extracts CF-Connecting-IP or falls back to unknown', () => {
    const reqWithIp = new Request('https://gym.example/api/auth/login', {
      headers: { 'CF-Connecting-IP': ' 203.0.113.7 ' },
    });
    const reqWithoutIp = new Request('https://gym.example/api/auth/login');
    expect(getClientIp(reqWithIp)).toBe('203.0.113.7');
    expect(getClientIp(reqWithoutIp)).toBe('unknown');
  });
});

describe('readJson size guard', () => {
  it('accepts valid JSON within 8192 bytes', async () => {
    const payload = JSON.stringify({ email: 'alex@example.com', password: 'secretpassword' });
    const req = new Request('https://gym.example/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    });
    expect(await readJson(req)).toEqual({ email: 'alex@example.com', password: 'secretpassword' });
  });

  it('rejects bodies larger than 8192 bytes before parsing', async () => {
    const oversized = JSON.stringify({ padding: 'a'.repeat(8200) });
    const req = new Request('https://gym.example/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: oversized,
    });
    expect(await readJson(req)).toBeNull();
  });

  it('rejects requests whose Content-Length exceeds maxBytes', async () => {
    const req = new Request('https://gym.example/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': '99999' },
      body: '{"ok":true}',
    });
    expect(await readJson(req)).toBeNull();
  });
});

describe('session hygiene', () => {
  it('purges expired sessions and caps active sessions at 10 per user', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const db = createMockDb({
      sessions: [
        {
          token_hash: 'expired-1',
          user_id: 'u1',
          expires_at: nowSec - 10,
          created_at: '2026-01-01T00:00:00.000Z',
        },
        ...Array.from({ length: 11 }, (_, i) => ({
          token_hash: `active-${i}`,
          user_id: 'u1',
          expires_at: nowSec + 1000 + i,
          created_at: `2026-02-${String(i + 1).padStart(2, '0')}T00:00:00.000Z`,
        })),
      ],
    });

    await createSession(db, 'u1');

    const userSessions = db.sessions.filter((s) => s.user_id === 'u1');
    expect(userSessions).toHaveLength(10);
    expect(userSessions.some((s) => s.token_hash === 'expired-1')).toBe(false);
    expect(userSessions.some((s) => s.token_hash === 'active-0')).toBe(false);
    expect(userSessions.some((s) => s.token_hash === 'active-1')).toBe(false);
  });
});

describe('sync snapshot anti-pollution & validation', () => {
  it('accepts valid whitelisted snapshot payloads', () => {
    expect(
      isValidSnapshotPayload({
        version: 1,
        exportedAt: '2026-12-09T10:00:00.000Z',
        sessions: [{ id: 's1', exercises: [{ name: 'Squat', sets: [{ reps: 5, weight: 100 }] }] }],
        exercises: [],
        progress: [],
        body: [],
        bodyRecords: [],
        settings: { unit: 'kg' },
      })
    ).toBe(true);
  });

  it('rejects unknown top-level keys and non-array sessions/exercises', () => {
    expect(isValidSnapshotPayload({ version: 1, extraAdminFlag: true })).toBe(false);
    expect(isValidSnapshotPayload({ version: 1, sessions: { bad: true } })).toBe(false);
    expect(isValidSnapshotPayload({ version: 1, exercises: 'bad' })).toBe(false);
  });

  it('recursively rejects __proto__, constructor, prototype keys and depth > 12', () => {
    const protoJson = JSON.parse(
      '{"version":1,"settings":{"__proto__":{"polluted":true}}}'
    ) as unknown;
    const constructorJson = JSON.parse(
      '{"version":1,"sessions":[{"constructor":{"prototype":{"polluted":true}}}]}'
    ) as unknown;
    const prototypeJson = JSON.parse(
      '{"version":1,"body":[{"nested":{"prototype":{"x":1}}}]}'
    ) as unknown;

    expect(isValidSnapshotPayload(protoJson)).toBe(false);
    expect(isValidSnapshotPayload(constructorJson)).toBe(false);
    expect(isValidSnapshotPayload(prototypeJson)).toBe(false);

    let deep: Record<string, unknown> = { leaf: true };
    for (let i = 0; i < 13; i++) {
      deep = { child: deep };
    }
    expect(isSafeJsonValue(deep)).toBe(false);
    expect(isValidSnapshotPayload({ version: 1, settings: deep })).toBe(false);
  });

  it('rejects polluted PUT /api/sync payloads with 400', async () => {
    const db = createMockDb({
      users: [
        {
          id: 'u1',
          email: 'alex@example.com',
          name: 'Alex',
          password_hash: 'unused',
          created_at: '2026-12-09T00:00:00.000Z',
        },
      ],
    });
    const token = await createSession(db, 'u1');

    const res = await syncPut({
      request: new Request('https://gym.example/api/sync', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `gym_session=${token}`,
        },
        body: '{"payload":{"version":1,"settings":{"__proto__":{"isAdmin":true}}}}',
      }),
      env: { DB: db },
      params: {},
      waitUntil: () => {},
      next: async () => new Response(),
    });

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_payload' });
  });
});

describe('worker CSRF, Content-Type, security headers & global error handler', () => {
  function makeWorkerEnv(db?: D1Database): WorkerEnv {
    return {
      DB: db,
      ASSETS: {
        fetch: async () => new Response('<html>ok</html>', { status: 200 }),
      },
    };
  }

  it('rejects mutating /api/* requests with foreign or missing Origin/Referer', async () => {
    const env = makeWorkerEnv(createMockDb());

    const evilOriginReq = new Request('https://gym.example/api/auth/login', {
      method: 'POST',
      headers: {
        Origin: 'https://evil.example',
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    const r1 = await worker.fetch(evilOriginReq, env);
    expect(r1.status).toBe(403);
    expect(await r1.json()).toEqual({ error: 'forbidden_origin' });

    const missingHeadersReq = new Request('https://gym.example/api/sync', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const r2 = await worker.fetch(missingHeadersReq, env);
    expect(r2.status).toBe(403);

    const evilRefererReq = new Request('https://gym.example/api/auth/logout', {
      method: 'POST',
      headers: { Referer: 'https://evil.example/form.html' },
    });
    const r3 = await worker.fetch(evilRefererReq, env);
    expect(r3.status).toBe(403);

    const sameRefererReq = new Request('https://gym.example/api/auth/logout', {
      method: 'POST',
      headers: { Referer: 'https://gym.example/settings' },
    });
    const r4 = await worker.fetch(sameRefererReq, env);
    expect(r4.status).toBe(200);
  });

  it('requires application/json Content-Type on register, login and sync PUT', async () => {
    const env = makeWorkerEnv(createMockDb());
    const req = new Request('https://gym.example/api/auth/login', {
      method: 'POST',
      headers: {
        Origin: 'https://gym.example',
        'Content-Type': 'text/plain',
      },
      body: '{"email":"a@b.c","password":"password123"}',
    });

    const res = await worker.fetch(req, env);
    expect(res.status).toBe(415);
    expect(await res.json()).toEqual({ error: 'unsupported_media_type' });
  });

  it('attaches security headers to both asset and API responses and catches unexpected errors', async () => {
    const assetRes = await worker.fetch(
      new Request('https://gym.example/'),
      makeWorkerEnv(createMockDb())
    );
    expect(assetRes.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(assetRes.headers.get('X-Frame-Options')).toBe('DENY');
    expect(assetRes.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(assetRes.headers.get('Permissions-Policy')).toBe(
      'camera=(), microphone=(), geolocation=()'
    );
    expect(assetRes.headers.get('Strict-Transport-Security')).toBe(
      'max-age=31536000; includeSubDomains'
    );

    const brokenDb = createMockDb({ throwOnPrepare: true });
    const apiRes = await worker.fetch(
      new Request('https://gym.example/api/auth/me'),
      makeWorkerEnv(brokenDb)
    );
    expect(apiRes.status).toBe(401); // no cookie -> unauthorized 401 without hitting DB
    expect(apiRes.headers.get('Cache-Control')).toBe('no-store');

    const crashRes = await worker.fetch(
      new Request('https://gym.example/api/auth/login', {
        method: 'POST',
        headers: {
          Origin: 'https://gym.example',
          'Content-Type': 'application/json',
        },
        body: '{"email":"a@b.c","password":"password123"}',
      }),
      makeWorkerEnv(brokenDb)
    );
    expect(crashRes.status).toBe(500);
    expect(crashRes.headers.get('Cache-Control')).toBe('no-store');
    expect(crashRes.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(await crashRes.json()).toEqual({ error: 'internal_error' });
  });
});

describe('register & login hardening', () => {
  it('enforces MAX_USERS cap and rejects control characters or angle brackets in name', async () => {
    const db = createMockDb({
      users: [
        {
          id: 'u1',
          email: 'one@example.com',
          name: 'One',
          password_hash: 'h',
          created_at: '2026-12-09T00:00:00.000Z',
        },
      ],
    });

    const badNameRes = await registerPost({
      request: new Request('https://gym.example/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.1' },
        body: JSON.stringify({
          email: 'two@example.com',
          name: '<script>alert(1)</script>',
          password: 'password123',
        }),
      }),
      env: { DB: db, MAX_USERS: '10' },
      params: {},
      waitUntil: () => {},
      next: async () => new Response(),
    });
    expect(badNameRes.status).toBe(400);

    const ctrlNameRes = await registerPost({
      request: new Request('https://gym.example/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.2' },
        body: JSON.stringify({
          email: 'two@example.com',
          name: 'Bad\u0000Name',
          password: 'password123',
        }),
      }),
      env: { DB: db, MAX_USERS: '10' },
      params: {},
      waitUntil: () => {},
      next: async () => new Response(),
    });
    expect(ctrlNameRes.status).toBe(400);

    const cappedRes = await registerPost({
      request: new Request('https://gym.example/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.3' },
        body: JSON.stringify({
          email: 'two@example.com',
          name: 'Two',
          password: 'password123',
        }),
      }),
      env: { DB: db, MAX_USERS: '1' },
      params: {},
      waitUntil: () => {},
      next: async () => new Response(),
    });
    expect(cappedRes.status).toBe(403);
    expect(await cappedRes.json()).toEqual({ error: 'registration_closed' });
  });

  it('runs PBKDF2 dummy verification when user is not found on login', async () => {
    const db = createMockDb();
    const deriveSpy = vi.spyOn(crypto.subtle, 'deriveBits');

    const res = await loginPost({
      request: new Request('https://gym.example/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.9' },
        body: JSON.stringify({ email: 'nobody@example.com', password: 'password123' }),
      }),
      env: { DB: db },
      params: {},
      waitUntil: () => {},
      next: async () => new Response(),
    });

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'invalid_credentials' });
    expect(deriveSpy).toHaveBeenCalledTimes(1);
    deriveSpy.mockRestore();
  });
});
