/** Enregistrement Alpine de la séance active (Mode Focus V2). */
import { getLocale, localizedPath, t, trExercise, trMuscle } from '../../i18n/client';
import { registerAlpine } from '../../lib/alpine';
import { getExerciseTip } from '../../lib/exercise-tips';
import { installQuickSessionKeyboard } from '../../lib/quick-session-keyboard';
import { getRestTime } from '../../lib/rest-times';
import { getExercises } from '../../lib/storage/exercises';
import { getSessions, saveSession, updateSession } from '../../lib/storage/sessions';
import { getSettings } from '../../lib/storage/settings';
import {
  releaseScreenWakeLock,
  requestScreenWakeLock,
  type ScreenWakeLock,
} from '../../lib/wake-lock';
import { createQuickSession } from './quickSession';

function createWakeLockAdapter() {
  let lock: ScreenWakeLock | null = null;
  let onVisible: (() => void) | null = null;

  const acquire = () => {
    void requestScreenWakeLock().then((next) => {
      lock = next;
    });
  };

  return {
    acquire() {
      acquire();
      if (!onVisible && typeof document !== 'undefined') {
        onVisible = () => {
          if (document.visibilityState === 'visible') acquire();
        };
        document.addEventListener('visibilitychange', onVisible);
      }
    },
    release() {
      if (onVisible && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisible);
        onVisible = null;
      }
      lock = releaseScreenWakeLock(lock);
    },
  };
}

export function registerQuick(): void {
  const locale = getLocale();
  const LABELS = t(locale);

  registerAlpine('quickSessionApp', () =>
    createQuickSession({
      labels: LABELS.rapide,
      storage: { getSessions, saveSession, updateSession, getExercises },
      defaultRestSeconds: () => getSettings().defaultRestTime,
      restSecondsFor: (name, fallback) => getRestTime(name, fallback),
      unit: () => getSettings().unit,
      now: () => Date.now(),
      today: () => new Date(),
      query: () => {
        const params = new URLSearchParams(window.location.search);
        return { source: params.get('source'), session: params.get('session') };
      },
      startRest: (seconds) => {
        window.dispatchEvent(new CustomEvent('gym:start-rest', { detail: { seconds } }));
      },
      getTip: (name) => getExerciseTip(name, locale),
      translateExercise: trExercise,
      translateMuscle: trMuscle,
      detailHref: (id) => localizedPath('/sessions/detail?id=' + encodeURIComponent(id || '')),
      wakeLock: createWakeLockAdapter(),
      installKeyboard: (actions) => installQuickSessionKeyboard(actions),
    })
  );
}
