import { getSessionUser, json, type PagesFunction } from '../_lib/session';

export const onRequestGet: PagesFunction = async (context) => {
  const user = await getSessionUser(context);
  if (!user) return json({ error: 'unauthorized' }, 401);
  return json({ user }, 200);
};
