import React, { useEffect, useLayoutEffect, useRef } from 'react';
import type { AnswerKey, Explanation as ExplanationRecord, Question, RichContent, Response } from '../content/types';
import { Answer, Inputs, Rich, useNumberKeys } from './Question';
import { Painted, type Tools } from './Painted';
import { useArrowKeys } from './useArrowKeys';
import { isShortcutScopeVisible, ShortcutScope } from './shortcutScope';
import { useContext } from 'react';

/** Up and down arrows scroll a focused passage by a few lines. Chromium does it on its own; WebKit does not, so every browser does it here. */
function scrollWithArrows(e: React.KeyboardEvent<HTMLElement>) {
  if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const step = e.key === 'ArrowDown' ? 40 : e.key === 'ArrowUp' ? -40 : 0;
  if (!step) return;
  e.preventDefault();
  e.currentTarget.scrollBy({ top: step });
}

export function QuestionDesk({
  label,
  passages,
  bodyKey,
  head,
  children,
  strip,
  tools,
}: {
  label: string;
  passages: RichContent[];
  bodyKey: string;
  head: React.ReactNode;
  children: React.ReactNode;
  strip: React.ReactNode;
  tools?: Tools;
}) {
  const scope = useRef<HTMLElement>(null);
  const main = useRef<HTMLDivElement>(null);
  // The keyed question resets its own scroll in split layouts. Reset the outer
  // scroller too, without moving an unchanged shared passage or resetting on saves.
  useLayoutEffect(() => {
    if (main.current) main.current.scrollTop = 0;
  }, [bodyKey]);
  return (
    <ShortcutScope.Provider value={scope}>
      <section
        className="desk"
        aria-label={label}
        ref={scope}
        tabIndex={-1}
        onPointerDown={e => {
          if (!(e.target as HTMLElement).closest('input,button,a,textarea,select,[role="listbox"],[contenteditable="true"]'))
            e.currentTarget.focus({ preventScroll: true });
        }}
      >
        <div className={`desk-main ${passages.length ? 'split' : ''}`} ref={main}>
          {passages.length > 0 && (
            <aside
              className="desk-passage"
              aria-label="Reading passage or chart"
              tabIndex={0}
              onKeyDown={scrollWithArrows}
              onPointerDown={e => {
                e.currentTarget.dataset.pointer = 'true';
              }}
              onBlur={e => {
                delete e.currentTarget.dataset.pointer;
              }}
            >
              <Painted region="passage" tools={tools}>
                {passages.map((c, i) => (
                  <Rich key={i} content={c} />
                ))}
              </Painted>
            </aside>
          )}
          <div className="desk-question" key={bodyKey}>
            {head}
            {children}
          </div>
        </div>
        {strip}
      </section>
    </ShortcutScope.Provider>
  );
}

export function QuestionHead({ number, total, type, right }: { number: number; total: number; type: string; right?: React.ReactNode }) {
  return (
    <header className="desk-head">
      <div>
        <h2 className="desk-count">
          Question {number} of {total}
        </h2>
        <span className="desk-type">{type.replaceAll('_', ' ')}</span>
      </div>
      {right}
    </header>
  );
}

export function MarkButton({ marked, disabled, onClick }: { marked: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button className="mark" aria-pressed={marked} disabled={disabled} onClick={onClick}>
      {marked ? 'Marked for Review' : 'Mark for Review'}
    </button>
  );
}

