/**
 * quickSession — Alpine factory for the Focus Mode workout view (V2).
 * All globals (clock, storage, wake-lock, rest event, i18n, tips) are injected.
 */
import type { Exercise, Session, SessionExercise } from '../../lib/storage/types';
import * as stats from '../../lib/quick-session-stats';
import type { QuickSessionDeps } from '../../lib/quick-session-stats';

export type { QuickSessionDeps };

export function createQuickSession(deps: QuickSessionDeps) {
  let cleanupKeyboard: (() => void) | null = null;
  const { labels, storage } = deps;
  const persist = (s: Session | null) =>
    s ? stats.persistActiveSession(s, storage.saveSession, storage.updateSession) : null;

  return {
    labels,
    state: 'working' as 'working' | 'completed',
    session: null as Session | null,
    allSessions: [] as Session[],
    catalog: [] as Exercise[],
    currentExerciseIndex: 0,
    pickerOpen: false,
    pickerQuery: '',
    startTime: 0,
    endTime: 0,
    canViewDetail: false,

    init() {
      this.allSessions = storage.getSessions();
      this.catalog = storage.getExercises();
      const { source: sourceId, session: sessionId } = deps.query();
      const res = stats.resolveInitialSession({
        sourceId,
        sessionId,
        freeName: labels.freeSessionName,
        now: deps.today(),
        ...storage,
      });
      ({ session: this.session, exerciseIndex: this.currentExerciseIndex } = res);
      this.startTime = deps.now();
      this.endTime = 0;
      this.canViewDetail = false;
      deps.wakeLock?.acquire();
      cleanupKeyboard = deps.installKeyboard?.(stats.buildQuickKeyboardActions(this)) ?? null;
    },
    destroy() {
      cleanupKeyboard?.();
      cleanupKeyboard = null;
      deps.wakeLock?.release();
    },
    get totalExercises() {
      return this.session?.exercises.length ?? 0;
    },
    get currentExercise(): SessionExercise | null {
      return this.session?.exercises[this.currentExerciseIndex] ?? null;
    },
    get isLastExercise() {
      return this.totalExercises > 0 && this.currentExerciseIndex >= this.totalExercises - 1;
    },
    get slideView() {
      return stats.buildActiveSlideView(this.currentExercise, this.session, this.allSessions, deps);
    },
    get filteredCatalog() {
      const { translateExercise, translateMuscle } = deps;
      return stats.filterCatalogExercises(
        this.catalog,
        this.pickerQuery,
        translateExercise,
        translateMuscle
      );
    },
    get finishSummary() {
      return stats.buildFinishSummaryFromSession(
        this.session,
        this.startTime,
        this.endTime || deps.now(),
        labels
      );
    },
    togglePicker() {
      this.pickerOpen = !this.pickerOpen;
      if (!this.pickerOpen) this.pickerQuery = '';
    },
    addExercise(exercise: Exercise) {
      if (!this.session) return;
      this.session.exercises.push(stats.createCatalogExerciseEntry(exercise, this.allSessions));
      this.session = persist(this.session);
      this.currentExerciseIndex = (this.session?.exercises.length ?? 1) - 1;
      this.pickerOpen = false;
      this.pickerQuery = '';
    },
    addSet() {
      if (!this.currentExercise) return;
      this.currentExercise.sets.push(stats.duplicateLastPendingSet(this.currentExercise));
      this.session = persist(this.session);
    },
    removeSet(setIndex: number) {
      if (!this.currentExercise || !stats.removeExerciseSet(this.currentExercise, setIndex)) return;
      this.session = persist(this.session);
    },
    adjustSet(setIndex: number, kind: 'weight' | 'reps', dir: 1 | -1) {
      const set = this.currentExercise?.sets[setIndex];
      if (!set) return;
      if (kind === 'weight') set.weight = stats.stepSetWeight(set.weight, dir, deps.unit());
      else set.reps = stats.stepSetReps(set.reps, dir);
      this.session = persist(this.session);
    },
    toggleSet(setIndex: number) {
      const ex = this.currentExercise;
      const set = ex?.sets[setIndex];
      if (!ex || !set) return;
      set.completed = !set.completed;
      this.session = persist(this.session);
      if (set.completed) {
        const restSec = Math.max(0, deps.restSecondsFor(ex.name, deps.defaultRestSeconds()));
        if (restSec > 0) deps.startRest(restSec);
      }
    },
    completeNextPendingSet() {
      const idx = this.currentExercise?.sets.findIndex((s) => !s.completed) ?? -1;
      if (idx >= 0) this.toggleSet(idx);
    },
    goToExercise(i: number) {
      if (i >= 0 && i < this.totalExercises) this.currentExerciseIndex = i;
    },
    nextOrFinish() {
      if (this.isLastExercise) this.finishSession();
      else this.goToExercise(this.currentExerciseIndex + 1);
    },
    finishSession() {
      if (!this.session) return;
      this.endTime = deps.now();
      ({ session: this.session, canViewDetail: this.canViewDetail } = stats.finalizeQuickSession(
        this.session,
        this.startTime,
        this.endTime,
        storage
      ));
      deps.wakeLock?.release();
      this.state = 'completed';
    },
    isExerciseDone: (ex: SessionExercise) =>
      ex.sets.length > 0 && ex.sets.every((s) => s.completed),
    formatWeightValue: (w: number) => stats.formatWeightValue(w, deps.unit()),
    weightUnit: () => deps.unit(),
    detailHref: (id?: string) => deps.detailHref(id || ''),
  };
}
