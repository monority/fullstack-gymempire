/**
 * Data export / import / reset.
 * Snapshot versioning with a migration table: any future schema change
 * (e.g. new `unit` semantics) must ship a tested migration here.
 */

import { STORAGE_KEYS } from './defaults';
import { isBodyRecord, isExercise, isProgressRecord, isSession, normalizeSession } from './guards';
import { getStore, setStore } from './store';
import { isDemoAccount } from '../auth';
import { getExercises } from './exercises';
import { getSessions } from './sessions';
import { getSettings } from './settings';
import { clearWebdavPassword } from './webdav-credentials';
import { getLocale } from '../../i18n/locale';
import type { BodyRecord, Exercise, ProgressRecord, Session, Settings } from './types';

const BACKUP_ERRORS = {
  fr: {
    noStorage: 'Stockage local indisponible.',
    invalidFile: 'Fichier de sauvegarde invalide.',
    missingVersion: 'Version de sauvegarde manquante.',
    invalidVersion: 'Version de sauvegarde invalide.',
    tooRecent: (v: number) => `Sauvegarde trop récente (v${v}). Mets l'application à jour.`,
    invalidExercises: 'Liste d\u2019exercices invalide.',
    invalidSessions: 'Liste de séances invalide.',
    invalidProgress: 'Historique de progression invalide.',
    invalidBody: 'Historique de mesures corporelles invalide.',
    invalidSettings: 'Réglages invalides.',
    unknownSetting: (k: string) => `Réglage inconnu : ${k}`,
    invalidUnit: 'Unité de poids invalide.',
    invalidPseudo: 'Pseudo invalide.',
    invalidEmail: 'Email invalide.',
    invalidReminders: 'Rappels invalides.',
    invalidReminder: 'Rappel invalide.',
    invalidReminderDays: 'Jours de rappel invalides.',
    invalidReminderTime: 'Heure de rappel invalide.',
    invalidKey: (k: string) => `${k} invalide.`,
    invalidWebdav: 'WebDAV invalide.',
    invalidWebdavKey: (k: string) => `WebDAV ${k} invalide.`,
  },
  en: {
    noStorage: 'Local storage unavailable.',
    invalidFile: 'Invalid backup file.',
    missingVersion: 'Missing backup version.',
    invalidVersion: 'Invalid backup version.',
    tooRecent: (v: number) => `Backup is too recent (v${v}). Please update the app.`,
    invalidExercises: 'Invalid exercise list.',
    invalidSessions: 'Invalid session list.',
    invalidProgress: 'Invalid progress history.',
    invalidBody: 'Invalid body measurement history.',
    invalidSettings: 'Invalid settings.',
    unknownSetting: (k: string) => `Unknown setting: ${k}`,
    invalidUnit: 'Invalid weight unit.',
    invalidPseudo: 'Invalid username.',
    invalidEmail: 'Invalid email.',
    invalidReminders: 'Invalid reminders.',
    invalidReminder: 'Invalid reminder.',
    invalidReminderDays: 'Invalid reminder days.',
    invalidReminderTime: 'Invalid reminder time.',
    invalidKey: (k: string) => `Invalid ${k}.`,
    invalidWebdav: 'Invalid WebDAV config.',
    invalidWebdavKey: (k: string) => `Invalid WebDAV ${k}.`,
  },
} as const;

export interface AppDataSnapshot {
  version: number;
  exportedAt: string;
  exercises: Exercise[];
  sessions: Session[];
  progress: ProgressRecord[];
  body: BodyRecord[];
  settings: Settings;
}

export const SNAPSHOT_VERSION = 1;

/**
 * Sequential migrations applied to older snapshots before filtering.
 * Each entry upgrades snapshot data from `version` to `version + 1`.
 * New migrations must be pure, idempotent, and covered by tests.
 */
