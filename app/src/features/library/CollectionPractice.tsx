import React from 'react';
import { library } from '../../content/library';
import { quizFamily, quizName } from '../../content/quizTitle';
import { choiceSections, sourceLabel } from '../../content/sources';
import type { Attempt, Section } from '../../content/types';
import { Toggle } from '../../components/Toggle';
import { groupsOfSubject, shownSections } from './shownSections';
import type { Subject } from '../../engine/sets';
import { isCurrent } from '../../engine/versions';
import { useRemembered } from '../../storage/remembered';

export type Order = 'book' | 'shuffled';
interface Props {
  choice: string;
  subject: Subject;
  onSubject: (s: Subject) => void;
  attempts: Attempt[];
  blocked: boolean;
  start: (id: string) => void;
  open: (id: string) => void;
  order: Order;
  onOrder: (order: Order) => void;
  startShuffled: (id: string) => void;
  /** Run one section on the clock (after the GRE page's confirmation). */ startTimed: (testId: string, sectionId: string) => void;
  /** Open the book's test on the Tests board, as a full test. */ seeFullTests: (testId: string) => void;
}

/** The group to show: the remembered one if it fits the subject, otherwise the first group of that subject. */
const pickGroup = (sections: Section[], group: string, subject: Subject) =>
  (sections.some(s => s.group === group && s.subject === subject) ? group : sections.find(s => s.subject === subject)?.group) ?? group;

/** What this device has saved for one set: the attempt in progress and the finished one, if any. */
function progressOf(s: Section, attempts: Attempt[]) {
  const saved = attempts
    .filter(a => a.sectionId === s.id && isCurrent(library, a, s.id))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return { active: saved.find(a => a.status === 'in_progress'), done: saved.find(a => a.status === 'submitted') };
}

/** Consecutive quizzes of one kind under one heading; a collection with a single kind gets no heading. */
function byFamily(shown: Section[]): { heading: string; items: Section[] }[] {
  const families = shown.map(s => quizFamily(s.label)),
    kinds = new Set(families);
  const parts: { heading: string; items: Section[] }[] = [];
  shown.forEach((s, i) => {
    const heading = kinds.size > 1 ? families[i] : '';
    if (parts.length && parts[parts.length - 1].heading === heading) parts[parts.length - 1].items.push(s);
    else parts.push({ heading, items: [s] });
  });
  return parts;
}

const ABOUT_BOOK = (hasQuant: boolean) =>
  `Difficulty is the book's own label where it has one, otherwise an estimate made for this app. ${hasQuant ? 'Questions use selectable text and formatted math; original diagrams and charts stay as images.' : 'Questions use selectable text, so you can highlight them.'} Explanations open after you submit.`;
const ABOUT_QUIZ =
  'Difficulty is unrated. Each exercise counts as one question; synonym exercises require all pairs and unpaired words to be correct.';

