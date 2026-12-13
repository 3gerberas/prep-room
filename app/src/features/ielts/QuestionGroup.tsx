import React, { useEffect, useRef, useState } from 'react';
import type { IeltsGroup, Option } from '../../content/ielts';
import { TFNG, YNNG } from '../../engine/ielts';
import { MAX_ANSWER } from '../../engine/ieltsSessions';
import { MatchPick } from '../../components/MatchPick';
import { Rich } from '../../components/Question';

const escape = (text: string) => text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** What a group needs from the Reading screen. */
export interface GroupContext {
  responses: Record<string, string>;
  /** The book's answers, used to mark a choice right after submitting. */
  key: Record<string, string[]>;
  submitted: boolean;
  /** Save one or more answers (question number to answer) and make the first the current question. */
  set: (answers: Record<number, string>) => void;
  focus: (n: number) => void;
  verdict: (n: number) => string;
  keyFor: (n: number) => React.ReactNode;
}

const NONE = new Set<string>();
const pickBlank = (n: number, ids: string[]) => ({
  id: `q${n}`,
  label: `Question ${n}`,
  choices: ids.map(v => ({ id: v, content: { html: v, text: v } })),
});
const WORDS: Record<string, [string, string][]> = {
  tfng: [
    ['T', 'True: the statement agrees with the information'],
    ['F', 'False: the statement contradicts the information'],
    ['NG', 'Not Given: there is no information on this'],
  ],
  ynng: [
    ['Y', 'Yes: the statement agrees with the claims of the writer'],
    ['N', 'No: the statement contradicts the claims of the writer'],
    ['NG', 'Not Given: it is impossible to say what the writer thinks about this'],
  ],
};

/** A letter picked from a drop-down, as for True / False / Not Given. */
function Pick({ n, ids, ctx }: { n: number; ids: readonly string[]; ctx: GroupContext }) {
  return (
    <MatchPick blank={pickBlank(n, [...ids])} value={ctx.responses[n] ?? ''} used={NONE} onPick={v => ctx.set({ [n]: v })} placeholder="" />
  );
}

/** One gap: typed words, or (with a word list) a letter. */
function Gap({ n, options, ctx }: { n: number; options?: Option[]; ctx: GroupContext }) {
  return (
    <span className={`gap ${ctx.verdict(n)}`} data-q={n} onFocus={() => ctx.focus(n)}>
      <span className="qno">{n}</span>
      {options ? (
        <Pick n={n} ids={options.map(o => o.letter)} ctx={ctx} />
      ) : (
        <input
          aria-label={`Question ${n}`}
          maxLength={MAX_ANSWER}
          autoComplete="off"
          spellCheck={false}
          value={ctx.responses[n] ?? ''}
          onChange={e => ctx.set({ [n]: e.target.value })}
        />
      )}
      {ctx.keyFor(n)}
    </span>
  );
}

/** A line of the book with `{N}` where question N has its gap. */
const withGaps = (line: string, options: Option[] | undefined, ctx: GroupContext) =>
  line.split(/\{(\d+)\}/).map((part, j) => (j % 2 === 0 ? part : <Gap key={j} n={+part} options={options} ctx={ctx} />));

