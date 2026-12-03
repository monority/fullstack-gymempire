import fr from './fr';
import en from './en';
import type { Dictionary } from './types';
import type { Locale } from './locale';

export type { Dictionary } from './types';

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

export const dictionaries: Record<Locale, Dictionary> = { fr, en };

/** Dictionary pour une locale explicite — aucun défaut implicite (ADR-010). */
export function t(locale: Locale): Dictionary {
  return dictionaries[locale];
}

export {
  trExercise,
  trMuscle,
  trCategory,
  trTemplateName,
  trTemplateDesc,
} from './exercise-translations';
