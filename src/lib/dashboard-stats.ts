/**
 * dashboard-stats — Pure computation functions for the dashboard.
 *
 * Extracted from pages/index.astro for testability and reuse.
 * All functions are pure: they take data in, return results out.
 * No DOM, no localStorage, no Alpine dependency.
 */

import { parseLocalDate, localDateKey as dateKey } from './date';
export { dateKey };
import { startOfWeek as sundayOfWeek } from './week-aggregation';
import { calculate1RM } from './storage/store';
import type { Session, SessionExercise } from './storage/types';
import type { WeightUnit } from './units';
import { dateLocale, type Locale } from '../i18n/locale';

/** Sum of weight × reps over completed sets. */
export function computeSessionVolume(session: Session): number {
  return session.exercises.reduce((sum, ex) => {
    return (
      sum +
      ex.sets.reduce((sSum, set) => {
        return sSum + (set.completed ? set.weight * set.reps : 0);
      }, 0)
    );
  }, 0);
}

/** Most frequent muscle across the session's exercises ('' when none). */
export function computeSessionPrimaryMuscle(session: Session): string {
  const counts = new Map<string, number>();
  for (const ex of session.exercises) {
    if (!ex.muscle) continue;
    counts.set(ex.muscle, (counts.get(ex.muscle) ?? 0) + 1);
  }
  let best = '';
  let bestCount = 0;
  for (const [muscle, count] of counts) {
    if (count > bestCount) {
      best = muscle;
      bestCount = count;
    }
  }
  return best;
}

/** Total volume across all sessions. */
export function computeTotalVolume(sessions: Session[]): number {
  return sessions.reduce((sum, s) => sum + computeSessionVolume(s), 0);
}

/** Sum of session volumes for today. */
export function computeTodayVolume(sessions: Session[]): number {
  const key = dateKey(new Date());
  return sessions
    .filter((s) => dateKey(parseLocalDate(s.date)) === key)
    .reduce((sum, s) => sum + computeSessionVolume(s), 0);
}

/** Number of sessions today. */
export function computeTodaySessions(sessions: Session[]): number {
  const key = dateKey(new Date());
  return sessions.filter((s) => dateKey(parseLocalDate(s.date)) === key).length;
}

/** Count of distinct exercises across today's sessions. */
export function computeTodayExercises(sessions: Session[]): number {
  const key = dateKey(new Date());
  const seen = new Set<string>();
  for (const s of sessions) {
    if (dateKey(parseLocalDate(s.date)) !== key) continue;
    for (const ex of s.exercises) seen.add(ex.exerciseId);
  }
  return seen.size;
}

/** Number of unique exercises with at least one completed set. */
export function computeBestPRs(sessions: Session[]): number {
  const trained = new Set<string>();
  for (const s of sessions) {
    for (const ex of s.exercises) {
      if (ex.sets.some((set) => set.completed)) {
        trained.add(ex.exerciseId);
      }
    }
  }
  return trained.size;
}

/** Highest estimated 1RM across all completed sets. */
export function computeTop1RM(sessions: Session[]): number {
  let best = 0;
  for (const s of sessions) {
    for (const ex of s.exercises) {
      for (const set of ex.sets) {
        if (!set.completed) continue;
        const oneRM = calculate1RM(set.weight, set.reps);
        if (oneRM > best) best = oneRM;
      }
    }
  }
  return best;
}

/** Per-day volume sums (index = getDay(), 0 = Sunday), this week. */
export function computeWeeklyVolumeByDay(sessions: Session[]): number[] {
  const arr = Array.from({ length: 7 }, () => 0);
  const now = new Date();
  const startOfWeek = sundayOfWeek(now);
  for (const s of sessions) {
    const d = parseLocalDate(s.date);
    if (d < startOfWeek) continue;
    arr[d.getDay()] += computeSessionVolume(s);
  }
  return arr;
}

/**
 * Sessions and completed sets per weekday (index = getDay(), 0 = Sunday).
 * `now` is injectable so the dashboard can use its own clock.
 */
