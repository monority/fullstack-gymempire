/** Logique Alpine V2 de la page Exercices (factory pure et testable). */

import type { Locale } from '../../i18n/locale';
import type { Dictionary } from '../../i18n/types';
import {
  getExercises,
  saveExercise,
  updateExercise,
  deleteExercise,
} from '../../lib/storage/exercises';
import { getSessions } from '../../lib/storage/sessions';
import type { Exercise } from '../../lib/storage/types';
import { currentUnit, formatWeightValue } from '../../lib/format';
import { getExerciseTip } from '../../lib/exercise-tips';
import {
  buildEditForm,
  formatExerciseSummary,
  resolveForm,
  filterExercises,
  computeExistingMuscles,
  computeMuscleGroups,
  computeBestRecords,
  muscleOptionsForSelect,
  isCustomExercise,
  type ExerciseRecord,
  type FormState,
} from '../../lib/exercises-stats';

export function buildExercisesLabels(L: Dictionary) {
  return {
    editTitle: L.exercices.editTitle,
    addTitle: L.exercices.addTitle,
    save: L.common.save,
    add: L.common.add,
    formRequired: L.exercices.formRequired,
    formError: L.exercices.formError,
    autre: L.exercices.categories.autre,
    recordPrefix: L.exercices.recordPrefix,
    noRecord: L.exercices.noRecord,
  };
}

export type ExercisesLabels = ReturnType<typeof buildExercisesLabels>;

export interface ExercisesDeps {
  labels: ExercisesLabels;
  locale: Locale;
  localizedPath(path: string): string;
  trExercise(name: string): string;
  trMuscle(muscle: string): string;
  ui: { openDialog(id: string): void; closeDialog(id: string): void };
}

const emptyForm = (): FormState => ({ name: '', muscle: '', customMuscle: '', category: '' });

export function createExercisesApp(deps: ExercisesDeps) {
  const { labels, locale, localizedPath, trExercise, trMuscle, ui } = deps;

  return {
    unit: currentUnit(),
    exercises: [] as Exercise[],
    records: {} as Record<string, ExerciseRecord>,
    search: '',
    muscleFilter: '',
    form: emptyForm(),
    formError: '',
    editingId: '',
    deletingExercise: null as Exercise | null,
    deletingName: '',
    labels,

    init() {
      this.refresh();
    },
    refresh() {
      this.exercises = getExercises();
      this.records = computeBestRecords(getSessions());
    },

    get muscleGroups(): string[] {
      return computeExistingMuscles(this.exercises, locale);
    },
    get muscleOptionsForSelect(): { value: string; label: string }[] {
      return muscleOptionsForSelect(computeMuscleGroups(this.exercises, locale), labels.autre);
    },
    get filtered(): Exercise[] {
      return filterExercises(this.exercises, {
        search: this.search,
        muscle: this.muscleFilter,
        translateName: trExercise,
      });
    },

    isCustom: (ex: Exercise): boolean => isCustomExercise(ex),
    summaryLine(ex: Exercise): string {
      const rec = this.records[ex.id];
      const weightText = rec ? formatWeightValue(rec.weight, this.unit) : '';
      return formatExerciseSummary(trMuscle(ex.muscle), rec, this.unit, weightText, labels);
    },
    getTip: (name: string): string => getExerciseTip(name, locale)?.description ?? '',
    getVideoUrl: (name: string): string => getExerciseTip(name, locale)?.videoUrl ?? '',
    historyUrl: (ex: Exercise): string =>
      localizedPath(`/exercises/history?id=${encodeURIComponent(ex.id)}`),
    trendsUrl: (ex: Exercise): string =>
      localizedPath(`/exercises/trends?id=${encodeURIComponent(ex.id)}`),
    openAdd() {
      this.editingId = '';
      this.form = emptyForm();
      this.formError = '';
      ui.openDialog('exo-form-dialog');
    },
    edit(exercise: Exercise) {
      this.editingId = exercise.id;
      this.form = buildEditForm(exercise, computeMuscleGroups(this.exercises, locale));
      this.formError = '';
      ui.openDialog('exo-form-dialog');
    },
    save() {
      const resolved = resolveForm(this.form);
      if (!resolved) {
        this.formError = labels.formRequired;
        return;
      }
      try {
        if (this.editingId) updateExercise(this.editingId, resolved);
        else saveExercise(resolved);
        this.refresh();
        ui.closeDialog('exo-form-dialog');
      } catch {
        this.formError = labels.formError;
      }
    },
    closeForm: () => ui.closeDialog('exo-form-dialog'),
    askDelete(exercise: Exercise) {
      this.deletingExercise = exercise;
      this.deletingName = exercise.name;
      ui.openDialog('exo-delete-dialog');
    },
    confirmDelete() {
      if (!this.deletingExercise) return;
      deleteExercise(this.deletingExercise.id);
      this.deletingExercise = null;
      this.deletingName = '';
      this.refresh();
      ui.closeDialog('exo-delete-dialog');
    },
  };
}

export type ExercisesApp = ReturnType<typeof createExercisesApp>;
