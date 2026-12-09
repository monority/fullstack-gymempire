import { verifyPassword } from '../_lib/crypto';
import {
  buildSessionCookie,
  createSession,
  json,
  readJson,
  type PagesFunction,
} from '../_lib/session';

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
  const body = await readJson<LoginBody>(request);
  if (!body) return json({ error: 'invalid_input' }, 400);

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email || !password) {
    return json({ error: 'invalid_input' }, 400);
  }

  const user = await env.DB.prepare(
    'SELECT id, email, name, password_hash FROM users WHERE email = ?'
  )
    .bind(email)
    .first<UserRow>();

  if (!user || !(await verifyPassword(password, user.password_hash))) {
    return json({ error: 'invalid_credentials' }, 401);
  }

  const token = await createSession(env.DB, user.id);
  return json({ user: { id: user.id, email: user.email, name: user.name } }, 200, {
    'Set-Cookie': buildSessionCookie(token),
  });
};