/** The sets of one choice: the sets of a book, or the quizzes of a collection. Both stay in their original order. */
export function CollectionPractice({
  choice,
  subject,
  attempts,
  blocked,
  start,
  open,
  order,
  onOrder,
  startShuffled,
  startTimed,
  seeFullTests,
}: Props) {
  const [group, setGroup] = useRemembered<string>('library-quiz-group', '');
  const sections = choiceSections(library, choice).filter(s => s.kind === 'practice_set');
  const isBook = !sections.some(s => s.group),
    shuffled = isBook && order === 'shuffled';
  const groups = groupsOfSubject(sections, subject);
  const selected = pickGroup(sections, group, subject),
    shown = shownSections(sections, isBook, subject, selected);
  const nameOf = (s: Section) => (isBook ? s.label : quizName(s.label));
  /** The fixed full test a set belongs to, if any: such a set can also be run on the clock, and the test itself is on the Tests board (Practice: Full Test). */
  const fixedTestOf = (s: Section) => Object.values(library.tests).find(t => t.format === 'fixed' && t.sectionIds.includes(s.id));
  const hasFullTest = isBook && sections.some(fixedTestOf);
  const next = isBook ? undefined : shown.find(s => !progressOf(s, attempts).done);

  function row(s: Section) {
    const { active, done } = progressOf(s, attempts),
      test = fixedTestOf(s);
    const actions = [
      done && { label: `Review ${s.label}`, text: 'Review', run: () => open(done.id) },
      active && { label: `Resume ${s.label}`, text: 'Resume', run: () => open(active.id) },
      {
        label: `${active ? 'New Attempt: ' : 'Start '}${s.label}${shuffled ? ', shuffled' : ''}`,
        text: `${active ? 'New Attempt' : 'Start'}${shuffled ? ', shuffled' : ''}`,
        run: () => (shuffled ? startShuffled(s.id) : start(s.id)),
      },
      test && { label: `Timed: ${s.label}`, text: 'Timed', run: () => startTimed(test.id, s.id) },
    ].filter(Boolean) as { label: string; text: string; run: () => void }[];
    return (
      <li className={`chapter ${active ? 'open' : done ? 'done' : ''}`} key={s.id}>
        <div>
          <strong>{nameOf(s)}</strong>
          <p>
            {s.positions.length} {isBook ? 'questions' : 'exercises'}
            {active ? ' · in progress' : done ? ' · finished' : ''}
          </p>
        </div>
        <div className="chapter-actions">
          {actions.map((a, i) => (
            <button
              key={a.label}
              className={i === 0 && (active || done) ? 'primary' : ''}
              disabled={blocked}
              aria-label={a.label}
              onClick={a.run}
            >
              {a.text}
            </button>
          ))}
        </div>
      </li>
    );
  }

  const nextUp =
    next &&
    (() => {
      const { active } = progressOf(next, attempts),
        verb = active ? 'Resume' : 'Start',
        done = shown.filter(s => progressOf(s, attempts).done).length;
      return (
        <div className="next-up">
          <div>
            <span className="field-label">Next Up</span>
            <strong>{nameOf(next)}</strong>
            {done > 0 && (
              <p>
                {done} of {shown.length} finished
              </p>
            )}
          </div>
          <button
            className="primary"
            disabled={blocked}
            aria-label={`Next Up: ${verb} ${next.label}`}
            onClick={() => (active ? open(active.id) : start(next.id))}
          >
            {verb}
          </button>
        </div>
      );
    })();

  return (
    <section className="book" aria-label={isBook ? 'Book sets' : sourceLabel(library, choice)}>
      <div className="book-head">
        <h2>{isBook ? 'Practice Sets' : 'Practice Quizzes'}</h2>
        <p>{isBook ? 'Practice sets from the book, not full GRE tests.' : 'Untimed quizzes in their original question order.'}</p>
        {hasFullTest && (
          <div className="full-test-link">
            <p>The book&rsquo;s full practice test, with its essays and timed sections, is on the Tests board.</p>
            <button type="button" onClick={() => seeFullTests(sections.map(fixedTestOf).find(Boolean)!.id)}>
              Open Full Test
            </button>
          </div>
        )}
        <details className="about">
          <summary>{isBook ? 'About these sets' : 'About these quizzes'}</summary>
          <p>{isBook ? ABOUT_BOOK(sections.some(s => s.subject === 'quant')) : ABOUT_QUIZ}</p>
        </details>
        {isBook && (
          <Toggle
            label="Question Order"
            value={order}
            onChange={onOrder}
            options={[
              ['book', 'Book Order'],
              ['shuffled', 'Shuffled'],
            ]}
          />
        )}
      </div>
      {groups.length > 1 && (
        <Toggle label="Quiz Collection" value={selected} options={groups.map(g => [g, g] as const)} onChange={setGroup} />
      )}
      {nextUp}
      {isBook ? (
        <ul className="chapters">{shown.map(row)}</ul>
      ) : (
        byFamily(shown).map(part => (
          <div key={part.heading || 'all'}>
            {part.heading && <h3 className="family">{part.heading}</h3>}
            <ul className="chapters">{part.items.map(row)}</ul>
          </div>
        ))
      )}
    </section>
  );
}