const MIGRATIONS: ReadonlyArray<{ to: number; migrate: (data: Record<string, unknown>) => void }> =
  [
    // Example (future): { to: 2, migrate: (data) => { … } }
  ];

const APP_DATA_KEYS: ReadonlyArray<{ key: string }> = [
  { key: STORAGE_KEYS.exercises },
  { key: STORAGE_KEYS.sessions },
  { key: STORAGE_KEYS.progress },
  { key: STORAGE_KEYS.settings },
  { key: STORAGE_KEYS.body },
  { key: STORAGE_KEYS.reminderNotified },
  { key: 'muscu:builder-draft' },
];

/**
 * Builds a JSON snapshot of all app data (exercises, sessions, progress,
 * settings) for export. Returns `null` when localStorage is unavailable.
 */
export function exportAllData(): AppDataSnapshot | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  return {
    version: SNAPSHOT_VERSION,
    exportedAt: new Date().toISOString(),
    exercises: getExercises(),
    sessions: getSessions(),
    progress: getStore<ProgressRecord[]>(STORAGE_KEYS.progress, []),
    body: getStore<BodyRecord[]>(STORAGE_KEYS.body, []),
    // Le mot de passe WebDAV n'est jamais exporté : un backup est un fichier
    // téléchargeable/partageable, ce serait une fuite de credentials.
    settings: (() => {
      const current = getSettings();
      return {
        ...current,
        webdav: current.webdav ? { ...current.webdav, password: '' } : current.webdav,
      };
    })(),
  };
}

/**
 * Restores a snapshot previously produced by `exportAllData`. Throws on
 * invalid payload so the caller can show a user-facing error.
 */
