import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createQuickSession, type QuickSessionDeps } from '../quickSession';
import type { Exercise, Session } from '../../../lib/storage/types';

const LABELS = {
  title: 'Séance rapide',
  quitLink: 'Quitter',
  quitAria: 'Quitter',
  progressAria: 'Progression',
  exerciseCounterAria: 'Exercice {index} : {name}',
  addExerciseBtn: 'Exercice',
  addExerciseLabel: '+ Ajouter un exercice',
  addExerciseTitle: 'Ajouter un exercice',
  searchExercisePlaceholder: 'Rechercher…',
  closePickerAria: 'Fermer',
  noMatchingExercises: 'Aucun exercice',
  freeSessionName: 'Séance libre',
  freeEmptyTitle: 'Séance libre',
  freeEmptyDesc: 'Ajoute un exercice',
  demoSummary: 'Comment faire',
  noTipAvailable: 'Aucune consigne',
  youtubeMeta: 'YouTube',
  decreaseWeightAria: 'Diminuer poids',
  increaseWeightAria: 'Augmenter poids',
  decreaseRepsAria: 'Diminuer reps',
  increaseRepsAria: 'Augmenter reps',
  validateSetAria: 'Valider la série {n}',
  addSetBtn: '+ Ajouter une série',
  prevExercise: '← Précédent',
  nextExercise: 'Exercice suivant →',
  finishSession: 'Terminer la séance',
  finishTitle: 'Séance terminée',
  finishSummary: '{exercises} {exercisesUnit} · {sets} {setsUnit} · {duration}',
  backHome: "Retour à l'accueil",
  viewDetail: 'Voir le détail',
  lastWeightPrefix: 'Dernier :',
  setsShort: 'séries',
  setSingular: 'série',
  exercisesUnit: 'exercices',
  exerciseSingular: 'exercice',
  repsUnit: 'reps',
  hShort: 'h',
  minShort: 'min',
  sShort: 's',
  setsDone: 'Séries',
  duration: 'Durée',
  exercises: 'Exercices',
} as QuickSessionDeps['labels'];

function makeTemplate(): Session {
  return {
    id: 'tpl-1',
    name: 'Push',
    date: '2026-11-16',
    status: 'completed',
    exercises: [
      {
        exerciseId: 'e1',
        name: 'Développé couché barre',
        muscle: 'Pectoraux',
        sets: [
          { exerciseId: 'e1', setNumber: 1, weight: 80, reps: 8, type: 'work', completed: true },
          { exerciseId: 'e1', setNumber: 2, weight: 80, reps: 8, type: 'work', completed: true },
        ],
      },
      {
        exerciseId: 'e2',
        name: 'Curl haltères',
        muscle: 'Biceps',
        sets: [
          { exerciseId: 'e2', setNumber: 1, weight: 14, reps: 10, type: 'work', completed: true },
        ],
      },
    ],
  };
}

const CATALOG: Exercise[] = [
  {
    id: 'e1',
    name: 'Développé couché barre',
    muscle: 'Pectoraux',
    category: 'Barre',
    createdAt: '',
  },
  { id: 'e3', name: 'Squat barre', muscle: 'Quadriceps', category: 'Barre', createdAt: '' },
];

function makeDeps(
  query: { source: string | null; session: string | null } = { source: 'tpl-1', session: null }
) {
  const sessions: Session[] = [makeTemplate()];
  const updates: Array<{ id: string; data: Partial<Session> }> = [];
  const restStarts: number[] = [];
  let nowMs = 1_000_000;
  const wakeLock = { acquire: vi.fn(), release: vi.fn() };
  const cleanupKb = vi.fn();

  const deps: QuickSessionDeps = {
    labels: LABELS,
    storage: {
      getSessions: () => sessions,
      saveSession: (s) => {
        const created = { ...s, id: `live-${sessions.length}` } as Session;
        sessions.push(created);
        return created;
      },
      updateSession: (id, data) => {
        updates.push({ id, data });
        const idx = sessions.findIndex((s) => s.id === id);
        if (idx >= 0) sessions[idx] = { ...sessions[idx], ...data };
      },
      getExercises: () => CATALOG,
    },
    defaultRestSeconds: () => 90,
    restSecondsFor: (name, fallback) => (name === 'Développé couché barre' ? 150 : fallback),
    unit: () => 'kg',
    now: () => nowMs,
    today: () => new Date(2026, 10, 20),
    query: () => query,
    startRest: (sec) => restStarts.push(sec),
    getTip: (name) =>
      name === 'Développé couché barre'
        ? {
            description: 'Omoplates serrées. Pousse fort.',
            muscles: '',
            mistakes: '',
            videoUrl: 'https://yt.test/bench',
          }
        : undefined,
    translateExercise: (n) => n,
    translateMuscle: (m) => m,
    detailHref: (id) => `/sessions/detail?id=${id}`,
    wakeLock,
    installKeyboard: () => cleanupKb,
  };

  return {
    deps,
    sessions,
    updates,
    restStarts,
    wakeLock,
    cleanupKb,
    advanceMs: (ms: number) => {
      nowMs += ms;
    },
  };
}

