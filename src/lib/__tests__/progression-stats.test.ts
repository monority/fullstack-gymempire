/**
 * Tests for src/lib/progression-stats.ts
 *
 * Pure aggregation module — no window/localStorage.
 */

import { describe, expect, it } from 'vitest';
import {
  buildRecentSessions,
  computeDayStreak,
  computeExerciseProgression,
  computeLast7Days,
  computeMax1RM,
  computeMonthCompletedCount,
  computeWeekCompletedCount,
  historyBarHeight,
  type RecentSessionLabels,
} from '../progression-stats';
import type { Session } from '../storage/types';

let seq = 0;

/** Minimal session helper. */
function session(
  date: string,
  exercises: Array<{
    id: string;
    name: string;
    muscle: string;
    sets: Array<[number, number, boolean?]>;
  }>,
  overrides: Partial<Session> = {}
): Session {
  seq += 1;
  return {
    id: `s-${seq}`,
    name: 'S',
    date,
    status: 'completed',
    exercises: exercises.map((e) => ({
      exerciseId: e.id,
      name: e.name,
      muscle: e.muscle,
      sets: e.sets.map(([weight, reps, completed = true], idx) => ({
        exerciseId: e.id,
        setNumber: idx + 1,
        weight,
        reps,
        type: 'work' as const,
        completed,
      })),
    })),
    ...overrides,
  };
}

const recentLabelsFr: RecentSessionLabels = {
  today: 'Aujourd’hui',
  yesterday: 'Hier',
  daysAgo: 'Il y a {count} jours',
  minUnit: 'min',
  setSingular: 'série',
  setsPlural: 'séries',
  completedTag: 'Séance complète',
  fallbackSessionTitle: 'Séance',
};

describe('computeWeekCompletedCount', () => {
  it('counts only completed sessions in the current Sunday-anchored week', () => {
    // 2026-12-08 is a Tuesday; Sunday of that week is 2026-12-06
    const today = new Date(2026, 11, 8);
    const sessions = [
      session('2026-12-05', []), // previous Saturday -> excluded
      session('2026-12-06', []), // Sunday -> included
      session('2026-12-08', []), // Tuesday -> included
      session('2026-12-08', [], { status: 'planned' }), // planned -> excluded
    ];
    expect(computeWeekCompletedCount(sessions, today)).toBe(2);
  });
});

describe('computeDayStreak', () => {
  it('returns 0 when no completed sessions exist', () => {
    expect(computeDayStreak([], new Date(2026, 11, 8))).toBe(0);
  });

  it('counts consecutive days ending today or yesterday', () => {
    const today = new Date(2026, 11, 8);
    expect(
      computeDayStreak(
        [session('2026-12-06', []), session('2026-12-07', []), session('2026-12-08', [])],
        today
      )
    ).toBe(3);

    // Ends yesterday
    expect(computeDayStreak([session('2026-12-06', []), session('2026-12-07', [])], today)).toBe(2);

    // Gap before yesterday -> 0
    expect(computeDayStreak([session('2026-12-05', [])], today)).toBe(0);
  });
});

describe('computeMonthCompletedCount', () => {
  it('counts completed sessions in the current calendar month', () => {
    const today = new Date(2026, 11, 8);
    const sessions = [
      session('2026-11-30', []),
      session('2026-12-01', []),
      session('2026-12-08', []),
      session('2026-12-08', [], { status: 'in-progress' }),
    ];
    expect(computeMonthCompletedCount(sessions, today)).toBe(2);
  });
});

describe('computeLast7Days', () => {
  it('builds 7 rolling days ending today with localized initials and done flags', () => {
    // 2026-12-08 (Tuesday) => 2026-12-02 (Wed) .. 2026-12-08 (Tue)
    const today = new Date(2026, 11, 8);
    const sessions = [
      session('2026-12-02', []),
      session('2026-12-08', []),
      session('2026-12-07', [], { status: 'planned' }),
    ];

    const frDays = computeLast7Days(sessions, today, 'fr', {
      dayDoneLabel: 'séance effectuée',
      dayRestLabel: 'repos',
    });
    expect(frDays).toHaveLength(7);
    expect(frDays[0].key).toBe('2026-12-02');
    expect(frDays[0].done).toBe(true);
    expect(frDays[5].done).toBe(false);
    expect(frDays[6].key).toBe('2026-12-08');
    expect(frDays[6].done).toBe(true);
    expect(frDays[6].isToday).toBe(true);
    expect(frDays[6].initial).toBe('M'); // Mardi

    const enDays = computeLast7Days(sessions, today, 'en', {
      dayDoneLabel: 'session completed',
      dayRestLabel: 'rest',
    });
    expect(enDays[6].initial).toBe('T'); // Tuesday
    expect(enDays[6].ariaLabel).toContain('session completed');
  });
});

