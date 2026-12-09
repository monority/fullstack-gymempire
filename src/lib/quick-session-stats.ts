/**
 * quick-session-stats — Pure computation functions for the focus session view.
 *
 * All functions are pure: they take data in, return results out.
 * No DOM, no localStorage, no Alpine dependency.
 */

import { localDateKey } from './date';
import { findLastExerciseWeight } from './dashboard-stats';
import type { ExerciseTip } from './exercise-tips';
import { formatDurationWithLabels, formatWeight, formatWeightValue } from './format';
import type { QuickSessionKeyboardActions } from './quick-session-keyboard';
import { fromInputWeight, toDisplayWeight, type WeightUnit } from './units';
import type { Exercise, Session, SessionExercise, SessionSet } from './storage/types';
import type { Dictionary } from '../i18n/types';

export interface QuickSessionDeps {
  labels: Dictionary['rapide'];
  storage: {
    getSessions: () => Session[];
    saveSession: (session: Omit<Session, 'id'>) => Session;
    updateSession: (id: string, updates: Partial<Session>) => void;
    getExercises: () => Exercise[];
  };
  defaultRestSeconds: () => number;
  restSecondsFor: (exerciseName: string, fallback: number) => number;
  unit: () => WeightUnit;
  now: () => number;
  today: () => Date;
  query: () => { source: string | null; session: string | null };
  startRest: (seconds: number) => void;
  getTip: (exerciseName: string) => ExerciseTip | undefined;
  translateExercise: (name: string) => string;
  translateMuscle: (muscle: string) => string;
  detailHref: (id: string) => string;
  wakeLock?: { acquire: () => void; release: () => void };
  installKeyboard?: (actions: QuickSessionKeyboardActions) => () => void;
}

export interface SessionStats {
  totalSets: number;
  recordedSets: number;
  totalExercises: number;
  completedExercises: number;
  totalVolume: number;
}

export { formatWeightValue };

/** Format seconds into duration string (implémentation unique dans lib/format). */
export function formatDuration(
  seconds: number | undefined,
  labels: { minShort: string; hShort: string; sShort: string }
): string {
  return formatDurationWithLabels(seconds, labels);
}

/** Date ISO YYYY-MM-DD pour une date donnée (injectable). */
export function todayISO(now: Date = new Date()): string {
  return localDateKey(now);
}

/** Compute aggregate stats for a session. */
export function computeSessionStats(session: Session): SessionStats {
  const totalSets = session.exercises.reduce((sum, ex) => sum + ex.sets.length, 0);
  const recordedSets = session.exercises.reduce(
    (sum, ex) => sum + ex.sets.filter((set) => set.completed).length,
    0
  );
  const totalExercises = session.exercises.length;
  const completedExercises = session.exercises.filter(
    (ex) => ex.sets.length > 0 && ex.sets.every((set) => set.completed)
  ).length;
  const totalVolume = session.exercises.reduce(
    (sum, ex) =>
      sum + ex.sets.reduce((v, set) => (set.completed ? v + set.weight * set.reps : v), 0),
    0
  );
  return { totalSets, recordedSets, totalExercises, completedExercises, totalVolume };
}

/** Most recent logged positive weight (kg) across completed sessions, newest first. */
export function findLatestWeight(
  sessions: Session[],
  exerciseId: string,
  exerciseName: string,
  excludeSessionId?: string
): number {
  const ordered = [...sessions]
    .filter((s) => s.id !== excludeSessionId)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return findLastExerciseWeight(ordered, exerciseId, exerciseName);
}

/** Build a fresh in-progress session payload cloned from a model session. */
export function buildSessionFromSource(
  source: Session,
  allSessions: Session[],
  now: Date
): Omit<Session, 'id'> {
  return {
    sourceSessionId: source.id,
    name: source.name,
    date: todayISO(now),
    status: 'in-progress',
    exercises: source.exercises.map((ex) => {
      const fallbackWeight = findLatestWeight(allSessions, ex.exerciseId, ex.name, source.id);
      return {
        ...ex,
        sets: ex.sets.map((set, idx) => ({
          ...set,
          setNumber: set.setNumber || idx + 1,
          weight: set.weight > 0 ? set.weight : fallbackWeight,
          completed: false,
          rpe: null,
        })),
      };
    }),
  };
}

