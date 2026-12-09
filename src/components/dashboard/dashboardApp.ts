/**
 * Logique Alpine de la vue Accueil (TodayView V2).
 * L'horloge, la locale et les traducteurs sont injectés : aucun `new Date()` direct.
 */

import type { Dictionary } from '../../i18n/types';
import { getSessions, getSessionsThisWeek } from '../../lib/storage/sessions';
import { getExercises } from '../../lib/storage/exercises';
import { getSettings } from '../../lib/storage/settings';
import type { Session } from '../../lib/storage/types';
import { formatWeight } from '../../lib/format';
import {
  buildTodayAlternatives,
  buildTodayExercises,
  buildWeekProgress,
  formatLastCompletedLabel,
  formatSessionShortMeta,
  formatWeekdayLabel,
  pickDailyCoachTip,
  pickUniqueSessionModels,
  type TodayAlternative,
  type TodayExerciseItem,
} from '../../lib/dashboard-stats';

export type { TodayAlternative, TodayExerciseItem };

export interface DashboardAppDeps {
  labels: Dictionary['dashboard'];
  localizedPath(path: string): string;
  locale(): 'fr' | 'en';
  today(): Date;
  onError(error: unknown): void;
  translateExercise(name: string): string;
  translateMuscle(name: string): string;
}

export type DashboardApp = ReturnType<typeof createDashboardApp>;

export function createDashboardApp(deps: DashboardAppDeps) {
  const { labels } = deps;
  return {
    sessions: [] as Session[],
    models: [] as Session[],
    settings: getSettings(),
    weeklyDone: 0,
    selectedId: 'free',
    labels,
    isLoading: true,
    loadError: false,

    init() {
      this.loadDashboard();
    },
    retry() {
      this.loadDashboard();
    },
    loadDashboard() {
      this.isLoading = true;
      this.loadError = false;
      try {
        getExercises();
        this.sessions = getSessions().sort(
          (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
        );
        this.models = pickUniqueSessionModels(this.sessions);
        this.settings = getSettings();
        this.weeklyDone = getSessionsThisWeek().length;
        this.selectedId = this.models[0]?.id ?? 'free';
      } catch (error) {
        deps.onError(error);
        this.loadError = true;
      } finally {
        this.isLoading = false;
      }
    },
    selectSession(id: string) {
      this.selectedId = id === 'free' || this.models.some((m) => m.id === id) ? id : 'free';
    },

    get selectedSession(): Session | null {
      return this.models.find((s) => s.id === this.selectedId) ?? null;
    },
    get heroTitle() {
      return this.selectedSession ? this.selectedSession.name : labels.freeSessionTitle;
    },
    get heroMeta() {
      const day = formatWeekdayLabel(deps.today(), deps.locale());
      return this.selectedSession
        ? `${formatSessionShortMeta(this.selectedSession, labels)} · ${day}`
        : `${labels.freeSessionMeta} · ${day}`;
    },
    get ctaHref() {
      return this.selectedSession
        ? deps.localizedPath(
            `/sessions/quick?source=${encodeURIComponent(this.selectedSession.id)}`
          )
        : deps.localizedPath('/sessions/quick');
    },
    get exercisesToggleLabel() {
      const n = this.selectedExercises.length;
      return n === 1 ? labels.seeOneExercise : labels.seeExercises.replace('{count}', String(n));
    },
    get selectedExercises() {
      return buildTodayExercises(
        this.selectedSession,
        this.sessions,
        this.settings.unit,
        deps.translateExercise,
        formatWeight
      );
    },
    get alternatives() {
      return buildTodayAlternatives(this.models, labels);
    },
    get weekSummaryText() {
      return buildWeekProgress(this.weeklyDone, this.settings.weeklyGoal, labels).text;
    },
    get weeklyDots() {
      return buildWeekProgress(this.weeklyDone, this.settings.weeklyGoal, labels).dots;
    },
    get coachTip() {
      return pickDailyCoachTip(labels.coachTips, deps.today());
    },
    get lastSessionLabel() {
      return formatLastCompletedLabel(this.sessions, deps.today(), deps.translateMuscle, {
        ...labels,
        fallbackTitle: labels.title,
      });
    },
  };
}
