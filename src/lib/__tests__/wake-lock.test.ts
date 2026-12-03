// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasScreenWakeLock, releaseScreenWakeLock, requestScreenWakeLock } from '../wake-lock';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('screen wake lock helpers', () => {
  it('returns null when the API is unavailable', async () => {
    vi.stubGlobal('navigator', {});
    expect(hasScreenWakeLock()).toBe(false);
    expect(await requestScreenWakeLock()).toBeNull();
  });

  it('requests and releases a screen lock', async () => {
    const release = vi.fn();
    vi.stubGlobal('navigator', { wakeLock: { request: vi.fn().mockResolvedValue({ release }) } });

    expect(hasScreenWakeLock()).toBe(true);
    const lock = await requestScreenWakeLock();
    expect(lock).not.toBeNull();
    expect(releaseScreenWakeLock(lock)).toBeNull();
    expect(release).toHaveBeenCalledOnce();
  });

  it('swallows a rejected request', async () => {
    vi.stubGlobal('navigator', {
      wakeLock: { request: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    expect(await requestScreenWakeLock()).toBeNull();
  });
});
