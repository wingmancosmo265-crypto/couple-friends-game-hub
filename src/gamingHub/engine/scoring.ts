import type { HubPlayer } from '../types';

/**
 * Deterministic scoring helpers for Gaming Hub games.
 * Scores are derived purely from verified submissions/votes rather than arbitrary client score inputs.
 */

export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Computes deterministic word-overlap similarity (0..100) between two free-text answers.
 */
export function computeAnswerSimilarity(a: string, b: string): number {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 100;
  if (na.includes(nb) || nb.includes(na)) return 85;

  const stopWords = new Set(['the', 'a', 'an', 'to', 'of', 'in', 'on', 'and', 'or', 'my', 'our', 'is', 'it', 'i', 'we', 'you']);
  const tokensA = na.split(' ').filter((w) => w.length > 1 && !stopWords.has(w));
  const tokensB = nb.split(' ').filter((w) => w.length > 1 && !stopWords.has(w));
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let overlap = 0;
  for (const word of setA) {
    if (setB.has(word)) overlap += 1;
  }
  const union = new Set([...setA, ...setB]).size;
  if (union === 0) return 0;
  return Math.round((overlap / union) * 100);
}

/**
 * Deterministic check whether a guess matches a target phrase (exact, substring, or >= 60% word overlap).
 */
export function isGuessMatch(guess: string, target: string): boolean {
  const ng = normalizeText(guess);
  const nt = normalizeText(target);
  if (!ng || !nt) return false;
  if (ng === nt) return true;
  if (ng.length >= 3 && (nt.includes(ng) || ng.includes(nt))) return true;
  return computeAnswerSimilarity(ng, nt) >= 60;
}

/**
 * Deterministically adds clamped points to players from a verified delta map.
 */
export function applyVerifiedPointDeltas(
  players: HubPlayer[],
  deltas: Record<string, number>
): HubPlayer[] {
  return players.map((p) => {
    const rawDelta = Math.round(Number(deltas[p.id]) || 0);
    const clampedDelta = Math.max(0, Math.min(500, rawDelta));
    return {
      ...p,
      score: Math.min(100000, Math.max(0, p.score + clampedDelta)),
    };
  });
}

export function rankPlayers(players: HubPlayer[]): HubPlayer[] {
  return [...players].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.joinedAt - b.joinedAt;
  });
}

/**
 * Compute majority choice(s) from a map of voterId -> choiceId.
 */
export function computeMajorityChoices(votes: Record<string, string>): {
  counts: Record<string, number>;
  topChoices: string[];
  maxVotes: number;
} {
  const counts: Record<string, number> = {};
  for (const choice of Object.values(votes)) {
    counts[choice] = (counts[choice] || 0) + 1;
  }
  let maxVotes = 0;
  for (const c of Object.values(counts)) {
    if (c > maxVotes) maxVotes = c;
  }
  const topChoices = Object.entries(counts)
    .filter(([, c]) => c === maxVotes && maxVotes > 0)
    .map(([k]) => k);
  return { counts, topChoices, maxVotes };
}
