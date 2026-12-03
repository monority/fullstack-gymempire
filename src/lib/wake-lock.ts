/**
 * Screen wake lock — isolated so Alpine factories do not have to touch
 * `navigator` internals or swallow permission errors themselves.
 */

export interface ScreenWakeLock {
  release(): void | Promise<void>;
}

interface WakeLockNavigator {
  wakeLock?: {
    request(type: 'screen'): Promise<ScreenWakeLock>;
  };
}

function wakeLockNavigator(): WakeLockNavigator | null {
  if (typeof navigator === 'undefined') return null;
  return navigator as WakeLockNavigator;
}

export function hasScreenWakeLock(): boolean {
  return typeof wakeLockNavigator()?.wakeLock?.request === 'function';
}

export async function requestScreenWakeLock(): Promise<ScreenWakeLock | null> {
  const nav = wakeLockNavigator();
  if (typeof nav?.wakeLock?.request !== 'function') return null;
  try {
    return await nav.wakeLock.request('screen');
  } catch {
    // Permission denied, no user activation, or insecure context.
    return null;
  }
}

export function releaseScreenWakeLock(lock: ScreenWakeLock | null): null {
  if (!lock) return null;
  try {
    void lock.release();
  } catch {
    // Ignore an already-released or invalid lock.
  }
  return null;
}