/** Create an unsaved free session draft (persisted on first exercise added). */
export function createFreeSessionDraft(name: string, now: Date): Session {
  return {
    id: '',
    name,
    date: todayISO(now),
    status: 'in-progress',
    exercises: [],
  };
}

function firstPendingExerciseIndex(session: Session): number {
  const idx = session.exercises.findIndex((ex) => ex.sets.some((set) => !set.completed));
  return idx >= 0 ? idx : 0;
}

export interface ResolveSessionParams {
  sourceId?: string | null;
  sessionId?: string | null;
  freeName: string;
  now: Date;
  getSessions: () => Session[];
  saveSession: (session: Omit<Session, 'id'>) => Session;
  updateSession: (id: string, updates: Partial<Session>) => void;
}

/** Resolve initial session from `?session=`, `?source=`, or free draft. */
export function resolveInitialSession(params: ResolveSessionParams): {
  session: Session;
  exerciseIndex: number;
} {
  const all = params.getSessions();

  if (params.sessionId) {
    const existing = all.find((s) => s.id === params.sessionId);
    if (existing) {
      if (existing.status === 'planned') {
        existing.status = 'in-progress';
        params.updateSession(existing.id, { status: 'in-progress' });
      }
      return { session: existing, exerciseIndex: firstPendingExerciseIndex(existing) };
    }
  }

  if (params.sourceId) {
    const source = all.find((s) => s.id === params.sourceId);
    if (source) {
      if (source.status === 'in-progress') {
        return { session: source, exerciseIndex: firstPendingExerciseIndex(source) };
      }
      const created = params.saveSession(buildSessionFromSource(source, all, params.now));
      return { session: created, exerciseIndex: 0 };
    }
  }

  return { session: createFreeSessionDraft(params.freeName, params.now), exerciseIndex: 0 };
}

/** Create a 3-set SessionExercise entry from a catalog exercise, pre-filled with last weight. */
export function createCatalogExerciseEntry(
  exercise: Exercise,
  allSessions: Session[]
): SessionExercise {
  const weight = findLatestWeight(allSessions, exercise.id, exercise.name);
  return {
    exerciseId: exercise.id,
    name: exercise.name,
    muscle: exercise.muscle,
    sets: [1, 2, 3].map((setNumber) => ({
      exerciseId: exercise.id,
      setNumber,
      weight,
      reps: 10,
      type: 'work' as const,
      completed: false,
    })),
  };
}

/** Duplicate the last pending set (or last set) as a new uncompleted set. */
export function duplicateLastPendingSet(ex: SessionExercise): SessionSet {
  const pending = [...ex.sets].reverse().find((s) => !s.completed);
  const template = pending ?? ex.sets[ex.sets.length - 1];
  return {
    exerciseId: ex.exerciseId,
    setNumber: ex.sets.length + 1,
    weight: template?.weight ?? 0,
    reps: template?.reps ?? 10,
    type: template?.type ?? 'work',
    completed: false,
  };
}

/** Remove one set by index (only when > 1 set remains) and renumber. */
export function removeExerciseSet(ex: SessionExercise, setIndex: number): boolean {
  if (ex.sets.length <= 1 || setIndex < 0 || setIndex >= ex.sets.length) return false;
  ex.sets.splice(setIndex, 1);
  ex.sets.forEach((s, i) => {
    s.setNumber = i + 1;
  });
  return true;
}