export function computeWeeklyActivityByDay(
  sessions: Session[],
  now: Date = new Date()
): { sessions: number[]; sets: number[] } {
  const sessionCounts = Array.from({ length: 7 }, () => 0);
  const setCounts = Array.from({ length: 7 }, () => 0);
  const startOfWeek = sundayOfWeek(now);
  for (const session of sessions) {
    const date = parseLocalDate(session.date);
    if (date < startOfWeek) continue;
    const day = date.getDay();
    sessionCounts[day] += 1;
    setCounts[day] += session.exercises.reduce(
      (total, exercise) => total + exercise.sets.filter((set) => set.completed).length,
      0
    );
  }
  return { sessions: sessionCounts, sets: setCounts };
}

/**
 * Consecutive-day streak ending today (or yesterday if today has
 * no session yet). Returns 0 when no completed sessions or when
 * most recent training day is older than yesterday.
 */
export function computeStreak(sessions: Session[]): number {
  const completedDays = new Set(
    sessions.filter((s) => s.status === 'completed').map((s) => dateKey(parseLocalDate(s.date)))
  );
  if (completedDays.size === 0) return 0;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const cursor = new Date(today);

  if (!completedDays.has(dateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!completedDays.has(dateKey(cursor))) return 0;
  }

  let count = 0;
  while (completedDays.has(dateKey(cursor))) {
    count++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

/** Estimated session duration in minutes (uses recorded duration when present). */
export function estimateSessionMinutes(session: Session): number {
  if (typeof session.duration === 'number' && session.duration >= 60) {
    return Math.round(session.duration / 60);
  }
  const sets = session.exercises.reduce((sum, ex) => sum + (ex.sets?.length ?? 0), 0);
  return Math.max(15, Math.round(sets * 3));
}

const STATUS_PRIORITY: Record<Session['status'], number> = {
  'in-progress': 0,
  planned: 1,
  completed: 2,
};

/**
 * Picks up to `limit` unique session templates/models from storage.
 * Prioritizes in-progress > planned > newest completed, deduplicating by name.
 */
export function pickUniqueSessionModels(sessions: Session[], limit = 6): Session[] {
  const ordered = [...sessions]
    .filter((s) => s.exercises.length > 0)
    .sort((a, b) => {
      const pDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
      if (pDiff !== 0) return pDiff;
      return new Date(b.date).getTime() - new Date(a.date).getTime();
    });

  const seen = new Set<string>();
  const out: Session[] = [];
  for (const s of ordered) {
    const key = s.name.trim().toLowerCase() || s.id;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= limit) break;
  }
  return out;
}

/** Most recent logged positive weight (kg) for an exercise across sessions. */
export function findLastExerciseWeight(
  sessions: Session[],
  exerciseId: string,
  exerciseName: string
): number {
  const normName = exerciseName.trim().toLowerCase();
  for (const s of sessions) {
    if (s.status !== 'completed') continue;
    for (const ex of s.exercises) {
      if (ex.exerciseId !== exerciseId && ex.name.trim().toLowerCase() !== normName) continue;
      let best = 0;
      for (const set of ex.sets) {
        if (set.completed && set.weight > best) best = set.weight;
      }
      if (best > 0) return best;
    }
  }
  return 0;
}

/** Formats "3 × 10 · 22 kg" (or "3 × 10" when weight is 0). */
export function summarizeExerciseSets(
  ex: SessionExercise,
  fallbackWeight: number,
  unit: WeightUnit,
  formatWeightFn: (kg: number, u: WeightUnit) => string
): string {
  const setsCount = ex.sets.length;
  const refSet = ex.sets.find((s) => s.type === 'work') ?? ex.sets[0];
  const reps = refSet?.reps ?? 0;
  const ownMax = ex.sets.reduce((m, s) => Math.max(m, s.weight || 0), 0);
  const weight = ownMax > 0 ? ownMax : fallbackWeight;
  const base = `${setsCount} × ${reps}`;
  return weight > 0 ? `${base} · ${formatWeightFn(weight, unit)}` : base;
}

/** Whole local calendar days elapsed between `from` and `to`. */
export function daysBetweenCalendarDates(from: Date, to: Date): number {
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  const b = new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime();
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

/** Capitalized localized weekday name ("Mardi", "Tuesday"). */
export function formatWeekdayLabel(today: Date, locale: Locale): string {
  const raw = today.toLocaleDateString(dateLocale(locale), { weekday: 'long' });
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/** Short session metadata ("45 min · 4 exercices"). */
export function formatSessionShortMeta(
  session: Session,
  labels: { minUnit: string; exoSingular: string; exoPlural: string }
): string {
  const count = session.exercises.length;
  const unit = count === 1 ? labels.exoSingular : labels.exoPlural;
  return `${estimateSessionMinutes(session)} ${labels.minUnit} · ${count} ${unit}`;
}

/** Deterministic daily rotation across coach tips. */
export function pickDailyCoachTip<T>(tips: readonly T[], today: Date): T {
  const dayNum = Math.floor(
    Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / 86_400_000
  );
  return tips[Math.abs(dayNum) % tips.length];
}

/** Label of the most recent completed session ("Jambes · il y a 2 jours"). */
export function formatLastCompletedLabel(
  sessions: Session[],
  today: Date,
  translateMuscle: (muscle: string) => string,
  labels: {
    noLastSession: string;
    today: string;
    yesterday: string;
    daysAgo: string;
    fallbackTitle: string;
  }
): string {
  const last = sessions.find((s) => s.status === 'completed');
  if (!last) return labels.noLastSession;
  const subject =
    last.name.trim() || translateMuscle(computeSessionPrimaryMuscle(last)) || labels.fallbackTitle;
  const diff = daysBetweenCalendarDates(parseLocalDate(last.date), today);
  const rel =
    diff === 0
      ? labels.today
      : diff === 1
        ? labels.yesterday
        : labels.daysAgo.replace('{count}', String(diff));
  return `${subject} · ${rel}`;
}

export interface TodayExerciseItem {
  key: string;
  name: string;
  summary: string;
}

export interface TodayAlternative {
  id: string;
  title: string;
  meta: string;
  isFree: boolean;
}

/** Builds exercise preview rows for the selected session. */
export function buildTodayExercises(
  selected: Session | null,
  allSessions: Session[],
  unit: WeightUnit,
  translateExercise: (name: string) => string,
  formatWeightFn: (kg: number, u: WeightUnit) => string
): TodayExerciseItem[] {
  if (!selected) return [];
  return selected.exercises.map((ex, i) => ({
    key: `${ex.exerciseId}-${i}`,
    name: translateExercise(ex.name),
    summary: summarizeExerciseSets(
      ex,
      findLastExerciseWeight(allSessions, ex.exerciseId, ex.name),
      unit,
      formatWeightFn
    ),
  }));
}

/** Builds the session switcher list (unique models + free session option). */
export function buildTodayAlternatives(
  models: Session[],
  labels: {
    minUnit: string;
    exoSingular: string;
    exoPlural: string;
    freeSessionTitle: string;
    freeSessionMeta: string;
  }
): TodayAlternative[] {
  const list: TodayAlternative[] = models.map((s) => ({
    id: s.id,
    title: s.name,
    meta: formatSessionShortMeta(s, labels),
    isFree: false,
  }));
  list.push({
    id: 'free',
    title: labels.freeSessionTitle,
    meta: labels.freeSessionMeta,
    isFree: true,
  });
  return list;
}

/** Formats "2 / 3 séances" and builds the boolean dot array for the weekly goal. */
export function buildWeekProgress(
  weeklyDone: number,
  weeklyGoal: number,
  labels: { sessionSingular: string; sessionsUnit: string }
): { text: string; dots: boolean[] } {
  const goal = Math.max(1, Math.min(7, weeklyGoal || 3));
  const unit = goal === 1 ? labels.sessionSingular : labels.sessionsUnit;
  return {
    text: `${weeklyDone} / ${goal} ${unit}`,
    dots: Array.from({ length: goal }, (_, i) => i < weeklyDone),
  };
}