export function importAllData(snapshot: unknown): void {
  const msg = BACKUP_ERRORS[getLocale()];
  if (typeof window === 'undefined' || !window.localStorage) {
    throw new Error(msg.noStorage);
  }
  if (!snapshot || typeof snapshot !== 'object') {
    throw new Error(msg.invalidFile);
  }
  const data = snapshot as Partial<AppDataSnapshot> & Record<string, unknown>;
  if (typeof data.version !== 'number') {
    throw new Error(msg.missingVersion);
  }
  if (data.version < 1 || !Number.isInteger(data.version)) {
    throw new Error(msg.invalidVersion);
  }
  if (data.version > SNAPSHOT_VERSION) {
    throw new Error(msg.tooRecent(data.version));
  }
  if (data.exercises && !Array.isArray(data.exercises)) {
    throw new Error(msg.invalidExercises);
  }
  if (data.sessions && !Array.isArray(data.sessions)) {
    throw new Error(msg.invalidSessions);
  }
  if (data.progress && !Array.isArray(data.progress)) {
    throw new Error(msg.invalidProgress);
  }
  if (data.body && !Array.isArray(data.body)) {
    throw new Error(msg.invalidBody);
  }
  if (
    data.settings &&
    (typeof data.settings !== 'object' || data.settings === null || Array.isArray(data.settings))
  ) {
    throw new Error(msg.invalidSettings);
  }
  // Validation structurelle des réglages : un backup hostile ou corrompu ne
  // doit pas pouvoir écraser les credentials WebDAV ni casser l'UI.
  if (data.settings) {
    const s = data.settings as unknown as Record<string, unknown>;
    const ALLOWED = new Set([
      'pseudo',
      'email',
      'unit',
      'repsFormat',
      'defaultRestTime',
      'soundAlerts',
      'weeklyGoal',
      'bodyWeight',
      'benchmarksOptIn',
      'advancedMode',
      'reminders',
      'webdav',
      'lastSyncAt',
    ]);
    for (const key of Object.keys(s)) {
      if (!ALLOWED.has(key)) throw new Error(msg.unknownSetting(key));
    }
    if (s.unit !== undefined && s.unit !== 'kg' && s.unit !== 'lbs') {
      throw new Error(msg.invalidUnit);
    }
    if (s.pseudo !== undefined && typeof s.pseudo !== 'string') throw new Error(msg.invalidPseudo);
    if (s.email !== undefined && typeof s.email !== 'string') throw new Error(msg.invalidEmail);
    if (s.reminders !== undefined) {
      if (!s.reminders || typeof s.reminders !== 'object' || Array.isArray(s.reminders)) {
        throw new Error(msg.invalidReminders);
      }
      const r = s.reminders as Record<string, unknown>;
      if (r.enabled !== undefined && typeof r.enabled !== 'boolean')
        throw new Error(msg.invalidReminder);
      if (r.days !== undefined) {
        if (
          !Array.isArray(r.days) ||
          r.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6) ||
          new Set(r.days).size !== r.days.length
        ) {
          throw new Error(msg.invalidReminderDays);
        }
      }
      if (r.time !== undefined) {
        const match = typeof r.time === 'string' ? /^(\d{2}):(\d{2})$/.exec(r.time) : null;
        if (!match || Number(match[1]) > 23 || Number(match[2]) > 59)
          throw new Error(msg.invalidReminderTime);
      }
    }
    for (const key of ['defaultRestTime', 'weeklyGoal', 'bodyWeight'] as const) {
      if (
        s[key] !== undefined &&
        (typeof s[key] !== 'number' || !Number.isFinite(s[key]) || s[key] < 0)
      ) {
        throw new Error(msg.invalidKey(key));
      }
    }
    for (const key of ['soundAlerts', 'benchmarksOptIn', 'advancedMode'] as const) {
      if (s[key] !== undefined && typeof s[key] !== 'boolean') throw new Error(msg.invalidKey(key));
    }
    if (s.webdav !== undefined) {
      if (!s.webdav || typeof s.webdav !== 'object' || Array.isArray(s.webdav)) {
        throw new Error(msg.invalidWebdav);
      }
      const w = s.webdav as Record<string, unknown>;
      for (const k of ['url', 'username', 'password', 'lastSyncAt']) {
        if (w[k] !== undefined && typeof w[k] !== 'string')
          throw new Error(msg.invalidWebdavKey(k));
      }
    }
  }

  // run sequential migrations for older snapshot versions.
  for (const migration of MIGRATIONS) {
    if (data.version < migration.to) {
      migration.migrate(data as Record<string, unknown>);
    }
  }

  if (data.exercises) setStore(STORAGE_KEYS.exercises, data.exercises.filter(isExercise));
  if (data.sessions)
    setStore(STORAGE_KEYS.sessions, data.sessions.filter(isSession).map(normalizeSession));
  // progress is filtered like exercises/sessions/body:
  // corrupted records are dropped instead of persisted silently.
  if (data.progress) setStore(STORAGE_KEYS.progress, data.progress.filter(isProgressRecord));
  if (data.body) setStore(STORAGE_KEYS.body, data.body.filter(isBodyRecord));
  if (data.settings) {
    const current = getSettings();
    const incoming = data.settings as Partial<Settings>;
    setStore(STORAGE_KEYS.settings, {
      ...current,
      ...incoming,
      // Le mot de passe WebDAV n'est jamais restauré depuis un backup :
      // ni fuite à l'export, ni écrasement par un fichier hostile.
      webdav: {
        ...current.webdav,
        ...incoming.webdav,
        password: current.webdav.password,
      },
    });
  }
}

/**
 * Wipes every app data key listed in APP_DATA_KEYS. Settings fall back to
 * defaults; exercises/sessions/progress are emptied (a re-seed happens
 * lazily on the next `getExercises()` call). Auth, theme, drawer state and
 * the demo backup are intentionally preserved.
 */
export function resetAllData(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  // Le compte démo est en lecture seule : ne jamais effacer les données réelles.
  if (isDemoAccount()) return;
  try {
    for (const { key } of APP_DATA_KEYS) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore — best-effort wipe
  }
  clearWebdavPassword();
}
