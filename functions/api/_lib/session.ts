import { generateSessionToken, sha256Hex } from './crypto';
import type { D1Database, Env, EventContext, PublicUser } from './types';

export type { Env, EventContext, PagesFunction, PublicUser } from './types';

const COOKIE_NAME = 'gym_session';
const SESSION_MAX_AGE = 2_592_000; // 30 jours
const MAX_SESSIONS_PER_USER = 10;
const encoder = new TextEncoder();

export function json(data: unknown, status = 200, headers?: HeadersInit): Response {
  const out = new Headers(headers);
  out.set('Content-Type', 'application/json; charset=utf-8');
  out.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(data), { status, headers: out });
}

export async function readJson<T = Record<string, unknown>>(
  request: Request,
  maxBytes = 8192
): Promise<T | null> {
  const contentLength = Number(request.headers.get('Content-Length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return null;
  }

  try {
    const raw = await request.text();
    if (encoder.encode(raw).byteLength > maxBytes) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as T;
  } catch {
    return null;
  }
}

export function buildSessionCookie(token: string, maxAge = SESSION_MAX_AGE): string {
  return `${COOKIE_NAME}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}

export function clearSessionCookie(): string {
  return `${COOKIE_NAME}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

export function getSessionCookie(request: Request): string | null {
  const header = request.headers.get('Cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    if (key === COOKIE_NAME) {
      const value = part.slice(eq + 1).trim();
      return value || null;
    }
  }
  return null;
}

export async function createSession(db: D1Database, userId: string): Promise<string> {
  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt = nowSec + SESSION_MAX_AGE;
  const createdAt = new Date().toISOString();

  await db
    .prepare('DELETE FROM auth_sessions WHERE user_id = ? AND expires_at <= ?')
    .bind(userId, nowSec)
    .run();

  await db
    .prepare(
      `DELETE FROM auth_sessions
       WHERE user_id = ?
         AND token_hash NOT IN (
           SELECT token_hash FROM auth_sessions
           WHERE user_id = ?
           ORDER BY expires_at DESC, created_at DESC
           LIMIT ?
         )`
    )
    .bind(userId, userId, MAX_SESSIONS_PER_USER - 1)
    .run();

  await db
    .prepare(
      'INSERT INTO auth_sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
    )
    .bind(tokenHash, userId, expiresAt, createdAt)
    .run();

  return token;
}

export async function deleteSession(db: D1Database, token: string): Promise<void> {
  const tokenHash = await sha256Hex(token);
  await db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').bind(tokenHash).run();
}

interface SessionRow {
  id: string;
  email: string;
  name: string;
  expires_at: number;
}

export async function getSessionUser(
  context: Pick<EventContext<Env>, 'request' | 'env'>
): Promise<PublicUser | null> {
  const token = getSessionCookie(context.request);
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const row = await context.env.DB.prepare(
    'SELECT u.id, u.email, u.name, s.expires_at FROM auth_sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?'
  )
    .bind(tokenHash)
    .first<SessionRow>();

  if (!row) return null;
  if (row.expires_at <= Math.floor(Date.now() / 1000)) {
    await context.env.DB.prepare('DELETE FROM auth_sessions WHERE token_hash = ?')
      .bind(tokenHash)
      .run();
    return null;
  }

  return { id: row.id, email: row.email, name: row.name };
}
