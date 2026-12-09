import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSessions: vi.fn(),
  getSessionsThisWeek: vi.fn(),
  getExercises: vi.fn(),
  getSettings: vi.fn(),
}));
vi.mock('../../../lib/storage/sessions', () => ({
  getSessions: mocks.getSessions,
  getSessionsThisWeek: mocks.getSessionsThisWeek,
}));
vi.mock('../../../lib/storage/exercises', () => ({ getExercises: mocks.getExercises }));
vi.mock('../../../lib/storage/settings', () => ({ getSettings: mocks.getSettings }));

import { createDashboardApp } from '../dashboardApp';
import type { Session } from '../../../lib/storage/types';
import frDashboard from '../../../i18n/fr/dashboard';

function makeSession(
  id: string,
  name: string,
  date: string,
  status: Session['status'] = 'completed',
  weight = 80,
  reps = 8
): Session {
  return {
    id,
    name,
    date,
    status,
    exercises: [
      {
        exerciseId: 'e1',
        name: 'Squat barre',
        muscle: 'Quadriceps',
        sets: [
          {
            exerciseId: 'e1',
            setNumber: 1,
            type: 'work',
            weight,
            reps,
            completed: status === 'completed',
          },
          {
            exerciseId: 'e1',
            setNumber: 2,
            type: 'work',
            weight,
            reps,
            completed: status === 'completed',
          },
        ],
      },
    ],
  };
}

function create(locale: 'fr' | 'en' = 'fr', todayIso = '2026-11-17T12:00:00Z') {
  const errors: unknown[] = [];
  const app = createDashboardApp({
    labels: frDashboard,
    localizedPath: (p) => (locale === 'en' ? `/en${p}` : p),
    locale: () => locale,
    today: () => new Date(todayIso),
    onError: (error) => errors.push(error),
    translateExercise: (name) => (locale === 'en' ? `EN:${name}` : name),
    translateMuscle: (name) => `TR:${name}`,
  });
  return { app, errors };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getExercises.mockReturnValue([]);
  mocks.getSessions.mockReturnValue([]);
  mocks.getSessionsThisWeek.mockReturnValue([]);
  mocks.getSettings.mockReturnValue({ weeklyGoal: 3, unit: 'kg' });
});

describe('createDashboardApp (TodayView)', () => {
  it('defaults to free session when storage has no sessions', () => {
    const { app } = create();
    app.init();

    expect(app.isLoading).toBe(false);
    expect(app.loadError).toBe(false);
    expect(app.selectedId).toBe('free');
    expect(app.heroTitle).toBe(frDashboard.freeSessionTitle);
    expect(app.heroMeta).toContain('Mardi');
    expect(app.ctaHref).toBe('/sessions/quick');
    expect(app.selectedExercises).toEqual([]);
    expect(app.alternatives).toHaveLength(1);
    expect(app.alternatives[0].isFree).toBe(true);
    expect(app.lastSessionLabel).toBe(frDashboard.noLastSession);
    expect(app.weeklyDots).toEqual([false, false, false]);
  });

  it('selects planned/in-progress session first and builds ?source= CTA href', () => {
    mocks.getSessions.mockReturnValue([
      makeSession('s1', 'Jambes', '2026-11-15T10:00:00Z', 'completed', 100, 5),
      makeSession('s2', 'Haut du corps', '2026-11-17T10:00:00Z', 'planned', 22, 10),
    ]);
    const { app } = create();
    app.init();

    expect(app.selectedId).toBe('s2');
    expect(app.heroTitle).toBe('Haut du corps');
    expect(app.heroMeta).toContain('15 min · 1 exercice · Mardi');
    expect(app.ctaHref).toBe('/sessions/quick?source=s2');
    expect(app.exercisesToggleLabel).toBe(frDashboard.seeOneExercise);
    expect(app.selectedExercises).toEqual([
      { key: 'e1-0', name: 'Squat barre', summary: '2 × 10 · 22 kg' },
    ]);
  });

  it('deduplicates session models by name and allows switching to another model or free session', () => {
    mocks.getSessions.mockReturnValue([
      makeSession('s1', 'Push', '2026-11-10T10:00:00Z', 'completed', 60, 8),
      makeSession('s2', 'Push', '2026-11-16T10:00:00Z', 'completed', 70, 8),
      makeSession('s3', 'Jambes', '2026-11-15T10:00:00Z', 'completed', 90, 6),
    ]);
    const { app } = create();
    app.init();

    // s2 ("Push" newest) + s3 ("Jambes") + free
    expect(app.alternatives.map((a) => a.id)).toEqual(['s2', 's3', 'free']);
    expect(app.selectedId).toBe('s2');

    app.selectSession('s3');
    expect(app.heroTitle).toBe('Jambes');
    expect(app.ctaHref).toBe('/sessions/quick?source=s3');
    expect(app.selectedExercises[0].summary).toBe('2 × 6 · 90 kg');

    app.selectSession('free');
    expect(app.heroTitle).toBe(frDashboard.freeSessionTitle);
    expect(app.ctaHref).toBe('/sessions/quick');
    expect(app.selectedExercises).toEqual([]);
  });

  it('falls back to historical weight when planned session has 0 kg and formats lbs', () => {
    mocks.getSettings.mockReturnValue({ weeklyGoal: 4, unit: 'lbs' });
    mocks.getSessions.mockReturnValue([
      makeSession('s1', 'Push', '2026-11-14T10:00:00Z', 'completed', 100, 5),
      makeSession('s2', 'Push', '2026-11-17T10:00:00Z', 'planned', 0, 8),
    ]);
    const { app } = create('en');
    app.init();

    expect(app.ctaHref).toBe('/en/sessions/quick?source=s2');
    expect(app.selectedExercises[0].name).toBe('EN:Squat barre');
    expect(app.selectedExercises[0].summary).toContain('lbs');
    expect(app.weeklyDots).toEqual([false, false, false, false]);
  });

  it('computes weekly dots, coach tip and relative last completed session label', () => {
    mocks.getSettings.mockReturnValue({ weeklyGoal: 4, unit: 'kg' });
    mocks.getSessionsThisWeek.mockReturnValue([
      makeSession('s1', 'Push', '2026-11-15T10:00:00Z', 'completed'),
      makeSession('s2', 'Jambes', '2026-11-15T12:00:00Z', 'completed'),
    ]);
    mocks.getSessions.mockReturnValue([
      makeSession('s2', 'Jambes', '2026-11-15T12:00:00Z', 'completed'),
    ]);
    const { app } = create('fr', '2026-11-17T12:00:00Z');
    app.init();

    expect(app.weekSummaryText).toBe('2 / 4 séances');
    expect(app.weeklyDots).toEqual([true, true, false, false]);
    expect(app.lastSessionLabel).toBe('Jambes · il y a 2 jours');
    expect(app.coachTip.title.length).toBeGreaterThan(0);
    expect(app.coachTip.body.length).toBeGreaterThan(0);
  });

  it('reports load errors and recovers on retry', () => {
    mocks.getSessions.mockImplementation(() => {
      throw new Error('boom');
    });
    const { app, errors } = create();
    app.init();

    expect(app.loadError).toBe(true);
    expect(errors).toHaveLength(1);

    mocks.getSessions.mockReturnValue([]);
    app.retry();
    expect(app.loadError).toBe(false);
    expect(app.selectedId).toBe('free');
  });
});
