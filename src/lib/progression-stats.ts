/**
 * progression-stats — Pure computation for progression index page (ProgressView V2).
 *
 * All functions are pure: data in, results out. No DOM, no localStorage.
 */

import { dateLocale, type Locale } from '../i18n/locale';
import {
  computeSessionPrimaryMuscle,
  daysBetweenCalendarDates,
  estimateSessionMinutes,
} from './dashboard-stats';
import { localDateKey, parseLocalDate } from './date';
import { formatWeightValue } from './format';
import { calculate1RM } from './storage/store';
import type { ProgressRecord, Session } from './storage/types';
import { unitLabel, type WeightUnit } from './units';
import { startOfWeek } from './week-aggregation';

export interface ExerciseProgression {
  exerciseId: string;
  name: string;
  muscle: string;
  estimated1RM: number;
  bestWeight: number;
  bestReps: number;
  date: string;
  lastSessionDate: string;
  sessionCount: number;
  history: ProgressRecord[];
}

export interface RollingDay {
  key: string;
  initial: string;
  done: boolean;
  isToday: boolean;
  fullLabel: string;
  ariaLabel: string;
}

export interface RecentSessionItem {
  id: string;
  title: string;
  meta: string;
  highlight: string;
}

export interface RecentSessionLabels {
  today: string;
  yesterday: string;
  daysAgo: string;
  minUnit: string;
  setSingular: string;
  setsPlural: string;
  completedTag: string;
  fallbackSessionTitle: string;
}

function completedDayKeys(sessions: Session[]): Set<string> {
  const keys = new Set<string>();
  for (const s of sessions) {
    if (s.status !== 'completed' || !s.date) continue;
    const d = parseLocalDate(s.date);
    if (!Number.isNaN(d.getTime())) keys.add(localDateKey(d));
  }
  return keys;
}

/** Completed sessions in the Sunday-anchored week containing `today`. */
export function computeWeekCompletedCount(sessions: Session[], today: Date): number {
  const start = startOfWeek(today);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  let count = 0;
  for (const s of sessions) {
    if (s.status !== 'completed' || !s.date) continue;
    const d = parseLocalDate(s.date);
    if (d >= start && d < end) count += 1;
  }
  return count;
}

