import { verifyPassword } from '../_lib/crypto';
import { checkRateLimit, getClientIp, rateLimitResponse } from '../_lib/rate-limit';
import {
  buildSessionCookie,
  createSession,
  json,
  readJson,
  type PagesFunction,
} from '../_lib/session';

// Hash factice PBKDF2-SHA256 valide pour garder un temps constant quand l'email est inconnu.
const DUMMY_HASH =
  'pbkdf2_sha256$100000$00000000000000000000000000000000$0000000000000000000000000000000000000000000000000000000000000000';

interface LoginBody {
  email?: unknown;
  password?: unknown;
}

interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
}

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  const ipLimit = await checkRateLimit(env.DB, `login:ip:${getClientIp(request)}`, 10, 15 * 60);
  if (!ipLimit.allowed) return rateLimitResponse(ipLimit.retryAfter);

  const body = await readJson<LoginBody>(request);
  if (!body) return json({ error: 'invalid_input' }, 400);

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email || email.length > 254 || !password || password.length > 256) {
    return json({ error: 'invalid_input' }, 400);
  }

  const emailLimit = await checkRateLimit(env.DB, `login:email:${email}`, 10, 15 * 60);
  if (!emailLimit.allowed) return rateLimitResponse(emailLimit.retryAfter);

  const user = await env.DB.prepare(
    'SELECT id, email, name, password_hash FROM users WHERE email = ?'
  )
    .bind(email)
    .first<UserRow>();

  const valid = await verifyPassword(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !valid) {
    return json({ error: 'invalid_credentials' }, 401);
  }

  const token = await createSession(env.DB, user.id);
  return json({ user: { id: user.id, email: user.email, name: user.name } }, 200, {
    'Set-Cookie': buildSessionCookie(token),
  });
};