/** Step weight in the user's unit (2.5 kg or 5 lbs) and return canonical kg. */
export function stepSetWeight(currentKg: number, direction: 1 | -1, unit: WeightUnit): number {
  const step = unit === 'lbs' ? 5 : 2.5;
  const currentDisplay = toDisplayWeight(currentKg, unit);
  const nextDisplay = Math.max(0, Math.round((currentDisplay + direction * step) * 10) / 10);
  return fromInputWeight(nextDisplay, unit);
}

/** Step reps by 1, clamped at 0. */
export function stepSetReps(currentReps: number, direction: 1 | -1): number {
  return Math.max(0, Math.round((currentReps || 0) + direction));
}

/** Format "Muscle · N séries · 10 reps · Dernier : 22 kg". */
export function buildExerciseSubtitle(
  ex: SessionExercise,
  allSessions: Session[],
  currentSessionId: string,
  unit: WeightUnit,
  translateMuscle: (muscle: string) => string,
  labels: { setsShort: string; setSingular: string; repsUnit: string; lastWeightPrefix: string }
): string {
  const muscle = translateMuscle(ex.muscle);
  const count = ex.sets.length;
  const setWord = count === 1 ? labels.setSingular : labels.setsShort;
  const refSet = ex.sets.find((s) => s.type === 'work') ?? ex.sets[0];
  const reps = refSet?.reps ?? 0;
  const ownMax = ex.sets.reduce((m, s) => Math.max(m, s.weight || 0), 0);
  const latest = findLatestWeight(allSessions, ex.exerciseId, ex.name, currentSessionId) || ownMax;

  const parts = [muscle, `${count} ${setWord}`, `${reps} ${labels.repsUnit}`];
  if (latest > 0) parts.push(`${labels.lastWeightPrefix} ${formatWeight(latest, unit)}`);
  return parts.filter(Boolean).join(' · ');
}

