/**
 * Pure state-persistence helpers and types for QuickRestSheet across ClientRouter swaps.
 * No DOM, no sessionStorage, no Alpine dependency.
 */

export const QUICK_REST_PRESETS = [45, 60, 90, 120] as const;
export const DEFAULT_QUICK_REST_SECONDS = 90;

export interface QuickRestState {
  open: boolean;
  running: boolean;
  remaining: number;
  formatted: string;
}

export interface QuickRestSnapshot {
  running: boolean;
  endAt: number | null;
  remaining: number;
  preset: number;
}

export interface QuickRestStorage {
  load(): QuickRestSnapshot | null;
  save(snapshot: QuickRestSnapshot | null): void;
}

export interface QuickRestAppDeps {
  labels: { start: string; pause: string };
  defaultSeconds?: number;
  clock: {
    setInterval(fn: () => void, ms: number): number;
    clearInterval(h: number): void;
    now?: () => number;
  };
  storage?: QuickRestStorage;
  onDone(): void;
  onStateChange(state: QuickRestState): void;
  subscribe?(h: {
    onToggle(): void;
    onStartRest(seconds?: number): void;
    onClose(): void;
  }): () => void;
}

export interface QuickRestSelf {
  open: boolean;
  running: boolean;
  totalTime: number;
  remaining: number;
  activePreset: number;
}

export interface RestoredRestState {
  remaining: number;
  activePreset: number;
  totalTime: number;
  shouldRun: boolean;
  expired: boolean;
}

/** Compute next remaining seconds from wall-clock endAt when clock.now is provided. */
export function computeRemaining(
  endAt: number | null,
  fallbackRemaining: number,
  now?: () => number
): number {
  if (endAt !== null && now) return Math.max(0, Math.ceil((endAt - now()) / 1000));
  return Math.max(0, fallbackRemaining - 1);
}

/** Compute wall-clock end timestamp when clock.now is available. */
export function computeEndAt(remaining: number, now?: () => number): number | null {
  return now ? now() + remaining * 1000 : null;
}

/** Persist active rest state or clear storage when back at idle defaults. */
export function saveRestSnapshot(
  storage: QuickRestStorage | undefined,
  state: { running: boolean; remaining: number; activePreset: number },
  endAt: number | null,
  defaultSeconds: number,
  hasWallClock: boolean
): void {
  if (!storage) return;
  if (
    !state.running &&
    state.remaining === defaultSeconds &&
    state.activePreset === defaultSeconds
  ) {
    storage.save(null);
    return;
  }
  storage.save({
    running: state.running,
    endAt: state.running && hasWallClock ? endAt : null,
    remaining: state.remaining,
    preset: state.activePreset,
  });
}

/** Normalize requested rest seconds to positive integer or default. */
export function normalizeRestSeconds(seconds: number | undefined, defaultSeconds: number): number {
  return typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0
    ? Math.round(seconds)
    : defaultSeconds;
}

/** Restore timer fields from a persisted snapshot against the current clock. */
export function resolveRestoredRest(
  snap: QuickRestSnapshot,
  defaultSeconds: number,
  now?: () => number
): RestoredRestState {
  const activePreset = snap.preset;
  const totalTime = snap.preset > 0 ? snap.preset : Math.max(snap.remaining, defaultSeconds);
  if (!snap.running) {
    return {
      remaining: snap.remaining,
      activePreset,
      totalTime,
      shouldRun: false,
      expired: false,
    };
  }
  const remaining =
    snap.endAt !== null && now
      ? Math.max(0, Math.ceil((snap.endAt - now()) / 1000))
      : snap.remaining;
  if (remaining > 0) {
    return { remaining, activePreset, totalTime, shouldRun: true, expired: false };
  }
  return { remaining: 0, activePreset, totalTime, shouldRun: false, expired: true };
}
