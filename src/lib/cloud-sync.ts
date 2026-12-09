import { isAuthenticated, isDemoAccount } from './auth';
import { exportAllData, importAllData, type AppDataSnapshot } from './storage/backup';
import { onStoreWrite } from './storage/store';

export interface CloudUser {
  id: string;
  email: string;
  name: string;
}

export type CloudAuthResult =
  | { ok: true; mode: 'cloud'; user: CloudUser }
  | { ok: true; mode: 'local' }
  | { ok: false; error: string };

export const LOCAL_UPDATED_KEY = 'muscu:sync-ts';
const SYNC_URL = '/api/sync';
const JSON_HEADERS = { 'Content-Type': 'application/json' };

let pulling = false;
let unavailable = false;
let pushTimer: ReturnType<typeof setTimeout> | null = null;

export function getLocalUpdatedAt(): number {
  try {
    return Number(localStorage.getItem(LOCAL_UPDATED_KEY)) || 0;
  } catch {
    return 0;
  }
}

const setTs = (ts: number) => {
  try {
    localStorage.setItem(LOCAL_UPDATED_KEY, String(ts));
  } catch {}
};

async function postAuth(path: string, body: Record<string, unknown>): Promise<CloudAuthResult> {
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify(body),
    });
    if (res.status === 404) return { ok: true, mode: 'local' };
    const data = (await res.json().catch(() => null)) as {
      user?: CloudUser;
      error?: string;
    } | null;
    if (!res.ok || !data?.user) return { ok: false, error: data?.error ?? 'authFailed' };
    unavailable = false;
    return { ok: true, mode: 'cloud', user: data.user };
  } catch {
    return { ok: true, mode: 'local' };
  }
}

export const cloudLogin = (email: string, password: string) =>
  postAuth('/api/auth/login', { email, password });

export const cloudRegister = (email: string, name: string, password: string, inviteCode?: string) =>
  postAuth('/api/auth/register', { email, name, password, inviteCode });

export async function cloudLogout(): Promise<void> {
  try {
    await fetch('/api/auth/logout', { method: 'POST', keepalive: true });
  } catch {}
}

export async function cloudPull(): Promise<boolean> {
  if (isDemoAccount()) return false;
  try {
    const res = await fetch(SYNC_URL);
    if (res.status === 404) unavailable = true;
    if (!res.ok) return false;
    const data = (await res.json()) as { payload?: AppDataSnapshot | null; updatedAt?: number };
    if (!data?.payload || !data.updatedAt || data.updatedAt <= getLocalUpdatedAt()) return false;
    pulling = true;
    try {
      importAllData(data.payload);
      setTs(data.updatedAt);
    } finally {
      pulling = false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function cloudPush(): Promise<boolean> {
  if (pulling || unavailable || !isAuthenticated() || isDemoAccount()) return false;
  const payload = exportAllData();
  if (!payload) return false;
  try {
    const res = await fetch(SYNC_URL, {
      method: 'PUT',
      headers: JSON_HEADERS,
      body: JSON.stringify({ payload }),
    });
    if (res.status === 404) unavailable = true;
    if (!res.ok) return false;
    const data = (await res.json().catch(() => null)) as { updatedAt?: number } | null;
    if (data?.updatedAt) setTs(data.updatedAt);
    return true;
  } catch {
    return false;
  }
}

export function initCloudSync(): void {
  onStoreWrite(() => {
    if (pulling || isDemoAccount()) return;
    setTs(Date.now());
    clearTimeout(pushTimer ?? undefined);
    pushTimer = setTimeout(cloudPush, 2000);
  });
}

export function resetCloudSyncState(): void {
  pulling = false;
  unavailable = false;
  clearTimeout(pushTimer ?? undefined);
  pushTimer = null;
  onStoreWrite(null);
}
