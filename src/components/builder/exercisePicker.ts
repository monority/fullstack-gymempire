/**
 * exercisePicker — Pure logic for exercise picker dialog.
 *
 * Handles: search filtering, exercise addition, template loading,
 * exercise tips. State stays in Alpine; logic here for testability.
 */

import { getExerciseTip } from '../../lib/exercise-tips';
import type { Locale } from '../../i18n/locale';
import { getTemplateById, type TemplateExercise } from '../../lib/templates';
import type { Exercise } from '../../lib/storage/types';
import {
  buildExerciseFromTemplate,
  lastWorkSetFor,
  type BuilderExercise,
} from '../../lib/session-builder-stats';
import type { Session } from '../../lib/storage/types';

const TEMPLATE_FALLBACK_CATEGORY = 'Autre';

export interface FilterExercisesOptions {
  locale?: string;
  translateName?: (name: string) => string;
}

export function filterExercises(
  available: Exercise[],
  addedIds: Set<string>,
  query: string,
  muscle = '',
  options: FilterExercisesOptions = {}
): Exercise[] {
  const q = query.trim().toLowerCase();
  const selectedMuscle = muscle.trim();
  const loc = options.locale ?? 'fr';
  const translate = options.translateName;
  return available
    .filter((e) => {
      if (addedIds.has(e.id)) return false;
      if (q) {
        const canonical = e.name.toLowerCase();
        const translated = translate ? translate(e.name).toLowerCase() : canonical;
        if (!canonical.includes(q) && !translated.includes(q)) return false;
      }
      if (selectedMuscle && e.muscle !== selectedMuscle) return false;
      return true;
    })
    .sort((a, b) => {
      if (Boolean(a.favorite) !== Boolean(b.favorite)) {
        return a.favorite ? -1 : 1;
      }
      const nameA = translate ? translate(a.name) : a.name;
      const nameB = translate ? translate(b.name) : b.name;
      return nameA.localeCompare(nameB, loc);
    });
}

export function buildNewExercise(exercise: Exercise, sessions: Session[] = []): BuilderExercise {
  // Une seule série, déjà remplie depuis la dernière séance de l'exercice :
  // ajouter un exercice connu ne demande aucune saisie.
  const previous = lastWorkSetFor(exercise.id, sessions);
  return {
    exerciseId: exercise.id,
    name: exercise.name,
    muscle: exercise.muscle,
    sets: [
      {
        exerciseId: exercise.id,
        setNumber: 1,
        weight: previous?.weight ?? 0,
        reps: previous?.reps ?? 0,
        type: 'work',
        completed: false,
      },
    ],
    supersetId: null,
  };
}

export function buildFromTemplate(exercise: Exercise, template: TemplateExercise): BuilderExercise {
  return buildExerciseFromTemplate(exercise, template);
}

export function findExerciseByName(available: Exercise[], name: string): Exercise | undefined {
  return available.find((e) => e.name === name);
}

export interface TemplateLoadResult {
  exercises: BuilderExercise[];
  newAvailable: Exercise[];
}

export function loadTemplate(templateId: string, available: Exercise[]): TemplateLoadResult | null {
  const tpl = getTemplateById(templateId);
  if (!tpl) return null;

  const result: TemplateLoadResult = {
    exercises: [],
    newAvailable: [...available],
  };

  for (const te of tpl.exercises) {
    let ex = findExerciseByName(result.newAvailable, te.name);
    if (!ex) {
      ex = {
        id: `template:${te.name}`,
        name: te.name,
        muscle: te.muscle,
        category: TEMPLATE_FALLBACK_CATEGORY,
        createdAt: new Date().toISOString(),
      };
      result.newAvailable = [...result.newAvailable, ex];
    }
    result.exercises.push(buildFromTemplate(ex, te));
  }

  return result;
}

export function hasExerciseTip(name: string): boolean {
  return getExerciseTip(name) != null;
}

export function getExerciseTipText(name: string, locale?: Locale): string {
  return getExerciseTip(name, locale)?.description ?? '';
}

export function getExerciseTipVideoUrl(name: string): string {
  return getExerciseTip(name)?.videoUrl ?? '';
}
