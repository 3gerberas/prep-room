import React, { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { blocksQuestionShortcuts, isShortcutScopeVisible, ShortcutScope } from './shortcutScope';
import type { AnswerKey, Question, Response, RichContent } from '../content/types';
import { library } from '../content/library';
import { quizPromptHtml } from './quizPromptHtml';
import { fitCapturedHtml } from './capturedHtml';
import { aspectOf, centerFigures } from './figureCenter';
import { fitMath } from './mathFit';
import { FigureZoom } from './FigureZoom';
/** On a phone a drawing opens at the third zoom step (200%), where its small labels can be read. */
const PHONE_START_STEP = 2;
import { MatchingInputs } from './MatchingInputs';
import { SynonymPairs } from './SynonymPairs';

export function Rich({ content, useAppSurface = false }: { content: RichContent; useAppSurface?: boolean }) {
  const html = useMemo(
    () => fitCapturedHtml(useAppSurface ? quizPromptHtml(content.html) : content.html).replace(/src="assets\//g, 'src="/library/assets/'),
    [content.html, useAppSurface],
  );
  const root = useRef<HTMLDivElement>(null),
    opener = useRef<HTMLElement | null>(null),
    [zoomed, setZoomed] = useState<{ html: string; aspect: number; startStep: number } | null>(null);
  useEffect(() => (root.current ? centerFigures(root.current) : undefined), [html]);
  useEffect(() => (root.current ? fitMath(root.current) : undefined), [html]);

  function enlarge(frame: HTMLElement) {
    const figure = frame.querySelector<HTMLImageElement | SVGSVGElement>('img, svg');
    if (!figure) return;
    const copy = figure.cloneNode(true) as HTMLElement;
    copy.removeAttribute('style');
    opener.current = frame;
    const phoneDrawing = window.matchMedia('(max-width: 640px)').matches && frame.classList.contains('is-vector');
    setZoomed({ html: copy.outerHTML, aspect: aspectOf(figure), startStep: phoneDrawing ? PHONE_START_STEP : 0 });
  }
  const frameOf = (e: React.SyntheticEvent) => (e.target as HTMLElement).closest<HTMLElement>('.figure-frame');
  const close = () => {
    setZoomed(null);
    opener.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <div
        className="rich"
        ref={root}
        dangerouslySetInnerHTML={{ __html: html }}
        onClick={e => {
          const frame = frameOf(e);
          if (frame) {
            e.preventDefault();
            enlarge(frame);
          }
        }}
        onKeyDown={e => {
          const frame = frameOf(e);
          if (frame && e.target === frame && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            enlarge(frame);
          }
        }}
      />
      {zoomed && <FigureZoom html={zoomed.html} aspect={zoomed.aspect} startStep={zoomed.startStep} onClose={close} />}
    </>
  );
}
function reveal(correct: boolean, picked: boolean) {
  return correct
    ? { className: 'is-key', tag: picked ? 'Correct, your answer' : 'Correct answer' }
    : picked
      ? { className: 'is-wrong', tag: 'Your answer' }
      : { className: '', tag: '' };
}
/** 1 to 9 pick the numbered answer in the order the choices are drawn, across every blank. Ignored while typing or in a dialog. */
export function useNumberKeys(enabled: boolean) {
  const scope = useContext(ShortcutScope);
  useLayoutEffect(() => {
    // before the screen is painted, so a key pressed the moment the question appears is not lost
    if (!enabled || !scope) return;
    const onKey = (e: KeyboardEvent) => {
      if (!isShortcutScopeVisible(scope)) return;
      const target = e.target as HTMLElement,
        key = e.key;
      if (
        !/^[1-9]$/.test(key) ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        blocksQuestionShortcuts(target) ||
        document.querySelector('dialog[open]')
      )
        return;
      e.preventDefault();
      if (e.repeat) return; // a held key is one press: a multiple-select answer toggles, so repeats would undo it
      scope.current?.querySelectorAll<HTMLInputElement>('.desk-question label.choice:has(.letter) input')[Number(key) - 1]?.click();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, scope]);
}
/** Transfer Display: the calculator's number goes into the answer box of a number-entry question (a fraction takes it in its first empty box). */
export function transferInto(q: Question, response: Response | undefined, text: string): Response {
  const values =
    response?.kind === 'numeric' ? response.values : q.type === 'numeric_entry' && q.entryFormat === 'fraction' ? ['', ''] : [''];
  const box = Math.max(
    0,
    values.findIndex(v => !v.trim()),
  );
  return { kind: 'numeric', values: values.map((v, i) => (i === box ? text : v)) };
}
export function Inputs({
  question: q,
  response,
  onChange,
  disabled,
  answer,
}: {
  question: Question;
  response?: Response;
  onChange: (r: Response) => void;
  disabled: boolean;
  answer?: AnswerKey;
}) {
  const groupId = useId();
  if (q.type === 'numeric_entry') {
    const values = response?.kind === 'numeric' ? response.values : q.entryFormat === 'fraction' ? ['', ''] : [''];
    return (
      <fieldset disabled={disabled} className="numeric">
        <legend>Your Answer</legend>
        {values.map((value, i) => (
          <React.Fragment key={i}>
            {i === 1 && <span aria-hidden="true">/</span>}
            <label>
              <span>{values.length === 1 ? 'Number' : i === 0 ? 'Numerator' : 'Denominator'}</span>
              <input
                type="text"
                inputMode="decimal"
                value={value}
                maxLength={80}
                onChange={e => onChange({ kind: 'numeric', values: values.map((v, j) => (j === i ? e.target.value : v)) })}
              />
            </label>
          </React.Fragment>
        ))}
        {q.unit && <span className="unit">{q.unit}</span>}
        <small>{values.length === 2 ? 'Enter whole numbers in both fields.' : 'Enter an integer or decimal.'}</small>
      </fieldset>
    );
  }
  if (q.interaction === 'matching' && q.type !== 'synonym_pairs')
    return <MatchingInputs question={q} response={response} onChange={onChange} disabled={disabled} answer={answer} />;
  if (q.type === 'synonym_pairs')
    return <SynonymPairs question={q} response={response} onChange={onChange} disabled={disabled} answer={answer} />;
  if (q.type === 'multi_blank')
    return (
      <div className="blanks">
        {q.blanks.map((blank, b) => (
          <fieldset disabled={disabled} key={blank.id}>
            <legend>{blank.label}</legend>
            {blank.choices.map((c, i) => {
              const picked = response?.kind === 'blanks' && response.values[blank.id] === c.id,
                r = answer ? reveal(answer.selections?.[blank.id] === c.id, picked) : reveal(false, false);
              return (
                <label className={`choice ${r.className}`} key={c.id}>
                  <input
                    type="radio"
                    name={`${groupId}:${q.id}:${blank.id}`}
                    checked={picked}
                    onChange={() =>
                      onChange({ kind: 'blanks', values: { ...(response?.kind === 'blanks' ? response.values : {}), [blank.id]: c.id } })
                    }
                  />
                  <span className="letter" aria-hidden="true">
                    {q.blanks.slice(0, b).reduce((n, x) => n + x.choices.length, 0) + i + 1}
                  </span>
                  <Rich content={c.content} />
                  {r.tag && <span className="choice-tag">{r.tag}</span>}
                </label>
              );
            })}
          </fieldset>
        ))}
      </div>
    );
  const selected = response?.kind === 'choices' ? response.selected : [];
  const told = q.promptBlocks.some(b => /select all that apply/i.test(b.text)); // the stem already says it: keep the legend for screen readers only
  return (
    <fieldset disabled={disabled}>
      <legend className={told ? 'sr-only' : 'instruction'}>
        {q.type === 'multiple_select'
          ? library.tags[q.id]?.topic === 'sentence-equivalence'
            ? 'Select the two answers that complete the sentence with alike meanings.'
            : 'Select all that apply.'
          : 'Select one answer.'}
      </legend>
      {q.choices.map((c, i) => {
        const r = answer ? reveal(!!answer.choiceIds?.includes(c.id), selected.includes(c.id)) : reveal(false, false);
        return (
          <label className={`choice ${r.className}`} key={c.id}>
            <input
              type={q.type === 'multiple_select' ? 'checkbox' : 'radio'}
              name={`${groupId}:${q.id}`}
              checked={selected.includes(c.id)}
              onChange={() =>
                onChange({
                  kind: 'choices',
                  selected:
                    q.type === 'multiple_select'
                      ? selected.includes(c.id)
                        ? selected.filter(id => id !== c.id)
                        : [...selected, c.id]
                      : [c.id],
                })
              }
            />
            <span className="letter" aria-hidden="true">
              {i + 1}
            </span>
            <Rich content={c.content} />
            {r.tag && <span className="choice-tag">{r.tag}</span>}
          </label>
        );
      })}
    </fieldset>
  );
}
export function Answer({ q, answer }: { q: Question; answer: AnswerKey }) {
  if (q.type === 'numeric_entry')
    return <p>{answer.capturedValues?.join(' / ') || `${answer.rational?.numerator} / ${answer.rational?.denominator}`}</p>;
  if (q.type === 'multi_blank' || q.type === 'synonym_pairs')
    return (
      <>
        {q.blanks.map(b => (
          <div key={b.id}>
            {b.label && <strong>{b.label}: </strong>}
            <Rich content={b.choices.find(c => c.id === answer.selections?.[b.id])!.content} />
          </div>
        ))}
      </>
    );
  return (
    <>
      {q.choices
        .filter(c => answer.choiceIds?.includes(c.id))
        .map(c => (
          <Rich key={c.id} content={c.content} />
        ))}
    </>
  );
}
