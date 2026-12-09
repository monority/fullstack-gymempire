/**
 * session-list-stats — Pure functions for the session list page.
 *
 * Extracted from pages/sessions/index.astro for testability and reuse.
 * No DOM, no localStorage, no Alpine dependency.
 */

import type { Session, SessionStatus } from './storage/types';

export type SessionStatusFilter = 'all' | SessionStatus;

// Re-export computeSessionStats from quick-session-stats for convenience
export { computeSessionStats } from './quick-session-stats';

/**
 * Find the most frequent muscle group across a session's exercises.
 * Returns empty string if no muscle data.
 */
export function primaryMuscle(session: Session): string {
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

/**
 * Filter sessions by search query (matches session name, case-insensitive)
 * and optional status filter.
 */
export function filterSessions(
  sessions: Session[],
  query: string,
  status: SessionStatusFilter = 'all'
): Session[] {
  const q = query.trim().toLowerCase();
  return sessions.filter((s) => {
    if (status !== 'all' && s.status !== status) return false;
    if (q && !s.name.toLowerCase().includes(q)) return false;
    return true;
  });
}

/**
 * Sort sessions by date descending (newest first).
 * Returns a new array — does not mutate the input.
 */
export function sortByDateDesc(sessions: Session[]): Session[] {
  return [...sessions].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

/**
 * Generate count label for filtered results.
 */
export function countLabel(
  filteredCount: number,
  totalCount: number,
  labels: {
    noSession: string;
    noMatch: string;
    seanceSingular: string;
    pluralS: string;
  }
): string {
  if (filteredCount === 0) {
    return totalCount === 0 ? labels.noSession : labels.noMatch;
  }
  return `${filteredCount} ${labels.seanceSingular}${filteredCount > 1 ? labels.pluralS : ''}`;
}
