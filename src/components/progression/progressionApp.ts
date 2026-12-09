/**
 * Logique Alpine de la vue Suivi (ProgressView V2).
 * L'horloge, la locale et les traducteurs sont injectés : aucun `new Date()` direct.
 */

import type { Dictionary } from '../../i18n/types';
import { getSessions } from '../../lib/storage/sessions';
import { getSettings } from '../../lib/storage/settings';
import {
  buildRecentSessions,
  computeDayStreak,
  computeLast7Days,
  computeMonthCompletedCount,
  computeWeekCompletedCount,
  type RecentSessionItem,
  type RollingDay,
} from '../../lib/progression-stats';

export type ProgressionLabels = Pick<
  Dictionary['progression'],
  | 'daysShort'
  | 'dayDoneLabel'
  | 'dayRestLabel'
  | 'today'
  | 'yesterday'
  | 'daysAgo'
  | 'minUnit'
  | 'setSingular'
  | 'setsPlural'
  | 'completedTag'
  | 'fallbackSessionTitle'
>;

export interface ProgressionAppDeps {
  labels: ProgressionLabels;
  locale(): 'fr' | 'en';
  today(): Date;
  localizedPath(path: string): string;
  translateExercise(name: string): string;
  translateMuscle(name: string): string;
}

export function buildProgressionDeps(
  L: Dictionary,
  adapters: Pick<
    ProgressionAppDeps,
    'locale' | 'localizedPath' | 'translateExercise' | 'translateMuscle'
  > & {
    today?: () => Date;
  }
): ProgressionAppDeps {
  const p = L.progression;
  return {
    labels: {
      daysShort: p.daysShort,
      dayDoneLabel: p.dayDoneLabel,
      dayRestLabel: p.dayRestLabel,
      today: p.today,
      yesterday: p.yesterday,
      daysAgo: p.daysAgo,
      minUnit: p.minUnit,
      setSingular: p.setSingular,
      setsPlural: p.setsPlural,
      completedTag: p.completedTag,
      fallbackSessionTitle: p.fallbackSessionTitle,
    },
    locale: adapters.locale,
    today: adapters.today ?? (() => new Date()),
    localizedPath: adapters.localizedPath,
    translateExercise: adapters.translateExercise,
    translateMuscle: adapters.translateMuscle,
  };
}

export interface ProgressionApp {
  weekDone: number;
  weeklyGoal: number;
  streakDays: number;
  monthSessions: number;
  last7Days: RollingDay[];
  recentSessions: RecentSessionItem[];
  readonly weekGoalText: string;
  readonly streakText: string;
  init(): void;
  recompute(): void;
  sessionHref(id: string): string;
}

export function createProgressionApp(deps: ProgressionAppDeps): ProgressionApp {
  const { labels } = deps;
  return {
    weekDone: 0,
    weeklyGoal: 3,
    streakDays: 0,
    monthSessions: 0,
    last7Days: [],
    recentSessions: [],

    init() {
      this.recompute();
    },

    recompute() {
      const sessions = getSessions();
      const settings = getSettings();
      const now = deps.today();
      const locale = deps.locale();
      const goal = Math.max(1, Math.min(7, settings.weeklyGoal || 3));

      this.weeklyGoal = goal;
      this.weekDone = computeWeekCompletedCount(sessions, now);
      this.streakDays = computeDayStreak(sessions, now);
      this.monthSessions = computeMonthCompletedCount(sessions, now);
      this.last7Days = computeLast7Days(sessions, now, locale, labels);
      this.recentSessions = buildRecentSessions(sessions, now, locale, settings.unit, labels, deps);
    },

    get weekGoalText() {
      return `${this.weekDone} / ${this.weeklyGoal}`;
    },

    get streakText() {
      return `${this.streakDays} ${labels.daysShort}`;
    },

    sessionHref(id) {
      return `${deps.localizedPath('/sessions/detail')}?id=${encodeURIComponent(id)}`;
    },
  };
}
