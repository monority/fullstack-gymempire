/**
 * Logique Alpine de QuickRestSheet (sheet de repos rapide dans TopChrome).
 * Réutilise formatTime ; horloge, stockage et écouteurs injectés (zéro accès window/document).
 */
import * as rest from '../../lib/quick-rest-state';
import type {
  QuickRestAppDeps,
  QuickRestSelf as SelfState,
  QuickRestSnapshot,
  QuickRestState,
  QuickRestStorage,
} from '../../lib/quick-rest-state';
import { formatTime } from '../../lib/timer-format';

export const { DEFAULT_QUICK_REST_SECONDS, QUICK_REST_PRESETS } = rest;
export type { QuickRestAppDeps, QuickRestSnapshot, QuickRestState, QuickRestStorage };

export function createQuickRestApp(deps: QuickRestAppDeps) {
  const defaultSeconds = deps.defaultSeconds ?? rest.DEFAULT_QUICK_REST_SECONDS;
  let timerId: number | null = null;
  let endAt: number | null = null;
  let unsubscribe: (() => void) | null = null;

  const clear = () => {
    if (timerId === null) return;
    deps.clock.clearInterval(timerId);
    timerId = null;
  };
  const persist = (self: SelfState) =>
    rest.saveRestSnapshot(deps.storage, self, endAt, defaultSeconds, Boolean(deps.clock.now));
  const emit = (self: SelfState) =>
    deps.onStateChange({
      open: self.open,
      running: self.running,
      remaining: self.remaining,
      formatted: formatTime(self.remaining),
    });

  const start = (self: SelfState, existingEndAt?: number) => {
    if (self.remaining <= 0) self.remaining = self.totalTime || defaultSeconds;
    clear();
    endAt = existingEndAt ?? rest.computeEndAt(self.remaining, deps.clock.now);
    self.running = true;
    persist(self);
    emit(self);
    timerId = deps.clock.setInterval(() => {
      self.remaining = rest.computeRemaining(endAt, self.remaining, deps.clock.now);
      if (self.remaining === 0) {
        clear();
        endAt = null;
        self.running = false;
        deps.storage?.save(null);
        deps.onDone();
      } else persist(self);
      emit(self);
    }, 1000);
  };

  return {
    open: false,
    running: false,
    totalTime: defaultSeconds,
    remaining: defaultSeconds,
    activePreset: defaultSeconds,
    get formatted(): string {
      return formatTime(this.remaining);
    },
    get runLabel(): string {
      return this.running ? deps.labels.pause : deps.labels.start;
    },
    init() {
      unsubscribe?.();
      unsubscribe =
        deps.subscribe?.({
          onToggle: () => this.toggleSheet(),
          onStartRest: (seconds) => this.startWith(seconds),
          onClose: () => this.closeSheet(),
        }) ?? null;
      const snap = deps.storage?.load();
      if (snap) {
        const r = rest.resolveRestoredRest(snap, defaultSeconds, deps.clock.now);
        Object.assign(this, {
          activePreset: r.activePreset,
          totalTime: r.totalTime,
          remaining: r.remaining,
        });
        if (r.shouldRun) {
          start(this, snap.endAt ?? undefined);
          return;
        }
        if (r.expired) {
          deps.storage?.save(null);
          deps.onDone();
        }
      }
      emit(this);
    },
    destroy() {
      clear();
      this.running = false;
      unsubscribe?.();
      unsubscribe = null;
    },
    openSheet() {
      this.open = true;
      emit(this);
    },
    closeSheet() {
      if (!this.open) return;
      this.open = false;
      emit(this);
    },
    toggleSheet() {
      this.open = !this.open;
      emit(this);
    },
    toggleRun() {
      if (!this.running) return start(this);
      clear();
      endAt = null;
      this.running = false;
      persist(this);
      emit(this);
    },
    selectPreset(seconds: number) {
      Object.assign(this, { activePreset: seconds, totalTime: seconds, remaining: seconds });
      start(this);
    },
    adjust(delta: number) {
      this.remaining = Math.max(0, this.remaining + delta);
      if (this.running) endAt = rest.computeEndAt(this.remaining, deps.clock.now);
      if (this.remaining === 0 && this.running) {
        clear();
        endAt = null;
        this.running = false;
        deps.storage?.save(null);
      } else persist(this);
      emit(this);
    },
    startWith(seconds?: number) {
      const sec = rest.normalizeRestSeconds(seconds, defaultSeconds);
      const activePreset = (QUICK_REST_PRESETS as readonly number[]).includes(sec) ? sec : 0;
      Object.assign(this, { open: true, activePreset, totalTime: sec, remaining: sec });
      start(this);
    },
  };
}
