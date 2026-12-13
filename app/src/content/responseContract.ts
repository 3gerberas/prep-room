import { createHash } from 'node:crypto';

/**
 * Build-time proof that a presentation conversion preserves saved responses and grading.
 * `sectionIds` limits the proof to the sections an older version already had, so a source that only gained new sections stays compatible.
 */
export function responseContract(data: Record<string, any>, sourceId: string, sectionIds?: string[]): string {
  const sections = Object.values<any>(data.sections)
    .filter(s => s.sourceId === sourceId && (!sectionIds || sectionIds.includes(s.id)))
    .sort((a, b) => a.id.localeCompare(b.id));
  const ids = [...new Set<string>(sections.flatMap(s => s.positions.map((p: any) => p.questionId)))].sort();
  const contract = {
    sections: sections.map(s => ({
      id: s.id,
      testId: s.testId ?? null,
      positions: s.positions.map((p: any) => ({ id: p.id, number: p.number, questionId: p.questionId, explanationId: p.explanationId })),
    })),
    questions: ids.map(id => {
      const q = data.questions[id];
      return {
        id,
        fingerprint: q.fingerprint,
        subject: q.subject,
        type: q.type,
        entryFormat: q.entryFormat ?? null,
        ...(q.interaction ? { interaction: q.interaction } : {}),
        choices: q.choices.map((c: any) => c.id),
        blanks: q.blanks.map((b: any) => ({ id: b.id, choices: b.choices.map((c: any) => c.id) })),
        passageIds: q.passageIds,
        answer: data.answers[id],
      };
    }),
  };
  return createHash('sha256').update(JSON.stringify(contract)).digest('hex');
}
