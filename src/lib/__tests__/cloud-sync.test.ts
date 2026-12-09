// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuth } from '../auth';
import {
  cloudLogin,
  cloudLogout,
  cloudPull,
  cloudPush,
  cloudRegister,
  getLocalUpdatedAt,
  initCloudSync,
  LOCAL_UPDATED_KEY,
  resetCloudSyncState,
} from '../cloud-sync';
import { STORAGE_KEYS } from '../storage/defaults';
import { setStore } from '../storage/store';
import type { AppDataSnapshot } from '../storage/backup';

function makeSnapshot(pseudo = 'Alex'): AppDataSnapshot {
  return {
    version: 1,
    exportedAt: '2026-12-09T10:00:00.000Z',
    exercises: [],
    sessions: [],
    progress: [],
    body: [],
    settings: {
      pseudo,
      email: 'alex@example.com',
      unit: 'kg',
      repsFormat: 'simple',
      defaultRestTime: 90,
      soundAlerts: true,
      weeklyGoal: 3,
      reminders: { enabled: false, days: [1, 3, 5], time: '18:00' },
      webdav: { url: '', username: '', password: '' },
      benchmarksOptIn: false,
      advancedMode: false,
    },
  };
}

function mockFetch(status: number, body?: unknown) {
  const fn = vi.fn().mockResolvedValue(
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

const originalFetch = globalThis.fetch;

beforeEach(() => {
  window.localStorage.clear();
  resetCloudSyncState();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  globalThis.fetch = originalFetch;
});

describe('cloudLogin & cloudRegister', () => {
  it('returns cloud user on 200 login', async () => {
    const fetchMock = mockFetch(200, {
      user: { id: 'u1', email: 'alex@example.com', name: 'Alex' },
    });
    const res = await cloudLogin('alex@example.com', 'secret123');
    expect(res).toEqual({
      ok: true,
      mode: 'cloud',
      user: { id: 'u1', email: 'alex@example.com', name: 'Alex' },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/login',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('falls back to local mode when login returns 404 or network error', async () => {
    mockFetch(404);
    expect(await cloudLogin('alex@example.com', 'secret123')).toEqual({ ok: true, mode: 'local' });

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    expect(await cloudLogin('alex@example.com', 'secret123')).toEqual({ ok: true, mode: 'local' });
  });

  it('returns backend error code on 401/403 without falling back', async () => {
    mockFetch(401, { error: 'invalid_credentials' });
    expect(await cloudLogin('alex@example.com', 'wrong')).toEqual({
      ok: false,
      error: 'invalid_credentials',
    });

    mockFetch(403, { error: 'invalid_invite_code' });
    expect(await cloudRegister('alex@example.com', 'Alex', 'secret123', 'BAD')).toEqual({
      ok: false,
      error: 'invalid_invite_code',
    });
  });

  it('registers on 201 and falls back to local on 404', async () => {
    mockFetch(201, { user: { id: 'u2', email: 'sam@example.com', name: 'Sam' } });
    expect(await cloudRegister('sam@example.com', 'Sam', 'secret123', 'VIP')).toEqual({
      ok: true,
      mode: 'cloud',
      user: { id: 'u2', email: 'sam@example.com', name: 'Sam' },
    });

    mockFetch(404);
    expect(await cloudRegister('sam@example.com', 'Sam', 'secret123')).toEqual({
      ok: true,
      mode: 'local',
    });
  });

  it('calls POST /api/auth/logout best-effort', async () => {
    const fetchMock = mockFetch(200, { ok: true });
    await cloudLogout();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/logout',
      expect.objectContaining({ method: 'POST', keepalive: true })
    );
  });
});

describe('cloudPull & cloudPush', () => {
  it('pulls and imports server snapshot when server.updatedAt > localUpdatedAt', async () => {
    window.localStorage.setItem(LOCAL_UPDATED_KEY, '1000');
    mockFetch(200, { payload: makeSnapshot('CloudAlex'), updatedAt: 2000 });

    const updated = await cloudPull();
    expect(updated).toBe(true);
    expect(getLocalUpdatedAt()).toBe(2000);
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.settings) ?? '{}') as {
      pseudo?: string;
    };
    expect(saved.pseudo).toBe('CloudAlex');
  });

  it('ignores server snapshot when local data is newer or equal', async () => {
    window.localStorage.setItem(LOCAL_UPDATED_KEY, '5000');
    mockFetch(200, { payload: makeSnapshot('OldCloud'), updatedAt: 3000 });

    expect(await cloudPull()).toBe(false);
    expect(window.localStorage.getItem(STORAGE_KEYS.settings)).toBeNull();
  });

  it('pushes snapshot when authenticated and updates local timestamp', async () => {
    setAuth('alex@example.com', 'Alex');
    const fetchMock = mockFetch(200, { ok: true, updatedAt: 9000 });

    expect(await cloudPush()).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith('/api/sync', expect.objectContaining({ method: 'PUT' }));
    expect(getLocalUpdatedAt()).toBe(9000);
  });

  it('skips push in demo account or when unauthenticated', async () => {
    const fetchMock = mockFetch(200, { ok: true, updatedAt: 9000 });
    expect(await cloudPush()).toBe(false);

    setAuth('alex@demo.fr', 'Alex', true);
    expect(await cloudPush()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('debounces cloudPush on real setStore writes', async () => {
    vi.useFakeTimers();
    setAuth('alex@example.com', 'Alex');
    const fetchMock = mockFetch(200, { ok: true, updatedAt: 12345 });

    initCloudSync();
    setStore(STORAGE_KEYS.progress, []);
    expect(fetchMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(2000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getLocalUpdatedAt()).toBe(12345);
  });
});
