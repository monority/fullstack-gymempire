import { getSessionUser, json, type PagesFunction } from './_lib/session';

const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2 Mo
const encoder = new TextEncoder();

interface SnapshotRow {
  payload_json: string;
  updated_at: number;
}

export const onRequestGet: PagesFunction = async (context) => {
  const user = await getSessionUser(context);
  if (!user) return json({ error: 'unauthorized' }, 401);

  const row = await context.env.DB.prepare(
    'SELECT payload_json, updated_at FROM user_snapshots WHERE user_id = ?'
  )
    .bind(user.id)
    .first<SnapshotRow>();

  if (!row) {
    return json({ payload: null, updatedAt: 0 }, 200);
  }

  try {
    const payload: unknown = JSON.parse(row.payload_json);
    return json({ payload, updatedAt: row.updated_at }, 200);
  } catch {
    return json({ payload: null, updatedAt: 0 }, 200);
  }
};

export const onRequestPut: PagesFunction = async (context) => {
  const user = await getSessionUser(context);
  if (!user) return json({ error: 'unauthorized' }, 401);

  const contentLength = Number(context.request.headers.get('Content-Length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_PAYLOAD_BYTES) {
    return json({ error: 'payload_too_large' }, 413);
  }

  let raw: string;
  try {
    raw = await context.request.text();
  } catch {
    return json({ error: 'invalid_payload' }, 400);
  }

  if (encoder.encode(raw).byteLength > MAX_PAYLOAD_BYTES) {
    return json({ error: 'payload_too_large' }, 413);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return json({ error: 'invalid_payload' }, 400);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return json({ error: 'invalid_payload' }, 400);
  }

  const payload = (parsed as { payload?: unknown }).payload;
  if (
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload) ||
    typeof (payload as { version?: unknown }).version !== 'number'
  ) {
    return json({ error: 'invalid_payload' }, 400);
  }

  const payloadJson = JSON.stringify(payload);
  if (encoder.encode(payloadJson).byteLength > MAX_PAYLOAD_BYTES) {
    return json({ error: 'payload_too_large' }, 413);
  }

  const updatedAt = Date.now();
  await context.env.DB.prepare(
    `INSERT INTO user_snapshots (user_id, payload_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       payload_json = excluded.payload_json,
       updated_at = excluded.updated_at`
  )
    .bind(user.id, payloadJson, updatedAt)
    .run();

  return json({ ok: true, updatedAt }, 200);
};
