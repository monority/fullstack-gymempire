import {
  clearSessionCookie,
  deleteSession,
  getSessionCookie,
  json,
  type PagesFunction,
} from '../_lib/session';

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  const token = getSessionCookie(request);
  if (token) {
    await deleteSession(env.DB, token);
  }
  return json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie() });
};
