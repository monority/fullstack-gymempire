/** Enregistrement Alpine de la vue Accueil. */
import { registerAlpine } from '../../lib/alpine';
import { createDashboardApp } from './dashboardApp';
import { t, getLocale, localizedPath, trExercise, trMuscle } from '../../i18n/client';

export function registerDashboard(): void {
  const LABELS = t(getLocale());

  registerAlpine('dashboardApp', () =>
    createDashboardApp({
      labels: LABELS.dashboard,
      localizedPath,
      locale: () => (getLocale() === 'en' ? 'en' : 'fr'),
      today: () => new Date(),
      onError: (error) => console.error('[dashboard] failed to load', error),
      translateExercise: (name) => trExercise(name),
      translateMuscle: (name) => trMuscle(name),
    })
  );
}