function WordList({ title, options }: { title?: string; options: Option[] }) {
  return (
    <div className="word-list">
      {title && <h4>{title}</h4>}
      <ul>
        {options.map(o => (
          <li key={o.letter}>
            <b>{o.letter}</b>
            <span>{o.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Notes({ g, ctx }: { g: Extract<IeltsGroup, { kind: 'notes' }>; ctx: GroupContext }) {
  return (
    <>
      <p className="instruction">
        {g.instruction} {g.limit}
      </p>
      {g.options && <WordList title="List of Words" options={g.options} />}
      <div className="notes">
        {g.title && <h3>{g.title}</h3>}
        {g.sections.map((s, i) => (
          <React.Fragment key={i}>
            {s.heading && <h4>{s.heading}</h4>}
            {s.intro?.map((line, k) => (
              <p key={`i${k}`} className="notes-intro">
                {withGaps(line, g.options, ctx)}
              </p>
            ))}
            {g.style === 'prose' ? (
              s.lines.map((line, k) => <p key={k}>{withGaps(typeof line === 'string' ? line : line.text, g.options, ctx)}</p>)
            ) : (
              <ul className={g.style === 'steps' ? 'flow-steps' : undefined}>
                {s.lines.map((line, k) =>
                  typeof line === 'string' ? (
                    <li key={k}>{withGaps(line, g.options, ctx)}</li>
                  ) : (
                    <li key={k}>
                      {withGaps(line.text, g.options, ctx)}
                      <ul className="sub">
                        {line.sub.map((sub, m) => (
                          <li key={m}>{withGaps(sub, g.options, ctx)}</li>
                        ))}
                      </ul>
                    </li>
                  ),
                )}
              </ul>
            )}
          </React.Fragment>
        ))}
      </div>
    </>
  );
}

function Table({ g, ctx }: { g: Extract<IeltsGroup, { kind: 'table' }>; ctx: GroupContext }) {
  return (
    <>
      <p className="instruction">
        {g.instruction} {g.limit}
      </p>
      <TableEdges>
        <table className="ielts-table">
          {g.title && <caption>{g.title}</caption>}
          <thead>
            <tr>
              {g.columns.map((c, i) => (
                <th key={i} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {g.rows.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) => (
                  <td key={c}>
                    {g.bulleted?.includes(c) ? (
                      <ul>
                        {cell.map((line, k) => (
                          <li key={k}>{withGaps(line, undefined, ctx)}</li>
                        ))}
                      </ul>
                    ) : (
                      cell.map((line, k) => <p key={k}>{withGaps(line, undefined, ctx)}</p>)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </TableEdges>
    </>
  );
}

/** A statement or item: its number, its text, then a small box for its one- or two-letter answer in a fixed column at the right. */
function Row({ n, text, ids, ctx }: { n: number; text: string; ids: readonly string[]; ctx: GroupContext }) {
  return (
    <li className={`stmt ${ctx.verdict(n)}`} data-q={n} onFocus={() => ctx.focus(n)}>
      <span className="qno">{n}</span>
      <div className="stmt-text">
        <p>{text}</p>
        {ctx.keyFor(n)}
      </div>
      <Pick n={n} ids={ids} ctx={ctx} />
    </li>
  );
}

function Statements({ g, ctx }: { g: Extract<IeltsGroup, { kind: 'tfng' | 'ynng' }>; ctx: GroupContext }) {
  return (
    <>
      <p className="instruction">{g.instruction}</p>
      <div className="key">
        {WORDS[g.kind].map(([id, text]) => (
          <React.Fragment key={id}>
            <b>{id}</b>
            <span>{text}</span>
          </React.Fragment>
        ))}
      </div>
      <ol className="stmts">
        {Object.entries(g.statements).map(([n, text]) => (
          <Row key={n} n={+n} text={text} ids={g.kind === 'tfng' ? TFNG : YNNG} ctx={ctx} />
        ))}
      </ol>
    </>
  );
}

/** A letter for each item: from the passage's lettered sections, or from a list shown after the items, as in the book. */
function Letters({ g, ctx }: { g: Extract<IeltsGroup, { kind: 'pick' }>; ctx: GroupContext }) {
  return (
    <>
      <p className="instruction">{g.instruction}</p>
      {g.note && (
        <p className="instruction">
          <b>{g.note}</b>
        </p>
      )}
      {g.options && g.optionsFirst && <WordList title={g.optionsTitle} options={g.options} />}{' '}
      {/* Listening prints the list first, as the book does */}
      {g.figure && <Rich content={{ html: `<img src="${escape(g.figure.src)}" alt="${escape(g.figure.alt)}">`, text: '' }} />}{' '}
      {/* a map: the picture the letters are on, above the items */}
      {g.itemsTitle && <h4 className="items-title">{g.itemsTitle}</h4>}
      <ol className="stmts">
        {Object.entries(g.items).map(([n, text]) => (
          <Row key={n} n={+n} text={text} ids={g.letters} ctx={ctx} />
        ))}
      </ol>
      {g.options && !g.optionsFirst && <WordList title={g.optionsTitle} options={g.options} />}
    </>
  );
}

/** One option row, the same as a GRE answer choice; after submitting the right one is green and a wrong pick is red. */
function ChoiceRow({
  option,
  type,
  name,
  picked,
  right,
  ctx,
  onPick,
}: {
  option: Option;
  type: 'radio' | 'checkbox';
  name: string;
  picked: boolean;
  right: boolean;
  ctx: GroupContext;
  onPick: () => void;
}) {
  const mark = ctx.submitted ? (right ? 'is-key' : picked ? 'is-wrong' : '') : '';
  return (
    <label className={`choice ${mark}`}>
      <input type={type} name={name} checked={picked} onChange={onPick} />
      <span className="letter" aria-hidden="true">
        {option.letter}
      </span>
      <span className="rich">
        <p>{option.text}</p>
      </span>
    </label>
  );
}

function Choice({ g, ctx }: { g: Extract<IeltsGroup, { kind: 'choice' }>; ctx: GroupContext }) {
  return (
    <>
      <p className="instruction">{g.instruction}</p>
      {g.title && <h4 className="items-title">{g.title}</h4>}
      {Object.entries(g.items).map(([n, item]) => (
        <fieldset key={n} className="mcq" data-q={n} onFocus={() => ctx.focus(+n)}>
          <legend>
            <span className="qno">{n}</span>
            {item.stem}
          </legend>
          {item.options.map(o => (
            <ChoiceRow
              key={o.letter}
              option={o}
              type="radio"
              name={`q${n}`}
              picked={ctx.responses[n] === o.letter}
              right={ctx.key[n]?.includes(o.letter)}
              ctx={ctx}
              onPick={() => ctx.set({ [n]: o.letter })}
            />
          ))}
          {ctx.keyFor(+n)}
        </fieldset>
      ))}
    </>
  );
}

/** "Choose TWO letters": up to two options ticked; the first goes to the lower question number, the second to the higher (either order is right). */
function ChooseTwo({ g, ctx }: { g: Extract<IeltsGroup, { kind: 'choose' }>; ctx: GroupContext }) {
  const ticked = [ctx.responses[g.from], ctx.responses[g.to]].filter(Boolean);
  const toggle = (letter: string) => {
    const next = ticked.includes(letter) ? ticked.filter(l => l !== letter) : ticked.length < 2 ? [...ticked, letter] : ticked;
    ctx.set({ [g.from]: next[0] ?? '', [g.to]: next[1] ?? '' });
  };
  const keys = [...(ctx.key[g.from] ?? []), ...(ctx.key[g.to] ?? [])];
  return (
    <>
      <p className="instruction">{g.instruction}</p>
      <fieldset className="mcq" data-q={g.from} onFocus={() => ctx.focus(g.from)}>
        <legend>
          <span className="qno">
            {g.from}–{g.to}
          </span>
          {g.stem}
        </legend>
        {g.options.map(o => (
          <ChoiceRow
            key={o.letter}
            option={o}
            type="checkbox"
            name={`q${g.from}`}
            picked={ticked.includes(o.letter)}
            right={keys.includes(o.letter)}
            ctx={ctx}
            onPick={() => toggle(o.letter)}
          />
        ))}
        {ctx.submitted && <span className="ielts-key">Answer: {keys.join(' and ')}</span>}
      </fieldset>
    </>
  );
}

/** One question group of a passage, by kind. */
export function QuestionGroup({ g, ctx }: { g: IeltsGroup; ctx: GroupContext }) {
  switch (g.kind) {
    case 'notes':
      return <Notes g={g} ctx={ctx} />;
    case 'table':
      return <Table g={g} ctx={ctx} />;
    case 'tfng':
    case 'ynng':
      return <Statements g={g} ctx={ctx} />;
    case 'pick':
      return <Letters g={g} ctx={ctx} />;
    case 'choice':
      return <Choice g={g} ctx={ctx} />;
    case 'choose':
      return <ChooseTwo g={g} ctx={ctx} />;
  }
}

/** The kind of a question, as the GRE screens show it under the count. */
export function kindName(g: IeltsGroup | undefined): string {
  if (g?.kind === 'notes')
    return g.style === 'steps'
      ? 'Flow-Chart Completion'
      : g.style === 'prose'
        ? /\bform\b/i.test(g.instruction)
          ? 'Form Completion'
          : 'Summary Completion'
        : 'Note Completion';
  if (g?.kind === 'pick' && g.figure) return 'Map Labelling';
  return (
    (
      {
        table: 'Table Completion',
        tfng: 'True, False or Not Given',
        ynng: 'Yes, No or Not Given',
        pick: 'Matching',
        choice: 'Multiple Choice',
        choose: 'Choose Two Letters',
      } as Record<string, string>
    )[g?.kind ?? ''] ?? 'Completion'
  );
}

/** A wide table scrolls sideways inside its frame. A soft edge on each side that has more to see says so (a phone cuts a table off, and the answers can sit in the hidden column). */
function TableEdges({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null),
    [edge, setEdge] = useState({ left: false, right: false });
  const measure = () => {
    const el = box.current;
    if (el) setEdge({ left: el.scrollLeft > 1, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 });
  };
  useEffect(() => {
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box.current!);
    watch.observe(box.current!.firstElementChild!);
    return () => watch.disconnect();
  }, []);
  return (
    <div className={`table-edges${edge.left ? ' more-left' : ''}${edge.right ? ' more-right' : ''}`}>
      <div className="table-scroll" ref={box} onScroll={measure}>
        {children}
      </div>
    </div>
  );
}
