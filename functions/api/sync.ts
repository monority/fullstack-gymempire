import { checkRateLimit, rateLimitResponse } from './_lib/rate-limit';
import { getSessionUser, json, type PagesFunction } from './_lib/session';

const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2 Mo
const MAX_SNAPSHOT_DEPTH = 12;
const ALLOWED_SNAPSHOT_KEYS = new Set([
  'version',
  'exportedAt',
  'sessions',
  'exercises',
  'bodyRecords',
  'settings',
  'progress',
  'body',
]);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const encoder = new TextEncoder();

interface SnapshotRow {
  payload_json: string;
  updated_at: number;
}

export function isSafeJsonValue(value: unknown, depth = 0): boolean {
  if (depth > MAX_SNAPSHOT_DEPTH) return false;
  if (value === null || typeof value !== 'object') return true;
  if (Array.isArray(value)) {
    for (const item of value) {
      if (!isSafeJsonValue(item, depth + 1)) return false;
    }
    return true;
  }
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) return false;
    if (!isSafeJsonValue((value as Record<string, unknown>)[key], depth + 1)) return false;
  }
  return true;
}

export function isValidSnapshotPayload(payload: unknown): payload is Record<string, unknown> {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return false;
  }
  const record = payload as Record<string, unknown>;
  if (typeof record.version !== 'number' || !Number.isFinite(record.version)) {
    return false;
  }
  for (const key of Object.keys(record)) {
    if (!ALLOWED_SNAPSHOT_KEYS.has(key)) {
      return false;
    }
  }
  if ('sessions' in record && record.sessions !== undefined && !Array.isArray(record.sessions)) {
    return false;
  }
  if ('exercises' in record && record.exercises !== undefined && !Array.isArray(record.exercises)) {
    return false;
  }
  return isSafeJsonValue(record);
}

export const onRequestGet: PagesFunction = async (context) => {
  const user = await getSessionUser(context);
  if (!user) return json({ error: 'unauthorized' }, 401);

  const limit = await checkRateLimit(context.env.DB, `sync:${user.id}`, 60, 60);
  if (!limit.allowed) return rateLimitResponse(limit.retryAfter);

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

  const limit = await checkRateLimit(context.env.DB, `sync:${user.id}`, 60, 60);
  if (!limit.allowed) return rateLimitResponse(limit.retryAfter);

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

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    Array.isArray(parsed) ||
    Object.keys(parsed).some((key) => FORBIDDEN_KEYS.has(key))
  ) {
    return json({ error: 'invalid_payload' }, 400);
  }

  const payload = (parsed as { payload?: unknown }).payload;
  if (!isValidSnapshotPayload(payload)) {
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
