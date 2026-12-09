/**
 * Store Alpine i18n — injection explicite des helpers de traduction.
 * Remplace les globals `window.trExercise/trMuscle/trCategory/muscleHue`.
 */
import { getLocale, dateLocale, type Locale } from '../i18n/locale';
import {
  trExercise,
  trMuscle,
  trCategory,
  trTemplateName,
  trTemplateDesc,
} from '../i18n/exercise-translations';
import { muscleHue, type MuscleTone } from './colors';
import { registerStore } from './alpine';

export interface I18nStore {
  locale: Locale;
  dateLocale: string;
  trExercise(name: string): string;
  trMuscle(muscle: string): string;
  trCategory(category: string): string;
  trTemplateName(name: string): string;
  trTemplateDesc(id: string): string;
  muscleHue(muscle: string): MuscleTone;
  /** Libellés du builder, injectés par sa registration. */
  builderLabels?: Record<string, string>;
}

export function createI18nStore(locale: Locale): I18nStore {
  return {
    locale,
    dateLocale: dateLocale(locale),
    // La locale du store est la source de vérité explicite.
    trExercise: (name) => trExercise(name, locale),
    trMuscle: (muscle) => trMuscle(muscle, locale),
    trCategory: (category) => trCategory(category, locale),
    trTemplateName: (name) => trTemplateName(name, locale),
    trTemplateDesc: (id) => trTemplateDesc(id, locale),
    muscleHue,
  };
}

/** Enregistre le store dans Alpine, avec la locale du document. */
export function registerI18nStore(): void {
  registerStore('i18n', createI18nStore(getLocale()));
}