describe('createQuickSession (Mode Focus V2)', () => {
  let ctx: ReturnType<typeof makeDeps>;

  beforeEach(() => {
    ctx = makeDeps();
  });

  it('creates an in-progress session from ?source=<id> with unchecked sets', () => {
    const app = createQuickSession(ctx.deps);
    app.init();

    expect(app.state).toBe('working');
    expect(app.session?.id).toBe('live-1');
    expect(app.session?.status).toBe('in-progress');
    expect(app.session?.sourceSessionId).toBe('tpl-1');
    expect(app.totalExercises).toBe(2);
    expect(app.currentExerciseIndex).toBe(0);
    expect(app.currentExercise?.sets[0].completed).toBe(false);
    expect(app.currentExercise?.sets[0].weight).toBe(80);
    expect(app.slideView.cues).toEqual(['Omoplates serrées.', 'Pousse fort.']);
    expect(app.slideView.videoUrl).toBe('https://yt.test/bench');
    expect(ctx.wakeLock.acquire).toHaveBeenCalledOnce();
  });

  it('resumes an existing ?session=<id> at the first pending exercise', () => {
    ctx.sessions.push({
      id: 'inprog-1',
      name: 'Live',
      date: '2026-11-20',
      status: 'in-progress',
      exercises: [
        {
          exerciseId: 'e1',
          name: 'Développé couché barre',
          muscle: 'Pectoraux',
          sets: [
            { exerciseId: 'e1', setNumber: 1, weight: 80, reps: 8, type: 'work', completed: true },
          ],
        },
        {
          exerciseId: 'e2',
          name: 'Curl haltères',
          muscle: 'Biceps',
          sets: [
            {
              exerciseId: 'e2',
              setNumber: 1,
              weight: 14,
              reps: 10,
              type: 'work',
              completed: false,
            },
          ],
        },
      ],
    });
    const app = createQuickSession({
      ...ctx.deps,
      query: () => ({ source: null, session: 'inprog-1' }),
    });
    app.init();

    expect(app.session?.id).toBe('inprog-1');
    expect(app.currentExerciseIndex).toBe(1);
  });

  it('supports free session without query params and persists lazily on addExercise', () => {
    const app = createQuickSession({ ...ctx.deps, query: () => ({ source: null, session: null }) });
    app.init();

    expect(app.totalExercises).toBe(0);
    expect(app.session?.id).toBe('');

    app.addExercise(CATALOG[1]);
    expect(app.totalExercises).toBe(1);
    expect(app.session?.id).toBe('live-1');
    expect(app.currentExercise?.name).toBe('Squat barre');
    expect(app.pickerOpen).toBe(false);
  });

  it('adjusts weight/reps, adds sets, and triggers rest on set completion', () => {
    const app = createQuickSession(ctx.deps);
    app.init();

    app.adjustSet(0, 'weight', 1);
    app.adjustSet(0, 'reps', -1);
    expect(app.currentExercise?.sets[0].weight).toBe(82.5);
    expect(app.currentExercise?.sets[0].reps).toBe(7);

    app.addSet();
    expect(app.currentExercise?.sets).toHaveLength(3);
    expect(app.currentExercise?.sets[2].completed).toBe(false);

    app.removeSet(2);
    expect(app.currentExercise?.sets).toHaveLength(2);
    app.removeSet(0);
    expect(app.currentExercise?.sets).toHaveLength(1);
    app.removeSet(0);
    expect(app.currentExercise?.sets).toHaveLength(1);

    app.toggleSet(0);
    expect(app.currentExercise?.sets[0].completed).toBe(true);
    expect(ctx.restStarts).toEqual([150]);

    // Unchecking does not trigger rest
    app.toggleSet(0);
    expect(app.currentExercise?.sets[0].completed).toBe(false);
    expect(ctx.restStarts).toEqual([150]);
  });

  it('navigates across exercises and marks completed with real duration on finish', () => {
    const app = createQuickSession(ctx.deps);
    app.init();

    app.toggleSet(0);
    app.nextOrFinish();
    expect(app.currentExerciseIndex).toBe(1);
    expect(app.isLastExercise).toBe(true);

    ctx.advanceMs(125_000);
    app.nextOrFinish();

    expect(app.state).toBe('completed');
    expect(app.session?.status).toBe('completed');
    expect(app.session?.duration).toBe(125);
    expect(app.canViewDetail).toBe(true);
    expect(app.finishSummary).toContain('2min 05s');
    expect(ctx.wakeLock.release).toHaveBeenCalledOnce();

    app.destroy();
    expect(ctx.cleanupKb).toHaveBeenCalledOnce();
  });

  it('sets canViewDetail=false when storage ignores writes (Demo Mode)', () => {
    const app = createQuickSession({
      ...ctx.deps,
      storage: {
        ...ctx.deps.storage,
        saveSession: (s) => ({ ...s, id: 'ghost-demo-id' }) as Session,
        updateSession: () => {},
      },
    });
    app.init();
    app.nextOrFinish();
    app.nextOrFinish();

    expect(app.state).toBe('completed');
    expect(app.session?.id).toBe('ghost-demo-id');
    expect(app.canViewDetail).toBe(false);
  });
});