/** Consecutive-day streak ending `today` (or yesterday when today has none). */
export function computeDayStreak(sessions: Session[], today: Date): number {
  const days = completedDayKeys(sessions);
  if (days.size === 0) return 0;

  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!days.has(localDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!days.has(localDateKey(cursor))) return 0;
  }

  let streak = 0;
  while (days.has(localDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/** Completed sessions in the calendar month of `today`. */
export function computeMonthCompletedCount(sessions: Session[], today: Date): number {
  const year = today.getFullYear();
  const month = today.getMonth();
  let count = 0;
  for (const s of sessions) {
    if (s.status !== 'completed' || !s.date) continue;
    const d = parseLocalDate(s.date);
    if (d.getFullYear() === year && d.getMonth() === month) count += 1;
  }
  return count;
}

/** Rolling 7-day strip ending on `today` (oldest first). */
export function computeLast7Days(
  sessions: Session[],
  today: Date,
  locale: Locale,
  labels: { dayDoneLabel: string; dayRestLabel: string }
): RollingDay[] {
  const days = completedDayKeys(sessions);
  const loc = dateLocale(locale);
  const out: RollingDay[] = [];

  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    const key = localDateKey(d);
    const done = days.has(key);
    const narrow = d.toLocaleDateString(loc, { weekday: 'narrow' });
    const fullLabel = d.toLocaleDateString(loc, {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
    });
    out.push({
      key,
      initial: narrow.charAt(0).toUpperCase(),
      done,
      isToday: offset === 0,
      fullLabel,
      ariaLabel: `${fullLabel} — ${done ? labels.dayDoneLabel : labels.dayRestLabel}`,
    });
  }
  return out;
}

function computeHighlightMap(
  chronological: Session[],
  unit: WeightUnit,
  completedTag: string,
  translateExercise: (name: string) => string
): Map<string, string> {
  const bestWeightByEx = new Map<string, number>();
  const highlights = new Map<string, string>();
  const uLabel = unitLabel(unit);

  for (const s of chronological) {
    let bestDelta = 0;
    let bestDeltaName = '';
    let heaviestWeight = 0;
    let heaviestReps = 0;
    let heaviestName = '';
    const sessionMaxes: Array<{ key: string; weight: number }> = [];

    for (const ex of s.exercises) {
      let maxW = 0;
      let maxReps = 0;
      for (const set of ex.sets) {
        if (!set.completed || set.weight <= 0) continue;
        if (set.weight > maxW || (set.weight === maxW && set.reps > maxReps)) {
          maxW = set.weight;
          maxReps = set.reps;
        }
      }
      if (maxW <= 0) continue;

      const exKey = ex.exerciseId || ex.name.trim().toLowerCase();
      const prev = bestWeightByEx.get(exKey) ?? 0;
      if (prev > 0 && maxW - prev > bestDelta) {
        bestDelta = maxW - prev;
        bestDeltaName = ex.name;
      }
      if (maxW > heaviestWeight) {
        heaviestWeight = maxW;
        heaviestReps = maxReps;
        heaviestName = ex.name;
      }
      sessionMaxes.push({ key: exKey, weight: maxW });
    }

    for (const { key, weight } of sessionMaxes) {
      const prev = bestWeightByEx.get(key) ?? 0;
      if (weight > prev) bestWeightByEx.set(key, weight);
    }

    if (bestDelta > 0) {
      highlights.set(
        s.id,
        `${translateExercise(bestDeltaName)} +${formatWeightValue(bestDelta, unit)} ${uLabel}`
      );
    } else if (heaviestWeight > 0) {
      highlights.set(
        s.id,
        `${translateExercise(heaviestName)} ${formatWeightValue(heaviestWeight, unit)} ${uLabel} × ${heaviestReps}`
      );
    } else {
      highlights.set(s.id, completedTag);
    }
  }

  return highlights;
}

/** Recent completed sessions formatted for ProgressView V2. */
export function buildRecentSessions(
  sessions: Session[],
  today: Date,
  locale: Locale,
  unit: WeightUnit,
  labels: RecentSessionLabels,
  deps: { translateExercise(name: string): string; translateMuscle(name: string): string },
  limit = 5
): RecentSessionItem[] {
  const completed = sessions
    .map((session, idx) => ({ session, idx, time: parseLocalDate(session.date).getTime() || 0 }))
    .filter((entry) => entry.session.status === 'completed');
  if (completed.length === 0) return [];

  const oldestFirst = [...completed].sort((a, b) => a.time - b.time || a.idx - b.idx);
  const highlights = computeHighlightMap(
    oldestFirst.map((e) => e.session),
    unit,
    labels.completedTag,
    deps.translateExercise
  );

  const newestFirst = [...completed].sort((a, b) => b.time - a.time || b.idx - a.idx);
  const loc = dateLocale(locale);

  return newestFirst.slice(0, limit).map(({ session: s }) => {
    const title =
      s.name.trim() ||
      deps.translateMuscle(computeSessionPrimaryMuscle(s)) ||
      labels.fallbackSessionTitle;

    const d = parseLocalDate(s.date);
    const diff = daysBetweenCalendarDates(d, today);
    const relDate =
      diff === 0
        ? labels.today
        : diff === 1
          ? labels.yesterday
          : diff <= 6
            ? labels.daysAgo.replace('{count}', String(diff))
            : d.toLocaleDateString(loc, { day: 'numeric', month: 'short' });

    const minutes = estimateSessionMinutes(s);
    const setsCount = s.exercises.reduce(
      (sum, ex) => sum + ex.sets.filter((set) => set.completed).length,
      0
    );
    const setUnit = setsCount === 1 ? labels.setSingular : labels.setsPlural;

    return {
      id: s.id,
      title,
      meta: `${relDate} · ${minutes} ${labels.minUnit} · ${setsCount} ${setUnit}`,
      highlight: highlights.get(s.id) ?? labels.completedTag,
    };
  });
}

/**
 * Compute per-exercise progression stats across all sessions.
 * Returns exercises sorted by best 1RM descending.
 */
export function computeExerciseProgression(sessions: Session[]): ExerciseProgression[] {
  const map = new Map<string, ExerciseProgression>();

  for (const session of sessions) {
    for (const ex of session.exercises) {
      accumulateExercise(map, ex, session.date);
    }
  }

  return Array.from(map.values())
    .filter((stat) => stat.history.length > 0)
    .sort((a, b) => b.estimated1RM - a.estimated1RM);
}

function accumulateExercise(
  map: Map<string, ExerciseProgression>,
  ex: {
    exerciseId: string;
    name: string;
    muscle: string;
    sets: { completed: boolean; weight: number; reps: number }[];
  },
  sessionDate: string
) {
  let stat = map.get(ex.exerciseId);
  if (!stat) {
    stat = {
      exerciseId: ex.exerciseId,
      name: ex.name,
      muscle: ex.muscle,
      estimated1RM: 0,
      bestWeight: 0,
      bestReps: 0,
      date: '',
      lastSessionDate: '',
      sessionCount: 0,
      history: [],
    };
    map.set(ex.exerciseId, stat);
  }
  let trackedInSession = false;
  for (const set of ex.sets) {
    if (!set.completed) continue;
    trackedInSession = true;
    const record: ProgressRecord = {
      exerciseId: ex.exerciseId,
      date: sessionDate,
      estimated1RM: calculate1RM(set.weight, set.reps),
      bestWeight: set.weight,
      bestReps: set.reps,
    };
    stat.history.push(record);
    if (record.estimated1RM > stat.estimated1RM) {
      stat.estimated1RM = record.estimated1RM;
      stat.bestWeight = record.bestWeight;
      stat.bestReps = record.bestReps;
      stat.date = record.date;
    }
  }
  if (trackedInSession) {
    stat.sessionCount += 1;
    if (!stat.lastSessionDate || sessionDate > stat.lastSessionDate) {
      stat.lastSessionDate = sessionDate;
    }
  }
}

/** Global max 1RM across all exercise progressions. */
export function computeMax1RM(stats: ExerciseProgression[]): number {
  let max = 0;
  for (const stat of stats) {
    if (stat.estimated1RM > max) max = stat.estimated1RM;
  }
  return max;
}

/** Height percentage (8..100) for a history bar tick. */
export function historyBarHeight(history: ProgressRecord[], value: number): number {
  if (history.length === 0 || value <= 0) return 0;
  const max = history.reduce((m, r) => (r.estimated1RM > m ? r.estimated1RM : m), 0);
  if (max <= 0) return 8;
  const pct = (value / max) * 100;
  return Math.max(8, Math.min(100, Math.round(pct)));
}
