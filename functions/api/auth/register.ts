import { constantTimeEqual, hashPassword, sha256Hex } from '../_lib/crypto';
import { checkRateLimit, getClientIp, rateLimitResponse } from '../_lib/rate-limit';
import {
  buildSessionCookie,
  createSession,
  json,
  readJson,
  type PagesFunction,
} from '../_lib/session';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEFAULT_MAX_USERS = 50;
const encoder = new TextEncoder();

interface RegisterBody {
  email?: unknown;
  name?: unknown;
  password?: unknown;
  inviteCode?: unknown;
}

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function resolveMaxUsers(raw?: string): number {
  if (!raw) return DEFAULT_MAX_USERS;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_USERS;
}

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  const limit = await checkRateLimit(env.DB, `register:${getClientIp(request)}`, 5, 15 * 60);
  if (!limit.allowed) return rateLimitResponse(limit.retryAfter);

  const body = await readJson<RegisterBody>(request);
  if (!body) return json({ error: 'invalid_input' }, 400);

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (
    !email ||
    email.length > 254 ||
    hasControlChars(email) ||
    !EMAIL_RE.test(email) ||
    !name ||
    name.length > 80 ||
    hasControlChars(name) ||
    name.includes('<') ||
    name.includes('>') ||
    password.length < 8 ||
    password.length > 256
  ) {
    return json({ error: 'invalid_input' }, 400);
  }

  const requiredInvite = env.INVITE_CODE?.trim();
  if (requiredInvite) {
    const providedInvite = typeof body.inviteCode === 'string' ? body.inviteCode.trim() : '';
    const [expectedHash, providedHash] = await Promise.all([
      sha256Hex(requiredInvite),
      sha256Hex(providedInvite),
    ]);
    if (
      !providedInvite ||
      !constantTimeEqual(encoder.encode(expectedHash), encoder.encode(providedHash))
    ) {
      return json({ error: 'invalid_invite_code' }, 403);
    }
  }

  const maxUsers = resolveMaxUsers(env.MAX_USERS);
  const countRow = await env.DB.prepare('SELECT COUNT(*) AS count FROM users').first<{
    count: number;
  }>();
  if ((countRow?.count ?? 0) >= maxUsers) {
    return json({ error: 'registration_closed' }, 403);
  }

  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?')
    .bind(email)
    .first<{ id: string }>();
  if (existing) {
    return json({ error: 'email_taken' }, 409);
  }

  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(password);
  const createdAt = new Date().toISOString();

  try {
    await env.DB.prepare(
      'INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
    )
      .bind(id, email, name, passwordHash, createdAt)
      .run();
  } catch {
    return json({ error: 'email_taken' }, 409);
  }

  const token = await createSession(env.DB, id);
  return json({ user: { id, email, name } }, 201, { 'Set-Cookie': buildSessionCookie(token) });
};
