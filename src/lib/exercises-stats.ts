import { warmupValues, isWorkingSet } from './warmup';
import { calculate1RM } from './storage/store';
import { DEFAULT_EXERCISES } from './storage/defaults';
/**
 * exercises-stats — Pure computation functions for exercises page.
 *
 * Extracted from pages/exercises/index.astro for testability and reuse.
 * All functions are pure: they take data in, return results out.
 * No DOM, no localStorage, no Alpine dependency.
 */

import type { Exercise, Session, SetType } from './storage/types';

export interface ExerciseRecord {
  weight: number;
  reps: number;
  estimated1RM: number;
}

const DEFAULT_EXERCISE_KEYS = new Set(DEFAULT_EXERCISES.map((d) => `${d.name}|||${d.muscle}`));

/** Returns true when an exercise was created by the user (not in DEFAULT_EXERCISES). */
export function isCustomExercise(exercise: Pick<Exercise, 'name' | 'muscle'>): boolean {
  return !DEFAULT_EXERCISE_KEYS.has(`${exercise.name}|||${exercise.muscle}`);
}

/** Compute best completed working-set record (by estimated 1RM) per exercise. */
export function computeBestRecords(sessions: Session[]): Record<string, ExerciseRecord> {
  const best: Record<string, ExerciseRecord> = {};
  for (const session of sessions) {
    for (const ex of session.exercises) {
      for (const set of ex.sets) {
        if (!set.completed) continue;
        const estimated1RM = calculate1RM(set.weight, set.reps);
        if (estimated1RM <= 0) continue;
        const current = best[ex.exerciseId];
        if (
          !current ||
          estimated1RM > current.estimated1RM ||
          (estimated1RM === current.estimated1RM && set.weight > current.weight)
        ) {
          best[ex.exerciseId] = { weight: set.weight, reps: set.reps, estimated1RM };
        }
      }
    }
  }
  return best;
}

/** Derive sorted unique muscle groups actually present in the catalog. */
export function computeExistingMuscles(exercises: Exercise[], locale = 'fr'): string[] {
  const set = new Set<string>();
  for (const ex of exercises) {
    if (ex.muscle) set.add(ex.muscle);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, locale));
}

export interface FormState {
  name: string;
  muscle: string;
  customMuscle: string;
  category: string;
}

export interface ResolvedForm {
  name: string;
  muscle: string;
  category: string;
}

export interface AddSetRow {
  type: SetType;
  weight: number;
  reps: number;
}

/** Sentinel value for custom muscle input. */
export const CUSTOM_MUSCLE = '__custom__';

/** Default muscle groups always surfaced in the filter bar. */
export const DEFAULT_MUSCLES = [
  'Pectoraux',
  'Dos',
  'Épaules',
  'Biceps',
  'Triceps',
  'Quadriceps',
  'Ischio-jambiers',
  'Fessiers',
  'Abdominaux',
  'Mollets',
  'Avant-bras',
] as const;

/** Format summary subline for an exercise row (`Muscle · Record : 80 kg × 8`). */
export function formatExerciseSummary(
  muscle: string,
  record: ExerciseRecord | undefined,
  unit: string,
  weightText: string,
  labels: { recordPrefix: string; noRecord: string }
): string {
  if (!record) return `${muscle} · ${labels.noRecord}`;
  return `${muscle} · ${labels.recordPrefix} ${weightText} ${unit} × ${record.reps}`;
}

/** Build initial form state when editing an existing exercise. */
export function buildEditForm(exercise: Exercise, knownMuscles: string[]): FormState {
  const known = knownMuscles.includes(exercise.muscle);
  return {
    name: exercise.name,
    muscle: known ? exercise.muscle : CUSTOM_MUSCLE,
    customMuscle: known ? '' : exercise.muscle,
    category: exercise.category,
  };
}

/** Resolve form state into clean exercise data. Returns null if invalid. */
export function resolveForm(form: FormState): ResolvedForm | null {
  const name = form.name.trim();
  const muscle = form.muscle === CUSTOM_MUSCLE ? form.customMuscle.trim() : form.muscle.trim();
  const category = form.category.trim();
  if (!name || !muscle || !category) return null;
  return { name, muscle, category };
}

/** Compute per-exercise set counts across all sessions. */
export function computeSetCounts(sessions: Session[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const session of sessions) {
    for (const ex of session.exercises) {
      counts[ex.exerciseId] = (counts[ex.exerciseId] ?? 0) + ex.sets.length;
    }
  }
  return counts;
}

/** Filter exercises by search query, muscle group, and optional favorites flag. */
export function filterExercises(
  exercises: Exercise[],
  options: {
    search: string;
    muscle: string;
    favorites?: boolean;
    translateName?: (name: string) => string;
  }
): Exercise[] {
  const q = options.search.trim().toLowerCase();
  const { muscle, favorites, translateName } = options;
  return exercises.filter((ex) => {
    if (muscle && ex.muscle !== muscle) return false;
    if (favorites && !ex.favorite) return false;
    if (q) {
      const canonical = ex.name.toLowerCase();
      const translated = translateName ? translateName(ex.name).toLowerCase() : canonical;
      if (!canonical.includes(q) && !translated.includes(q)) return false;
    }
    return true;
  });
}

/** Derive sorted muscle group list from exercises + defaults. */
export function computeMuscleGroups(exercises: Exercise[], locale = 'fr'): string[] {
  const fromData = exercises.map((e) => e.muscle);
  const set = new Set<string>([...DEFAULT_MUSCLES, ...fromData]);
  return Array.from(set).sort((a, b) => a.localeCompare(b, locale));
}

/** Build muscle options for <select> element. */
export function muscleOptionsForSelect(
  muscleGroups: string[],
  customLabel: string
): { value: string; label: string }[] {
  return [
    ...muscleGroups.map((m) => ({ value: m, label: m })),
    { value: CUSTOM_MUSCLE, label: customLabel },
  ];
}

/** Build deep-link URL to trend chart for a specific exercise. */
export function buildTrendUrl(exerciseName: string, basePath: string): string {
  const q = new URLSearchParams({ ex: exerciseName });
  return `${basePath}?${q.toString()}`;
}

/** Check if any set has working weight. */
export function hasWorkingWeight(sets: AddSetRow[]): boolean {
  return sets.some(isWorkingSet);
}

/** Generate warmup rows from working sets. Returns empty array if no working weight. */
export function generateWarmupRows(sets: AddSetRow[]): AddSetRow[] {
  const workingSets = sets.filter(isWorkingSet);
  if (workingSets.length === 0) return [];

  const maxWeight = Math.max(...workingSets.map((s) => s.weight));
  return warmupValues(maxWeight).map((v) => ({ type: 'warmup' as SetType, ...v }));
}

/** Format exercise count label. */
export function formatCountLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count > 1 ? plural : singular}`;
}