describe('buildRecentSessions', () => {
  it('returns empty array when no completed sessions exist', () => {
    expect(
      buildRecentSessions(
        [session('2026-12-08', [], { status: 'planned' })],
        new Date(2026, 11, 8),
        'fr',
        'kg',
        recentLabelsFr,
        { translateExercise: (n) => n, translateMuscle: (m) => m }
      )
    ).toEqual([]);
  });

  it('formats relative dates, completed sets, PR delta and bodyweight highlights', () => {
    const today = new Date(2026, 11, 8);
    const sessions = [
      session('2026-11-25', [{ id: 'e1', name: 'Squat', muscle: 'Jambes', sets: [[100, 5]] }], {
        id: 's-old',
        name: 'Jambes 1',
        duration: 2400,
      }),
      session('2026-12-06', [{ id: 'e2', name: 'Planche', muscle: 'Abdos', sets: [[0, 60]] }], {
        id: 's-bw',
        name: 'Gainage',
        duration: 1800,
      }),
      session(
        '2026-12-07',
        [
          {
            id: 'e3',
            name: 'Tirage',
            muscle: 'Dos',
            sets: [
              [45, 12, true],
              [45, 12, false],
            ],
          },
        ],
        { id: 's-yest', name: 'Dos', duration: 2700 }
      ),
      session('2026-12-08', [{ id: 'e1', name: 'Squat', muscle: 'Jambes', sets: [[105, 5]] }], {
        id: 's-today',
        name: 'Jambes 2',
        duration: 2520,
      }),
    ];

    const list = buildRecentSessions(
      sessions,
      today,
      'fr',
      'kg',
      recentLabelsFr,
      { translateExercise: (n) => n, translateMuscle: (m) => m },
      5
    );

    expect(list).toHaveLength(4);
    expect(list[0]).toEqual({
      id: 's-today',
      title: 'Jambes 2',
      meta: 'Aujourd’hui · 42 min · 1 série',
      highlight: 'Squat +5 kg',
    });
    expect(list[1]).toEqual({
      id: 's-yest',
      title: 'Dos',
      meta: 'Hier · 45 min · 1 série',
      highlight: 'Tirage 45 kg × 12',
    });
    expect(list[2]).toEqual({
      id: 's-bw',
      title: 'Gainage',
      meta: 'Il y a 2 jours · 30 min · 1 série',
      highlight: 'Séance complète',
    });
    expect(list[3].highlight).toBe('Squat 100 kg × 5');
  });
});

describe('computeExerciseProgression', () => {
  it('returns empty for no sessions', () => {
    expect(computeExerciseProgression([])).toEqual([]);
  });

  it('returns empty when all sets incomplete', () => {
    const result = computeExerciseProgression([
      session('2026-08-01', [
        { id: 'ex-1', name: 'Bench', muscle: 'Pecs', sets: [[100, 5, false]] },
      ]),
    ]);
    expect(result).toEqual([]);
  });

  it('computes single exercise progression', () => {
    const result = computeExerciseProgression([
      session('2026-08-01', [{ id: 'ex-1', name: 'Bench', muscle: 'Pecs', sets: [[100, 5]] }]),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].exerciseId).toBe('ex-1');
    expect(result[0].sessionCount).toBe(1);
    expect(result[0].history).toHaveLength(1);
    expect(result[0].bestWeight).toBe(100);
    expect(result[0].bestReps).toBe(5);
  });

  it('tracks best 1RM across sessions', () => {
    const result = computeExerciseProgression([
      session('2026-08-01', [{ id: 'ex-1', name: 'Bench', muscle: 'Pecs', sets: [[80, 10]] }]),
      session('2026-08-03', [{ id: 'ex-1', name: 'Bench', muscle: 'Pecs', sets: [[100, 5]] }]),
    ]);
    expect(result[0].estimated1RM).toBeGreaterThan(0);
    expect(result[0].bestWeight).toBe(100);
    expect(result[0].bestReps).toBe(5);
    expect(result[0].date).toBe('2026-08-03');
    expect(result[0].sessionCount).toBe(2);
  });

  it('sorts by estimated1RM descending', () => {
    const result = computeExerciseProgression([
      session('2026-08-01', [{ id: 'ex-1', name: 'Curl', muscle: 'Biceps', sets: [[20, 10]] }]),
      session('2026-08-01', [{ id: 'ex-2', name: 'Bench', muscle: 'Pecs', sets: [[100, 5]] }]),
    ]);
    expect(result[0].exerciseId).toBe('ex-2');
    expect(result[1].exerciseId).toBe('ex-1');
  });
});

describe('computeMax1RM & historyBarHeight', () => {
  it('returns 0 for empty stats', () => {
    expect(computeMax1RM([])).toBe(0);
    expect(historyBarHeight([], 50)).toBe(0);
  });

  it('returns highest estimated1RM and clamps bar height', () => {
    const stats = computeExerciseProgression([
      session('2026-08-01', [
        { id: 'ex-1', name: 'A', muscle: 'Pecs', sets: [[50, 10]] },
        { id: 'ex-2', name: 'B', muscle: 'Dos', sets: [[100, 5]] },
      ]),
    ]);
    expect(computeMax1RM(stats)).toBe(stats[0].estimated1RM);
    const history = [
      { exerciseId: 'a', date: 'd', estimated1RM: 100, bestWeight: 100, bestReps: 5 },
    ];
    expect(historyBarHeight(history, 100)).toBe(100);
    expect(historyBarHeight(history, 1)).toBe(8);
  });
});
