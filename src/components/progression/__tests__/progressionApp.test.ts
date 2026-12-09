// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import fr from '../../../i18n/fr';
import en from '../../../i18n/en';
import { STORAGE_KEYS } from '../../../lib/storage/defaults';
import { buildProgressionDeps, createProgressionApp } from '../progressionApp';

describe('createProgressionApp', () => {
  beforeEach(() => window.localStorage.clear());

  it('démarre proprement avec un stockage vide', () => {
    const app = createProgressionApp(
      buildProgressionDeps(fr, {
        locale: () => 'fr',
        today: () => new Date(2026, 11, 8),
        localizedPath: (path) => path,
        translateExercise: (name) => name,
        translateMuscle: (name) => name,
      })
    );

    app.init();

    expect(app.weekDone).toBe(0);
    expect(app.weeklyGoal).toBe(3);
    expect(app.weekGoalText).toBe('0 / 3');
    expect(app.streakDays).toBe(0);
    expect(app.streakText).toBe('0 j');
    expect(app.monthSessions).toBe(0);
    expect(app.last7Days).toHaveLength(7);
    expect(app.last7Days.every((d) => !d.done)).toBe(true);
    expect(app.recentSessions).toEqual([]);
  });

  it('calcule les KPI, les 7 jours et les séances récentes depuis le storage', () => {
    window.localStorage.setItem(
      STORAGE_KEYS.settings,
      JSON.stringify({ weeklyGoal: 4, unit: 'kg' })
    );
    window.localStorage.setItem(
      STORAGE_KEYS.sessions,
      JSON.stringify([
        {
          id: 's1',
          name: 'Haut du corps',
          date: '2026-12-07',
          duration: 2700,
          status: 'completed',
          exercises: [
            {
              exerciseId: 'e1',
              name: 'Développé couché',
              muscle: 'Pectoraux',
              sets: [
                {
                  exerciseId: 'e1',
                  setNumber: 1,
                  weight: 80,
                  reps: 8,
                  type: 'work',
                  completed: true,
                },
              ],
            },
          ],
        },
        {
          id: 's2',
          name: 'Jambes',
          date: '2026-12-08',
          duration: 2400,
          status: 'completed',
          exercises: [
            {
              exerciseId: 'e1',
              name: 'Développé couché',
              muscle: 'Pectoraux',
              sets: [
                {
                  exerciseId: 'e1',
                  setNumber: 1,
                  weight: 85,
                  reps: 8,
                  type: 'work',
                  completed: true,
                },
              ],
            },
          ],
        },
      ])
    );

    const app = createProgressionApp(
      buildProgressionDeps(en, {
        locale: () => 'en',
        today: () => new Date(2026, 11, 8),
        localizedPath: (path) => `/en${path}`,
        translateExercise: (name) => name,
        translateMuscle: (name) => name,
      })
    );

    app.init();

    expect(app.weekGoalText).toBe('2 / 4');
    expect(app.streakText).toBe('2 d');
    expect(app.monthSessions).toBe(2);
    expect(app.last7Days[5].done).toBe(true);
    expect(app.last7Days[6].done).toBe(true);
    expect(app.recentSessions).toHaveLength(2);
    expect(app.recentSessions[0].title).toBe('Jambes');
    expect(app.recentSessions[0].highlight).toBe('Développé couché +5 kg');
    expect(app.sessionHref('s2')).toBe('/en/sessions/detail?id=s2');
  });
});
