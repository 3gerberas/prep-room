import React from 'react';
import { library } from '../../content/library';
import type { Attempt, Section } from '../../content/types';
import { hasResponse, sectionResults } from '../../engine/grading';
import { isCurrent } from '../../engine/versions';

const SUBJECTS = [
  ['quant', 'Quantitative'],
  ['verbal', 'Verbal'],
] as const;
const COLUMNS = [
  ['First Section', 1, 'shared'],
  ['Second · Easy', 2, 'easy'],
  ['Second · Medium', 2, 'medium'],
  ['Second · Hard', 2, 'hard'],
] as const;

export const sectionAttempts = (id: string, attempts: Attempt[]) => attempts.filter(a => a.sectionId === id && isCurrent(library, a, id));

/** Where a section stands, shaped like an IELTS grid cell: Not Started (dashed), In Progress with the answers given (blue), or the last score (green edge). */
function status(s: Section, attempts: Attempt[]) {
  const rows = sectionAttempts(s.id, attempts),
    open = rows.find(a => a.status === 'in_progress'),
    done = rows.find(a => a.status === 'submitted');
  if (open) {
    const given = s.positions.filter(p => hasResponse(open.responses[p.id])).length;
    return {
      kind: 'going',
      state: 'In Progress',
      detail: `${given} of ${s.positions.length} answered`,
      text: `In Progress · ${given} of ${s.positions.length} answered`,
    };
  }
  if (done) {
    const r = sectionResults(s, done, library),
      score = `${r.correct} / ${r.total}`;
    return { kind: 'done', state: `Last: ${score}`, detail: '', text: `Last score ${score}` };
  }
  return { kind: 'new', state: 'Not Started', detail: '', text: `${s.positions.length} questions` };
}

/** An essay prompt of the test as a tile of the board's third row: Writing beside Quantitative and Verbal. */
export interface WritingTile {
  key: string;
  label: string;
  text: string;
  selected: boolean;
  onSelect: () => void;
}

/** The tiles of one subject: GregMat's first section and three second sections, or a book test's own sections in order. */
function tilesOf(subject: string, sections: Section[], fixed: boolean): [Section, string][] {
  if (fixed)
    return sections
      .filter(s => s.subject === subject)
      .sort((a, b) => a.stage - b.stage)
      .map(s => [s, `Section ${s.stage}`]);
  return COLUMNS.flatMap(([label, stage, difficulty]) => {
    const s = sections.find(x => x.subject === subject && x.stage === stage && x.difficulty === difficulty);
    return s ? [[s, label] as [Section, string]] : [];
  });
}

export function RouteBoard({
  testId,
  selectedKey,
  attempts,
  onSelect,
  writing,
}: {
  testId: string;
  selectedKey: string;
  attempts: Attempt[];
  onSelect: (key: string) => void;
  writing?: WritingTile[];
}) {
  const test = library.tests[testId],
    sections = test.sectionIds.map(id => library.sections[id]);
  return (
    <div className="route-board" role="group" aria-label="Section routes">
      {SUBJECTS.map(([subject, name]) => (
        <div className="route-row" key={subject}>
          <h3>{name}</h3>
          <div className="route-tiles">
            {tilesOf(subject, sections, test.format === 'fixed').map(([s, label]) => {
              const st = status(s, attempts);
              return (
                <button
                  key={s.id}
                  className={`cell route-tile ${st.kind}`}
                  aria-pressed={s.key === selectedKey}
                  aria-label={`${name}, ${label}, ${st.text}`}
                  onClick={() => onSelect(s.key)}
                >
                  <strong className="score">{label}</strong>
                  <span className="state">{st.state}</span>
                  {st.detail && <span className="detail">{st.detail}</span>}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {writing && writing.length > 0 && (
        <div className="route-row">
          <h3>Writing</h3>
          <div className="route-tiles">
            {writing.map(w => (
              <button
                key={w.key}
                className="cell route-tile always"
                aria-pressed={w.selected}
                aria-label={`Writing, ${w.label}`}
                onClick={w.onSelect}
              >
                <strong className="score">{w.label}</strong>
                <span className="state">{w.text}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
