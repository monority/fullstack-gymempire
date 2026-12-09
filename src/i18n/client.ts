/**
 * Point d'entrée i18n pour le code client.
 *
 * Contrairement à `./index`, ce module ne charge que le dictionnaire de la
 * locale active. Le `await` de premier niveau garantit que tous les modules
 * qui importent `t()` disposent du dictionnaire avant leur exécution.
 */
import { getLocale, type Locale } from './locale';
import type { Dictionary } from './types';

export type { Dictionary } from './types';

declare global {
  interface Window {
    __DICTIONARY_READY__?: Promise<void>;
  }
}

let markReady!: () => void;
export const dictionaryReady = new Promise<void>((resolve) => {
  markReady = resolve;
});
if (typeof window !== 'undefined') window.__DICTIONARY_READY__ = dictionaryReady;

const active: Dictionary =
  getLocale() === 'en'
    ? (await import('./en/client')).default
    : (await import('./fr/client')).default;
markReady();

/** `t()` garde la même signature que côté serveur : la locale est déterminée par le HTML. */
export function t(_locale?: Locale): Dictionary {
  return active;
}

export {
  DATE_LOCALE,
  dateLocale,
  defaultLocale,
  getLocale,
  isLocale,
  localizedPath,
  resolveLocale,
  locales,
  type Locale,
} from './locale';

export {
  trCategory,
  trExercise,
  trMuscle,
  trTemplateDesc,
  trTemplateName,
} from './exercise-translations';
