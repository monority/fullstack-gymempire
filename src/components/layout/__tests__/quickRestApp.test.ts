import { describe, expect, it, vi } from 'vitest';
import {
  createQuickRestApp,
  type QuickRestAppDeps,
  type QuickRestSnapshot,
  type QuickRestState,
} from '../quickRestApp';

function createFakeClock() {
  let nextHandle = 1;
  const intervals = new Map<number, () => void>();
  const clock: QuickRestAppDeps['clock'] = {
    setInterval: (fn) => {
      const id = nextHandle++;
      intervals.set(id, fn);
      return id;
    },
    clearInterval: (id) => {
      intervals.delete(id);
    },
  };
  const tickSeconds = (count: number) => {
    for (let i = 0; i < count; i++) {
      for (const fn of Array.from(intervals.values())) fn();
    }
  };
  return { clock, tickSeconds };
}

function setup() {
  const { clock, tickSeconds } = createFakeClock();
  const states: QuickRestState[] = [];
  const onDone = vi.fn();
  const unsub = vi.fn();
  let handlers: Parameters<NonNullable<QuickRestAppDeps['subscribe']>>[0] | null = null;

  const app = createQuickRestApp({
    labels: { start: 'Démarrer', pause: 'Pause' },
    clock,
    onDone,
    onStateChange: (s) => states.push(s),
    subscribe: (h) => {
      handlers = h;
      return unsub;
    },
  });

  app.init();
  return {
    app,
    tickSeconds,
    states,
    onDone,
    unsub,
    handlers: () => handlers!,
  };
}

describe('createQuickRestApp', () => {
  it('démarre fermé à 01:30 et expose les libellés', () => {
    const { app, states } = setup();
    expect(app.open).toBe(false);
    expect(app.running).toBe(false);
    expect(app.formatted).toBe('01:30');
    expect(app.runLabel).toBe('Démarrer');
    expect(app.activePreset).toBe(90);
    expect(states.at(-1)).toEqual({
      open: false,
      running: false,
      remaining: 90,
      formatted: '01:30',
    });
  });

  it('ouvre, ferme et bascule la feuille', () => {
    const { app, handlers } = setup();
    handlers().onToggle();
    expect(app.open).toBe(true);
    handlers().onClose();
    expect(app.open).toBe(false);
    app.openSheet();
    expect(app.open).toBe(true);
    app.closeSheet();
    expect(app.open).toBe(false);
  });

  it('sélectionne un preset et démarre le décompte jusqu’à zéro', () => {
    const { app, tickSeconds, onDone } = setup();
    app.selectPreset(45);
    expect(app.activePreset).toBe(45);
    expect(app.running).toBe(true);
    expect(app.runLabel).toBe('Pause');
    expect(app.formatted).toBe('00:45');

    tickSeconds(15);
    expect(app.formatted).toBe('00:30');
    expect(onDone).not.toHaveBeenCalled();

    tickSeconds(30);
    expect(app.running).toBe(false);
    expect(app.formatted).toBe('00:00');
    expect(app.runLabel).toBe('Démarrer');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('ajuste de -15s et +15s sans descendre sous 0', () => {
    const { app, tickSeconds } = setup();
    app.adjust(-15);
    expect(app.formatted).toBe('01:15');

    app.adjust(-200);
    expect(app.formatted).toBe('00:00');

    app.selectPreset(60);
    app.adjust(15);
    expect(app.running).toBe(true);
    expect(app.formatted).toBe('01:15');
    tickSeconds(15);
    expect(app.formatted).toBe('01:00');
  });

  it('met en pause et reprend le chrono', () => {
    const { app, tickSeconds } = setup();
    app.toggleRun();
    expect(app.running).toBe(true);
    tickSeconds(10);
    expect(app.formatted).toBe('01:20');

    app.toggleRun();
    expect(app.running).toBe(false);
    tickSeconds(10);
    expect(app.formatted).toBe('01:20');

    app.toggleRun();
    expect(app.running).toBe(true);
  });

  it('déclenche un repos depuis gym:start-rest et nettoie au destroy()', () => {
    const { app, handlers, unsub } = setup();
    handlers().onStartRest(120);
    expect(app.open).toBe(true);
    expect(app.running).toBe(true);
    expect(app.activePreset).toBe(120);
    expect(app.formatted).toBe('02:00');

    handlers().onStartRest(75);
    expect(app.activePreset).toBe(0);
    expect(app.formatted).toBe('01:15');

    app.destroy();
    expect(app.running).toBe(false);
    expect(unsub).toHaveBeenCalledTimes(1);
  });

  it('restaure le décompte actif après destroy() + ré-init (navigation SPA)', () => {
    let nowMs = 1_000_000;
    const store: { value: QuickRestSnapshot | null } = { value: null };
    const storage = {
      load: () => store.value,
      save: (s: QuickRestSnapshot | null) => {
        store.value = s;
      },
    };
    const makeApp = () => {
      const { clock } = createFakeClock();
      const states: QuickRestState[] = [];
      const onDone = vi.fn();
      const app = createQuickRestApp({
        labels: { start: 'Démarrer', pause: 'Pause' },
        clock: { ...clock, now: () => nowMs },
        storage,
        onDone,
        onStateChange: (s) => states.push(s),
      });
      app.init();
      return { app, states, onDone };
    };

    const first = makeApp();
    first.app.selectPreset(45);
    expect(first.app.running).toBe(true);
    expect(store.value?.running).toBe(true);

    // Simule 12s écoulées puis démontage lors du swap ClientRouter.
    nowMs += 12_000;
    first.app.destroy();
    expect(store.value?.running).toBe(true);

    // Simule 3s de plus puis montage sur la nouvelle route.
    nowMs += 3_000;
    const second = makeApp();
    expect(second.app.open).toBe(false);
    expect(second.app.running).toBe(true);
    expect(second.app.activePreset).toBe(45);
    expect(second.app.remaining).toBe(30);
    expect(second.app.formatted).toBe('00:30');
    expect(second.states.at(-1)).toEqual({
      open: false,
      running: true,
      remaining: 30,
      formatted: '00:30',
    });

    // Si le chrono expire pendant la navigation, la nouvelle vue sonne et nettoie.
    second.app.destroy();
    nowMs += 35_000;
    const third = makeApp();
    expect(third.app.running).toBe(false);
    expect(third.app.remaining).toBe(0);
    expect(third.onDone).toHaveBeenCalledTimes(1);
    expect(store.value).toBeNull();
  });
});
