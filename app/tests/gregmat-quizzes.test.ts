import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { library } from '../src/content/library';
import { createAttempt, transition } from '../src/engine/attempts';
import { grade } from '../src/engine/grading';
import { parseBackup } from '../src/engine/backup';
import { versionOfSection } from '../src/engine/versions';
import type { Response } from '../src/content/types';
import { realLibrary } from './realLibrary';
const sections = Object.values(library.sections).filter(s => s.sourceId === 'gregmat-quizzes');
it.skipIf(!realLibrary)('imports every quiz with stable positions, valid keys, and four distinct collections', () => {
  expect(sections).toHaveLength(126);
  expect(sections.reduce((n, s) => n + s.positions.length, 0)).toBe(1956);
  expect(new Set(sections.map(s => s.group)).size).toBe(4);
  for (const s of sections)
    for (const p of s.positions) {
      const q = library.questions[p.questionId],
        key = library.answers[q.id];
      const r: Response =
        q.type === 'numeric_entry'
          ? { kind: 'numeric', values: key.capturedValues! }
          : q.type === 'multi_blank' || q.type === 'synonym_pairs'
            ? { kind: 'blanks', values: key.selections! }
            : { kind: 'choices', selected: key.choiceIds! };
      expect(grade(q, key, r).correct, q.id).toBe(true);
      expect(grade(q, key).status).toBe('unanswered');
      expect(library.tags[q.id].tier).toBeNull();
      expect(q.promptBlocks.length).toBeGreaterThan(0);
      expect(q.promptBlocks.map(b => b.html).join('')).not.toMatch(/<input|<button|aria-checked|katex-html/);
      if (q.interaction === 'matching') expect(new Set(Object.values(key.selections!)).size).toBe(q.blanks.length);
      if (q.type === 'synonym_pairs')
        for (const [word, partner] of Object.entries(key.selections!)) if (partner !== 'none') expect(key.selections![partner]).toBe(word);
    }
});
it.skipIf(!realLibrary)('does not change any of the original three source data files', () => {
  const before = JSON.parse(readFileSync('tests/fixtures/quiz-preserved-source-hashes.json', 'utf8')).before;
  for (const [file, hash] of Object.entries(before))
    expect(
      createHash('sha256')
        .update(readFileSync(`../${file}`))
        .digest('hex'),
    ).toBe(hash);
});
it.skipIf(!realLibrary)('requires complete synonym groupings and preserves them through save, submit and backup', () => {
  const s = sections.find(s => s.group === 'Sentence Equivalence')!,
    p = s.positions[0],
    q = library.questions[p.questionId],
    key = library.answers[q.id];
  const values = { ...key.selections! };
  delete values[q.blanks[0].id];
  expect(grade(q, key, { kind: 'blanks', values }).status).toBe('incomplete');
  expect(grade(q, key, { kind: 'blanks', values: Object.fromEntries(q.blanks.map(b => [b.id, 'none'])) }).correct).toBe(false);
  let a = createAttempt(s.id, versionOfSection(library, s.id)!);
  a = transition(a, { type: 'answer', positionId: p.id, response: { kind: 'blanks', values: key.selections! } });
  a = transition(a, { type: 'submit' });
  const b = parseBackup(
    JSON.stringify({
      format: 'gre-studio-backup',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      datasetVersion: library.version,
      attempts: [a],
      exams: [],
      drills: [],
    }),
    library,
  );
  expect(b.attempts[0].responses[p.id]).toEqual(a.responses[p.id]);
  expect(transition(a, { type: 'answer', positionId: p.id, response: { kind: 'blanks', values: {} } })).toBe(a);
});
