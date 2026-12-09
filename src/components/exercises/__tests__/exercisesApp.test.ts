import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Dictionary } from '../../../i18n/types';

const mocks = vi.hoisted(() => ({
  getExercises: vi.fn(),
  saveExercise: vi.fn(),
  updateExercise: vi.fn(),
  deleteExercise: vi.fn(),
  getSessions: vi.fn(),
  openDialog: vi.fn(),
  closeDialog: vi.fn(),
}));

vi.mock('../../../lib/storage/exercises', () => ({
  getExercises: mocks.getExercises,
  saveExercise: mocks.saveExercise,
  updateExercise: mocks.updateExercise,
  deleteExercise: mocks.deleteExercise,
}));
vi.mock('../../../lib/storage/sessions', () => ({
  getSessions: mocks.getSessions,
}));

import { buildExercisesLabels, createExercisesApp } from '../exercisesApp';
import type { Exercise, Session } from '../../../lib/storage/types';
import { CUSTOM_MUSCLE } from '../../../lib/exercises-stats';

const LABELS = {
  exercices: {
    editTitle: "Modifier l'exercice",
    addTitle: 'Ajouter un exercice',
    formRequired: 'Champs requis',
    formError: 'Erreur',
    recordPrefix: 'Record :',
    noRecord: 'Aucun record',
    categories: { autre: 'Autre' },
  },
  common: { save: 'Enregistrer', add: 'Ajouter' },
} as unknown as Dictionary;

function exercise(overrides: Partial<Exercise> = {}): Exercise {
  return {
    id: 'e1',
    name: 'Développé couché barre',
    muscle: 'Pectoraux',
    category: 'Barre',
    createdAt: '2026-01-01',
    ...overrides,
  } as Exercise;
}

function session(overrides: Partial<Session> = {}): Session {
  return {
    id: 's1',
    name: 'Séance A',
    date: '2026-11-17',
    status: 'completed',
    exercises: [],
    ...overrides,
  } as Session;
}

function create(locale: 'fr' | 'en' = 'fr') {
  const app = createExercisesApp({
    labels: buildExercisesLabels(LABELS),
    locale,
    localizedPath: (p) => (locale === 'en' ? `/en${p}` : p),
    trExercise: (name) =>
      locale === 'en' && name === 'Développé couché barre' ? 'Barbell Bench Press' : name,
    trMuscle: (muscle) => (locale === 'en' && muscle === 'Pectoraux' ? 'Chest' : muscle),
    ui: {
      openDialog: mocks.openDialog,
      closeDialog: mocks.closeDialog,
    },
  });
  return { app };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getExercises.mockReturnValue([
    exercise(),
    exercise({ id: 'e2', name: 'Mon Exo Perso', muscle: 'Dos', category: 'Haltère' }),
  ]);
  mocks.getSessions.mockReturnValue([
    session({
      exercises: [
        {
          exerciseId: 'e1',
          name: 'Développé couché barre',
          muscle: 'Pectoraux',
          sets: [
            { exerciseId: 'e1', setNumber: 1, type: 'work', weight: 80, reps: 8, completed: true },
            { exerciseId: 'e1', setNumber: 2, type: 'work', weight: 100, reps: 5, completed: true },
            {
              exerciseId: 'e1',
              setNumber: 3,
              type: 'work',
              weight: 140,
              reps: 1,
              completed: false,
            },
          ],
        },
      ],
    }),
  ]);
});

describe('createExercisesApp (V2)', () => {
  it('loads exercises and computes best completed records on init', () => {
    const { app } = create();
    app.init();
    expect(app.exercises).toHaveLength(2);
    expect(app.summaryLine(app.exercises[0])).toBe('Pectoraux · Record : 100 kg × 5');
    expect(app.summaryLine(app.exercises[1])).toBe('Dos · Aucun record');
  });

  it('derives existing muscle groups and filters by search, translated name and muscle', () => {
    const { app } = create('en');
    app.init();
    expect(app.muscleGroups).toEqual(['Dos', 'Pectoraux']);

    app.search = 'bench';
    expect(app.filtered.map((e) => e.id)).toEqual(['e1']);

    app.search = '';
    app.muscleFilter = 'Dos';
    expect(app.filtered.map((e) => e.id)).toEqual(['e2']);
  });

  it('identifies custom exercises vs default catalog exercises', () => {
    const { app } = create();
    app.init();
    expect(app.isCustom(app.exercises[0])).toBe(false);
    expect(app.isCustom(app.exercises[1])).toBe(true);
  });

  it('returns localized coaching tips, YouTube URLs and history URLs', () => {
    const { app } = create('en');
    app.init();
    const bench = app.exercises[0];
    const custom = app.exercises[1];

    expect(app.getTip(bench.name)).toContain('shoulder blades');
    expect(app.getVideoUrl(bench.name)).toContain('youtube.com/results');
    expect(app.getTip(custom.name)).toBe('');
    expect(app.getVideoUrl(custom.name)).toBe('');
    expect(app.historyUrl(bench)).toBe('/en/exercises/history?id=e1');
    expect(app.trendsUrl(bench)).toBe('/en/exercises/trends?id=e1');
  });

  it('validates and saves a new exercise, and supports editing custom muscles', () => {
    const { app } = create();
    app.init();
    app.openAdd();
    expect(mocks.openDialog).toHaveBeenCalledWith('exo-form-dialog');

    app.save();
    expect(app.formError).toBe('Champs requis');
    expect(mocks.saveExercise).not.toHaveBeenCalled();

    app.form = { name: 'Dip lesté', muscle: 'Pectoraux', customMuscle: '', category: 'Barre' };
    app.save();
    expect(mocks.saveExercise).toHaveBeenCalledWith({
      name: 'Dip lesté',
      muscle: 'Pectoraux',
      category: 'Barre',
    });
    expect(mocks.closeDialog).toHaveBeenCalledWith('exo-form-dialog');

    app.edit(exercise({ id: 'e2', name: 'Mon Exo', muscle: 'Trapèze' }));
    expect(app.form.muscle).toBe(CUSTOM_MUSCLE);
    expect(app.form.customMuscle).toBe('Trapèze');
  });

  it('updates on edit and deletes on confirmation', () => {
    const { app } = create();
    app.init();
    const custom = app.exercises[1];

    app.edit(custom);
    app.form.name = 'Mon Exo V2';
    app.save();
    expect(mocks.updateExercise).toHaveBeenCalledWith('e2', {
      name: 'Mon Exo V2',
      muscle: 'Dos',
      category: 'Haltère',
    });

    app.askDelete(custom);
    expect(app.deletingName).toBe('Mon Exo Perso');
    expect(mocks.openDialog).toHaveBeenCalledWith('exo-delete-dialog');

    app.confirmDelete();
    expect(mocks.deleteExercise).toHaveBeenCalledWith('e2');
    expect(mocks.closeDialog).toHaveBeenCalledWith('exo-delete-dialog');
  });
});