/** Split flat tip description into bullet cues. */
export function splitTipCues(description?: string): string[] {
  if (!description) return [];
  return description
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Fallback YouTube search URL when an exercise has no curated tip entry. */
export function buildYoutubeSearchUrl(name: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(`${name} exercise form`)}`;
}

/** Filter catalog exercises by localized name or muscle. */
export function filterCatalogExercises(
  catalog: Exercise[],
  query: string,
  translateExercise: (name: string) => string,
  translateMuscle: (muscle: string) => string
): Exercise[] {
  const q = query.trim().toLowerCase();
  if (!q) return catalog;
  return catalog.filter((ex) => {
    const trName = translateExercise(ex.name).toLowerCase();
    const trMuscle = translateMuscle(ex.muscle).toLowerCase();
    return (
      trName.includes(q) ||
      ex.name.toLowerCase().includes(q) ||
      trMuscle.includes(q) ||
      ex.muscle.toLowerCase().includes(q)
    );
  });
}

/** Build the summary line on the finish screen. */
export function buildFinishSummary(
  stats: SessionStats,
  durationSeconds: number,
  labels: {
    finishSummary: string;
    exercisesUnit: string;
    exerciseSingular: string;
    setsShort: string;
    setSingular: string;
    minShort: string;
    hShort: string;
    sShort: string;
  }
): string {
  const exLabel = stats.totalExercises === 1 ? labels.exerciseSingular : labels.exercisesUnit;
  const setLabel = stats.recordedSets === 1 ? labels.setSingular : labels.setsShort;
  return labels.finishSummary
    .replace('{exercises}', `${stats.completedExercises}/${stats.totalExercises}`)
    .replace('{exercisesUnit}', exLabel)
    .replace('{sets}', `${stats.recordedSets}/${stats.totalSets}`)
    .replace('{setsUnit}', setLabel)
    .replace('{duration}', formatDuration(durationSeconds, labels));
}

/** Persist active session exercises (saving lazily for free drafts). */
export function persistActiveSession(
  session: Session,
  saveSession: (s: Omit<Session, 'id'>) => Session,
  updateSession: (id: string, updates: Partial<Session>) => void
): Session {
  if (!session.id) {
    const { id: _id, ...payload } = session;
    return saveSession(payload);
  }
  updateSession(session.id, { exercises: session.exercises });
  return session;
}

/** Mark session completed with final duration and persist. */
export function completeActiveSession(
  session: Session,
  duration: number,
  saveSession: (s: Omit<Session, 'id'>) => Session,
  updateSession: (id: string, updates: Partial<Session>) => void
): Session {
  const updated: Session = { ...session, status: 'completed', duration };
  if (updated.id) {
    updateSession(updated.id, { status: 'completed', duration, exercises: updated.exercises });
    return updated;
  }
  if (updated.exercises.length > 0) {
    const { id: _id, ...payload } = updated;
    return saveSession(payload);
  }
  return updated;
}

/** Build finish summary directly from session + start/end timestamps. */
export function buildFinishSummaryFromSession(
  session: Session | null,
  startTime: number,
  endTime: number,
  labels: Parameters<typeof buildFinishSummary>[2]
): string {
  const s = session
    ? computeSessionStats(session)
    : { totalSets: 0, recordedSets: 0, totalExercises: 0, completedExercises: 0, totalVolume: 0 };
  const duration = startTime ? Math.max(1, Math.floor((endTime - startTime) / 1000)) : 0;
  return buildFinishSummary(s, duration, labels);
}

/** Compute positive session duration in seconds from start/end timestamps. */
export function computeSessionDuration(startTime: number, endTime: number): number {
  return startTime ? Math.max(1, Math.floor((endTime - startTime) / 1000)) : 0;
}

/** Complete an active session with duration and check whether it persisted. */
export function finalizeQuickSession(
  session: Session,
  startTime: number,
  endTime: number,
  storage: Pick<QuickSessionDeps['storage'], 'getSessions' | 'saveSession' | 'updateSession'>
): { session: Session; canViewDetail: boolean } {
  const dur = computeSessionDuration(startTime, endTime);
  const next = completeActiveSession(session, dur, storage.saveSession, storage.updateSession);
  return { session: next, canViewDetail: isSessionPersisted(next, storage.getSessions) };
}

/** Verify that a session id was actually persisted (false in read-only Demo Mode). */
export function isSessionPersisted(session: Session | null, getSessions: () => Session[]): boolean {
  return Boolean(session?.id && getSessions().some((s) => s.id === session.id));
}

/** Build active exercise slide view (subtitle, coaching cues, YouTube URL). */
export function buildActiveSlideView(
  exercise: SessionExercise | null,
  session: Session | null,
  allSessions: Session[],
  deps: Pick<QuickSessionDeps, 'unit' | 'translateMuscle' | 'getTip'> & {
    labels: Parameters<typeof buildExerciseSubtitle>[5];
  }
): { subtitle: string; cues: string[]; videoUrl: string } {
  if (!exercise || !session) return { subtitle: '', cues: [], videoUrl: '' };
  const tip = deps.getTip(exercise.name);
  return {
    subtitle: buildExerciseSubtitle(
      exercise,
      allSessions,
      session.id,
      deps.unit(),
      deps.translateMuscle,
      deps.labels
    ),
    cues: splitTipCues(tip?.description),
    videoUrl: tip?.videoUrl || buildYoutubeSearchUrl(exercise.name),
  };
}

/** Map focus session controls to shared keyboard actions. */
export function buildQuickKeyboardActions(host: {
  state: 'working' | 'completed';
  currentExerciseIndex: number;
  pickerOpen: boolean;
  completeNextPendingSet: () => void;
  goToExercise: (i: number) => void;
}): QuickSessionKeyboardActions {
  return {
    get state() {
      return host.state;
    },
    isResting: false,
    skipRest: () => {},
    completeSet: () => host.completeNextPendingSet(),
    nextSet: () => host.goToExercise(host.currentExerciseIndex + 1),
    prevSet: () => host.goToExercise(host.currentExerciseIndex - 1),
    reset: () => {},
    exit: () => {
      host.pickerOpen = false;
    },
  };
}
