/** Enregistrement Alpine de QuickRestSheet et pont CustomEvent avec TopChrome / vues. */
import { registerAlpine } from '../../lib/alpine';
import { getLocale, t } from '../../i18n/client';
import { playBeep } from '../../lib/sound';
import { createQuickRestApp, type QuickRestSnapshot, type QuickRestState } from './quickRestApp';

const STORAGE_KEY = 'muscu-quick-rest';
let sharedSnapshot: QuickRestSnapshot | null = null;
let latestState: QuickRestState | null = null;
let pageLoadBound = false;

function loadSnapshot(): QuickRestSnapshot | null {
  if (sharedSnapshot) return sharedSnapshot;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<QuickRestSnapshot>;
    if (
      typeof parsed.running === 'boolean' &&
      typeof parsed.remaining === 'number' &&
      typeof parsed.preset === 'number'
    ) {
      sharedSnapshot = {
        running: parsed.running,
        endAt: typeof parsed.endAt === 'number' ? parsed.endAt : null,
        remaining: parsed.remaining,
        preset: parsed.preset,
      };
      return sharedSnapshot;
    }
  } catch {
    // sessionStorage indisponible (navigation privée stricte)
  }
  return null;
}

function saveSnapshot(snapshot: QuickRestSnapshot | null): void {
  sharedSnapshot = snapshot;
  try {
    if (snapshot) window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

function dispatchState(state: QuickRestState): void {
  latestState = state;
  window.dispatchEvent(new CustomEvent('gym:rest-state', { detail: state }));
  const btn = document.getElementById('global-timer-btn');
  if (btn) btn.classList.toggle('running', state.running);
  const clock = document.getElementById('pill-clock');
  if (clock && state.running) clock.textContent = state.formatted;
}

export function registerQuickRest(): void {
  const L = t(getLocale());

  if (!pageLoadBound) {
    pageLoadBound = true;
    document.addEventListener('astro:page-load', () => {
      if (latestState) dispatchState(latestState);
    });
  }

  registerAlpine('quickRestApp', () =>
    createQuickRestApp({
      labels: { start: L.timer.start, pause: L.timer.pause },
      clock: {
        setInterval: (fn, ms) => window.setInterval(fn, ms),
        clearInterval: (id) => window.clearInterval(id),
        now: () => Date.now(),
      },
      storage: { load: loadSnapshot, save: saveSnapshot },
      onDone: () => playBeep({ pattern: 'triple' }),
      onStateChange: dispatchState,
      subscribe: (handlers) => {
        const ac = new AbortController();
        const opts = { signal: ac.signal };
        window.addEventListener('gym:toggle-rest-sheet', () => handlers.onToggle(), opts);
        window.addEventListener('gym:close-rest-sheet', () => handlers.onClose(), opts);
        window.addEventListener(
          'gym:start-rest',
          (e: Event) => {
            const seconds = (e as CustomEvent<{ seconds?: number }>).detail?.seconds;
            // Diffère au prochain tour de boucle : une microtask s'exécuterait encore
            // avant le @click.outside sur document lors du même clic sur .check-btn.
            window.setTimeout(() => handlers.onStartRest(seconds), 0);
          },
          opts
        );
        return () => ac.abort();
      },
    })
  );
}