export function QuestionBody({
  question: q,
  response,
  disabled,
  onChange,
  answer,
  tools,
}: {
  question: Question;
  response?: Response;
  disabled: boolean;
  onChange: (r: Response) => void;
  answer?: AnswerKey;
  tools?: Tools;
}) {
  useNumberKeys(!disabled);
  return (
    <>
      {q.provenance && (
        <p className="hint book-reference">
          {q.provenance.book.includes('Official Guide') ? 'ETS Official Guide' : `ETS ${q.subject === 'verbal' ? 'Verbal' : 'Quant'}`} ·{' '}
          {q.provenance.chapter}
          {q.provenance.section ? ` · Section ${q.provenance.section}` : ''} · Book question {q.provenance.question}
          {q.provenance.printedPage ? ` · Printed page ${q.provenance.printedPage}` : ''}
        </p>
      )}
      <Painted region="question" tools={tools}>
        {q.promptBlocks.map((b, i) => (
          <Rich key={i} content={b} useAppSurface={q.id.startsWith('gmquiz-') && q.subject === 'verbal'} />
        ))}
        {q.quantities && (
          <div className="quantities">
            {q.quantities.map(v => (
              <div key={v.label}>
                <h3>{v.label}</h3>
                <Rich content={v.content} />
              </div>
            ))}
          </div>
        )}
      </Painted>
      <Inputs question={q} response={response} disabled={disabled} onChange={onChange} answer={answer} />
    </>
  );
}

export function Explanation({ question, answer, explanation }: { question: Question; answer: AnswerKey; explanation: ExplanationRecord }) {
  const many = explanation.videos.length > 1;
  return (
    <div className="explanation">
      <h3>Correct Answer</h3>
      <Answer q={question} answer={answer} />
      <h3>Explanation</h3>
      {explanation.sharedBy && <p className="hint">One explanation covers {explanation.sharedBy} questions in this set.</p>}
      {explanation.content.html ? <Rich content={explanation.content} /> : <p>No written explanation is available for this question.</p>}
      {explanation.videos.map((v, i) => (
        <a className="video-link" key={v.url} href={v.url} target="_blank" rel="noreferrer">
          Watch explanation{many ? ` ${i + 1}` : ''} <small>Internet required</small>
        </a>
      ))}
    </div>
  );
}

export interface StripItem {
  id: string;
  number: number;
  label: string;
  className: string;
  marked: boolean;
  disabled?: boolean;
}

export function Strip({
  items,
  current,
  onGo,
  onBack,
  onNext,
  onKeyBack,
  onKeyNext,
  backDisabled,
  nextDisabled,
  note,
}: {
  items: StripItem[];
  current: number;
  onGo: (i: number) => void;
  onBack: () => void;
  onNext: () => void;
  onKeyBack?: () => void;
  onKeyNext?: () => void;
  backDisabled: boolean;
  nextDisabled: boolean;
  note?: string;
}) {
  // `onKeyBack` and `onKeyNext` are what the arrow keys do, when that differs from the buttons
  const list = useRef<HTMLOListElement>(null);
  const scope = useContext(ShortcutScope);
  useArrowKeys({ back: onKeyBack ?? onBack, next: onKeyNext ?? onNext, backDisabled, nextDisabled });
  useEffect(() => {
    if (isShortcutScopeVisible(scope))
      list.current?.querySelector('[aria-current]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [current, scope]);
  return (
    <nav className="desk-strip" aria-label="Question navigator">
      <button disabled={backDisabled} onClick={onBack}>
        ← Back
      </button>
      <ol className="strip-nums" ref={list}>
        {items.map(item => (
          <li key={item.id}>
            <button
              aria-label={item.label}
              aria-current={item.number - 1 === current ? 'step' : undefined}
              disabled={item.disabled}
              className={`${item.className} ${item.number - 1 === current ? 'current' : ''} ${item.marked ? 'marked' : ''}`}
              onClick={() => onGo(item.number - 1)}
            >
              {item.number}
              {item.marked && <sup aria-hidden="true">◆</sup>}
            </button>
          </li>
        ))}
      </ol>
      <button className="primary" disabled={nextDisabled} onClick={onNext}>
        Next →
      </button>
      {note && <p className="strip-note">{note}</p>}
    </nav>
  );
}

/** A review filter that leaves no question to show says why, in the desk's place, inside its margins. */
export function NoMatch({ filter }: { filter: string }) {
  return (
    <section className="empty review-empty" role="status">
      {filter === 'marked' ? 'No question is marked.' : 'Every answer is right, so no question needs review.'}
    </section>
  );
}
