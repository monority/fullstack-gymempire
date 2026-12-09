import { describe, it, expect, vi } from 'vitest';
import type { Exercise, Session, SessionSet } from '../storage/types';
import {
  buildActiveSlideView,
  buildExerciseSubtitle,
  buildFinishSummary,
  buildSessionFromSource,
  buildYoutubeSearchUrl,
  computeSessionStats,
  createCatalogExerciseEntry,
  duplicateLastPendingSet,
  filterCatalogExercises,
  findLatestWeight,
  formatDuration,
  formatWeightValue,
  resolveInitialSession,
  splitTipCues,
  stepSetReps,
  stepSetWeight,
  todayISO,
} from '../quick-session-stats';

function makeSet(overrides: Partial<SessionSet> = {}): SessionSet {
  return {
    exerciseId: 'e1',
    setNumber: 1,
    weight: 80,
    reps: 8,
    type: 'work',
    completed: false,
    ...overrides,
  };
}

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 's1',
    name: 'Push',
    date: '2026-01-10',
    status: 'completed',
    exercises: [
      {
        exerciseId: 'e1',
        name: 'Développé couché barre',
        muscle: 'Pectoraux',
        sets: [makeSet({ completed: true }), makeSet({ setNumber: 2, completed: false })],
      },
    ],
    ...overrides,
  };
}

const DURATION_LABELS = { minShort: 'm', hShort: 'h', sShort: 's' };
const SUBTITLE_LABELS = {
  setsShort: 'séries',
  setSingular: 'série',
  repsUnit: 'reps',
  lastWeightPrefix: 'Dernier :',
};

describe('formatWeightValue & formatDuration & todayISO', () => {
  it('formats weight values cleanly', () => {
    expect(formatWeightValue(0)).toBe('0');
    expect(formatWeightValue(-5)).toBe('0');
    expect(formatWeightValue(80)).toBe('80');
    expect(formatWeightValue(80.5)).toBe('80.5');
  });

  it('formats durations', () => {
    expect(formatDuration(undefined, DURATION_LABELS)).toBe('0m');
    expect(formatDuration(45, DURATION_LABELS)).toBe('45s');
    expect(formatDuration(125, DURATION_LABELS)).toBe('2m 05s');
    expect(formatDuration(3661, DURATION_LABELS)).toBe('1h 01m');
  });

  it('returns YYYY-MM-DD from injected date', () => {
    expect(todayISO(new Date(2026, 2, 15))).toBe('2026-03-15');
  });
});

describe('computeSessionStats', () => {
  it('computes sets, exercises and completed volume', () => {
    const stats = computeSessionStats(makeSession());
    expect(stats.totalSets).toBe(2);
    expect(stats.recordedSets).toBe(1);
    expect(stats.totalExercises).toBe(1);
    expect(stats.completedExercises).toBe(0);
    expect(stats.totalVolume).toBe(640);
  });
});

describe('findLatestWeight & buildSessionFromSource', () => {
  it('finds most recent completed weight excluding current session', () => {
    const older = makeSession({
      id: 'old',
      date: '2026-01-01',
      exercises: [
        {
          exerciseId: 'e1',
          name: 'Bench',
          muscle: 'Pectoraux',
          sets: [makeSet({ weight: 70, completed: true })],
        },
      ],
    });
    const newer = makeSession({
      id: 'new',
      date: '2026-01-20',
      exercises: [
        {
          exerciseId: 'e1',
          name: 'Bench',
          muscle: 'Pectoraux',
          sets: [makeSet({ weight: 85, completed: true })],
        },
      ],
    });
    expect(findLatestWeight([older, newer], 'e1', 'Bench')).toBe(85);
    expect(findLatestWeight([older, newer], 'e1', 'Bench', 'new')).toBe(70);
  });

  it('clones source exercises with unchecked sets and fills 0 weights from history', () => {
    const history = makeSession({
      id: 'hist',
      date: '2026-01-20',
      exercises: [
        {
          exerciseId: 'e1',
          name: 'Bench',
          muscle: 'Pectoraux',
          sets: [makeSet({ weight: 60, completed: true })],
        },
      ],
    });
    const tpl = makeSession({
      id: 'tpl',
      status: 'planned',
      exercises: [
        {
          exerciseId: 'e1',
          name: 'Bench',
          muscle: 'Pectoraux',
          sets: [makeSet({ weight: 0, completed: true })],
        },
      ],
    });
    const created = buildSessionFromSource(tpl, [history, tpl], new Date(2026, 4, 1));
    expect(created.status).toBe('in-progress');
    expect(created.sourceSessionId).toBe('tpl');
    expect(created.date).toBe('2026-05-01');
    expect(created.exercises[0].sets[0].completed).toBe(false);
    expect(created.exercises[0].sets[0].weight).toBe(60);
  });
});

