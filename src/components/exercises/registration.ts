/** Enregistrement Alpine de la vue Exercices V2. */
import { singleton as uiStore } from '../../lib/ui-store';
import { registerAlpine } from '../../lib/alpine';
import { createExercisesApp, buildExercisesLabels } from './exercisesApp';
import { t, getLocale, localizedPath, trExercise, trMuscle } from '../../i18n/client';

export function registerExercises(): void {
  const locale = getLocale();
  const LABELS = t(locale);
  registerAlpine('exercisesApp', () =>
    createExercisesApp({
      labels: buildExercisesLabels(LABELS),
      locale,
      localizedPath,
      trExercise,
      trMuscle,
      ui: {
        openDialog: (id) => uiStore.openDialog(id),
        closeDialog: (id) => uiStore.closeDialog(id),
      },
    })
  );
}
