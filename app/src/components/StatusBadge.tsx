import React from 'react';

/** The colour of a score: red under 50%, yellow from 50% to under 90%, green from 90% (the user, 2026-11-22). */
export const scoreTone = (correct: number, total: number): 'low' | 'mid' | 'high' => {
  const percent = total > 0 ? (correct / total) * 100 : 0;
  return percent < 50 ? 'low' : percent < 90 ? 'mid' : 'high';
};

/**
 * Where a session stands, as a round pill with a visible edge: its score ("12 / 20 correct") in red, yellow or green by how well it went, "Completed" or
 * "Finished" (nothing scored) in green, and "In Progress" in the app's blue.
 */
export function StatusBadge({
  score,
  done,
  doneLabel = 'Completed',
}: {
  score?: { correct: number; total: number } | null;
  done: boolean;
  doneLabel?: string;
}) {
  const tone = score ? scoreTone(score.correct, score.total) : done ? 'high' : 'going';
  return (
    <span className={`badge pill ${tone}`}>{score ? `${score.correct} / ${score.total} correct` : done ? doneLabel : 'In Progress'}</span>
  );
}