describe('resolveInitialSession', () => {
  it('resumes existing ?session= and jumps to first pending exercise', () => {
    const s = makeSession({
      id: 's-1',
      status: 'planned',
      exercises: [
        { exerciseId: 'e1', name: 'A', muscle: 'Dos', sets: [makeSet({ completed: true })] },
        { exerciseId: 'e2', name: 'B', muscle: 'Bras', sets: [makeSet({ completed: false })] },
      ],
    });
    const updateSession = vi.fn();
    const res = resolveInitialSession({
      sessionId: 's-1',
      freeName: 'Libre',
      now: new Date(2026, 0, 1),
      getSessions: () => [s],
      saveSession: vi.fn(),
      updateSession,
    });
    expect(res.session.id).toBe('s-1');
    expect(res.session.status).toBe('in-progress');
    expect(res.exerciseIndex).toBe(1);
    expect(updateSession).toHaveBeenCalledWith('s-1', { status: 'in-progress' });
  });

  it('creates new in-progress session from ?source= model', () => {
    const model = makeSession({ id: 'tpl-1', status: 'completed' });
    const saveSession = vi.fn((payload) => ({ ...payload, id: 'live-1' }));
    const res = resolveInitialSession({
      sourceId: 'tpl-1',
      freeName: 'Libre',
      now: new Date(2026, 0, 2),
      getSessions: () => [model],
      saveSession,
      updateSession: vi.fn(),
    });
    expect(saveSession).toHaveBeenCalledOnce();
    expect(res.session.id).toBe('live-1');
    expect(res.session.status).toBe('in-progress');
  });

  it('returns an unsaved free draft when no query param is given', () => {
    const res = resolveInitialSession({
      freeName: 'Séance libre',
      now: new Date(2026, 0, 2),
      getSessions: () => [],
      saveSession: vi.fn(),
      updateSession: vi.fn(),
    });
    expect(res.session.id).toBe('');
    expect(res.session.name).toBe('Séance libre');
    expect(res.session.exercises).toEqual([]);
  });
});

describe('set helpers, subtitles, tips & catalog filtering', () => {
  it('steps weight in kg (2.5) and lbs (5) and clamps at 0', () => {
    expect(stepSetWeight(20, 1, 'kg')).toBe(22.5);
    expect(stepSetWeight(1, -1, 'kg')).toBe(0);
    const fiveLbsInKg = stepSetWeight(0, 1, 'lbs');
    expect(formatWeightValue(fiveLbsInKg, 'lbs')).toBe('5');
  });

  it('steps reps by 1 and clamps at 0', () => {
    expect(stepSetReps(10, 1)).toBe(11);
    expect(stepSetReps(0, -1)).toBe(0);
  });

  it('duplicates last pending set as uncompleted', () => {
    const ex = {
      exerciseId: 'e1',
      name: 'Bench',
      muscle: 'Pectoraux',
      sets: [
        makeSet({ setNumber: 1, weight: 80, reps: 10, completed: true }),
        makeSet({ setNumber: 2, weight: 82.5, reps: 8, completed: false }),
      ],
    };
    const next = duplicateLastPendingSet(ex);
    expect(next.setNumber).toBe(3);
    expect(next.weight).toBe(82.5);
    expect(next.reps).toBe(8);
    expect(next.completed).toBe(false);
  });

  it('creates 3-set entry from catalog with last weight', () => {
    const catalogEx: Exercise = {
      id: 'e1',
      name: 'Bench',
      muscle: 'Pectoraux',
      category: 'Barre',
      createdAt: '',
    };
    const entry = createCatalogExerciseEntry(catalogEx, [
      makeSession({
        exercises: [
          {
            exerciseId: 'e1',
            name: 'Bench',
            muscle: 'Pectoraux',
            sets: [makeSet({ weight: 90, completed: true })],
          },
        ],
      }),
    ]);
    expect(entry.sets).toHaveLength(3);
    expect(entry.sets[0].weight).toBe(90);
    expect(entry.sets[0].completed).toBe(false);
  });

  it('builds exercise subtitle and finish summary', () => {
    const ex = makeSession().exercises[0];
    const sub = buildExerciseSubtitle(
      ex,
      [makeSession()],
      'other',
      'kg',
      (m) => m,
      SUBTITLE_LABELS
    );
    expect(sub).toContain('Pectoraux');
    expect(sub).toContain('2 séries');
    expect(sub).toContain('8 reps');
    expect(sub).toContain('Dernier : 80 kg');

    const summary = buildFinishSummary(
      {
        totalSets: 6,
        recordedSets: 5,
        totalExercises: 2,
        completedExercises: 1,
        totalVolume: 1000,
      },
      125,
      {
        finishSummary: '{exercises} {exercisesUnit} · {sets} {setsUnit} · {duration}',
        exercisesUnit: 'exercices',
        exerciseSingular: 'exercice',
        setsShort: 'séries',
        setSingular: 'série',
        ...DURATION_LABELS,
      }
    );
    expect(summary).toBe('1/2 exercices · 5/6 séries · 2m 05s');
  });

  it('splits tip cues, builds youtube fallback, and filters catalog', () => {
    expect(splitTipCues('Dos neutre. Pousse fort ! Respire.')).toEqual([
      'Dos neutre.',
      'Pousse fort !',
      'Respire.',
    ]);
    expect(buildYoutubeSearchUrl('Squat barre')).toContain('youtube.com/results');
    const view = buildActiveSlideView(makeSession().exercises[0], makeSession(), [], {
      unit: () => 'kg',
      translateMuscle: (m) => m,
      labels: SUBTITLE_LABELS,
      getTip: () => undefined,
    });
    expect(view.cues).toEqual([]);
    expect(view.videoUrl).toContain('youtube.com');

    const emptyView = buildActiveSlideView(null, null, [], {
      unit: () => 'kg',
      translateMuscle: (m) => m,
      labels: SUBTITLE_LABELS,
      getTip: () => undefined,
    });
    expect(emptyView).toEqual({ subtitle: '', cues: [], videoUrl: '' });

    const cat: Exercise[] = [
      { id: '1', name: 'Développé couché', muscle: 'Pectoraux', category: 'Barre', createdAt: '' },
      { id: '2', name: 'Squat barre', muscle: 'Quadriceps', category: 'Barre', createdAt: '' },
    ];
    expect(
      filterCatalogExercises(
        cat,
        'pec',
        (n) => n,
        (m) => m
      )
    ).toHaveLength(1);
    expect(
      filterCatalogExercises(
        cat,
        'squat',
        (n) => n,
        (m) => m
      )
    ).toHaveLength(1);
  });
});
