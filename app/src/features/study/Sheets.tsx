import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  notesIn,
  parseMarks,
  type Band6,
  type EssayRules,
  type Family,
  type FormalWords,
  type FormItem,
  type FormRole,
  type LinkingWords,
  type WordPacks,
  type Part,
  type Rule,
  type RuleBlock,
  type WordParts,
} from '../../content/study';
import { Icon } from '../../components/Icon';
import { emphasisOf } from '../../engine/studyMark';
import { usForms, usName } from '../../engine/studyPacks';
import { PackWords } from './PackFinder';
import { Segmented } from '../ielts/SpeakingControls';
import { Inline, Marks, plain, Tick } from './StudyText';

type Mark = (key: string) => boolean | undefined; // true known, false not yet, undefined not marked
const tick = (state: boolean | undefined) => (state === undefined ? null : <Tick known={state} />);

const PART_NAMES: [Part, string][] = [
  ['verb', 'Verb'],
  ['noun', 'Noun'],
  ['adjective', 'Adjective'],
  ['adverb', 'Adverb'],
];

/** Whether a table is wider than its box (on a phone, a long family), and whether more of it lies to the right: it then scrolls sideways
 * inside its box, which takes focus so keys scroll it too, and fades at the right edge while there is more to see. */
function useOverflows(dep: unknown) {
  const wrap = useRef<HTMLDivElement>(null),
    [over, setOver] = useState(false),
    [more, setMore] = useState(false);
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const check = () => {
      setOver(el.scrollWidth > el.clientWidth + 1);
      setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
    };
    check();
    const watch = new ResizeObserver(check);
    watch.observe(el);
    el.addEventListener('scroll', check, { passive: true });
    return () => {
      watch.disconnect();
      el.removeEventListener('scroll', check);
    };
  }, [dep]);
  return [wrap, over, more] as const;
}

/** The columns of each part's table: the part's own name heads the base form's column. */
const COLUMNS: Record<Part, [FormRole | '', string][]> = {
  verb: [
    ['', 'Verb'],
    ['-s form', '-s form'],
    ['past tense', 'past'],
    ['past participle', 'past participle'],
    ['-ing form', '-ing'],
  ],
  noun: [
    ['', 'Noun'],
    ['plural', 'plural'],
  ],
  adjective: [['', 'Adjective']],
  adverb: [['', 'Adverb']],
};
type FormRow = { key: string; tag?: string; of?: string; cells: string[][] };

/** A part's rows: each base form with its own forms in their columns, an opposite under its word, and other spellings under the row they
 * respell, each under the form it replaces (`place` collects those). */
function partRows(part: Part, items: FormItem[], cols: FormRole[], place: (rows: FormRow[]) => void): FormRow[] {
  const rows: FormRow[] = [];
  for (const i of items) {
    if (!i.role || i.role === 'opposite')
      rows.push({ key: i.form, tag: i.role === 'opposite' ? `opposite of ${i.of}` : undefined, cells: [[i.form], ...cols.map(() => [])] });
    else rows.at(-1)!.cells[cols.indexOf(i.role) + 1].push(i.form);
  }
  const bases = rows.filter(r => !r.tag),
    out: FormRow[] = [];
  for (const r of bases) {
    out.push(r);
    rows.filter(o => o.tag === `opposite of ${r.cells[0][0]}`).forEach(o => out.push({ ...o, tag: 'opposite' }));
  }
  out.push(
    ...rows
      .filter(o => o.tag && !out.some(x => x.key === o.key))
      .map(o => ({ ...o, tag: 'opposite', of: o.tag!.slice('opposite of '.length) })),
  ); // unaided, of aided
  place(out);
  return out;
}

/** A word family as a table of forms, a group of rows per part of speech: the base forms down the first column, their -s form, past,
 * participle and -ing form, or plural, across; opposites and other spellings (US, with a hyphen) on rows of their own, named at the row's end.
 * Irregular forms are bold. Always in columns (the user, 2026-12-05: one layout for every word); too wide for its box, it scrolls sideways. */
export function FormParts({ forms, name }: { forms: WordParts['words'][string] | undefined; name?: string }) {
  const [wrap, over, more] = useOverflows(forms);
  if (!forms?.rows.length) return <p className="forms-none">The list gives no other forms.</p>;
  const odd = new Set(forms.irregular),
    word = (w: string) => (odd.has(w) ? <strong key={w}>{w}</strong> : <span key={w}>{w}</span>);
  let rest = [...(forms.other ?? [])];
  const parts = forms.rows.map(r => {
    const cols = COLUMNS[r.part]
      .slice(1)
      .map(([role]) => role as FormRole)
      .filter(role => r.items.some(i => i.role === role));
    const rows = partRows(r.part, r.items, cols, rows => {
      for (let n = rows.length - 1; n >= 0; n--)
        for (const tag of ['US spelling', 'other spelling'] as const) {
          const mine = rest.filter(o => o.role === tag && rows[n].cells.some(c => c.includes(o.of)));
          if (!mine.length) continue;
          rest = rest.filter(o => !mine.includes(o));
          rows.splice(n + 1, 0, {
            key: `${tag}:${rows[n].key}`,
            tag: tag === 'US spelling' ? 'US' : 'also',
            cells: rows[n].cells.map(c => mine.filter(o => c.includes(o.of)).map(o => o.form)),
          });
        }
    });
    return { part: r.part, heads: [COLUMNS[r.part][0][1], ...cols.map(c => COLUMNS[r.part].find(([role]) => role === c)![1])], rows };
  });
  const width = Math.max(...parts.map(p => p.heads.length)),
    tagged = parts.some(p => p.rows.some(r => r.tag)) || rest.length > 0;
  return (
    <div
      className={`forms-wrap${more ? ' more' : ''}`}
      ref={wrap}
      {...(over ? { tabIndex: 0, role: 'region', 'aria-label': `Forms of ${name ?? 'the word'}, scrolls sideways` } : {})}
    >
      <table className={`forms-table${tagged ? ' tagged' : ''}`}>
        {parts.map(p => (
          <tbody key={p.part}>
            <tr className="part-head">
              {p.heads.map((h, i) => (
                <th key={h} scope="col" className={i ? 'col' : 'part'}>
                  {h}
                </th>
              ))}
              {p.heads.length < width && <td colSpan={width - p.heads.length} />}
              <td className="tag" />
            </tr>
            {p.rows.map(r => (
              <tr key={r.key} className={r.tag ? `tagged ${r.tag === 'opposite' ? 'opp' : 'spelling'}` : undefined}>
                {r.cells.map((c, i) => (
                  <td key={i} className={c.length ? (i ? 'form' : 'base') : 'no-form'}>
                    {c.length > 0 && (
                      <>
                        {c.map(word)}
                        {i === 0 && r.of && <i className="of"> of {r.of}</i>}
                      </>
                    )}
                  </td>
                ))}
                {r.cells.length < width && <td colSpan={width - r.cells.length} className="no-form" />}
                <td className="tag">{r.tag && <i>{r.tag === 'opposite' ? 'antonym' : r.tag}</i>}</td>
              </tr>
            ))}
          </tbody>
        ))}
        {rest.length > 0 && (
          <tbody>
            <tr className="part-head">
              <th scope="col" className="part" colSpan={width}>
                Other Spellings
              </th>
              <td className="tag" />
            </tr>
            {rest.map(o => (
              <tr key={o.form} className="tagged spelling">
                <td className="base" colSpan={width}>
                  {word(o.form)} <i className="of">for {o.of}</i>
                </td>
                <td className="tag">
                  <i>{o.role === 'US spelling' ? 'US' : 'also'}</i>
                </td>
              </tr>
            ))}
          </tbody>
        )}
      </table>
    </div>
  );
}

export function WordFamilies({ words, parts, packs, mark }: { words: Family[]; parts: WordParts; packs: WordPacks; mark: Mark }) {
  return (
    <div className="study-card">
      <ul className="families">
        {words.map(w => (
          <li key={w.word}>
            <span className="head">{usName(w.word, packs)}</span>
            {tick(mark(w.word))}
            {packs.packs[w.word] && <PackWords head={w.word} packs={packs} />}
            <FormParts forms={usForms(parts.words[w.word], packs.us[w.word], usName(w.word, packs))} name={usName(w.word, packs)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FormalPairs({ data, keys, mark }: { data: FormalWords; keys: string[]; mark: Mark }) {
  const [query, setQuery] = useState(''),
    q = query.trim().toLowerCase();
  const rows = data.pairs.map((p, i) => ({ ...p, key: keys[i] })).filter(p => !q || `${p.informal} ${p.formal}`.toLowerCase().includes(q));
  return (
    <div className="study-card">
      <span className="search-box">
        <Icon name="search" />
        <input
          className="search"
          type="search"
          placeholder="Search, for example “go up”"
          aria-label="Search Formal Words"
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
      </span>
      {rows.length ? (
        <table className="formal-pairs">
          <thead>
            <tr>
              <th scope="col">Informal</th>
              <th scope="col">Formal</th>
              <th scope="col">
                <span className="sr-only">Known</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(p => (
              <tr key={p.key}>
                <td>{p.informal}</td>
                <td>{p.formal}</td>
                <td>{tick(mark(p.key))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="empty-note">No pair has “{query.trim()}”. Try a shorter word.</p>
      )}
    </div>
  );
}

/** Linking Words, read: the file's Discourse Marker Table first (the cards and quiz come from it), then its other two lists and its introduction. */
export function Linking({ data }: { data: LinkingWords }) {
  return (
    <>
      <section className="sheet-part">
        <h3>Discourse Marker Table</h3>
        <div className="jobs">
          {data.table.map(row => (
            <section key={row.meaning} className="job">
              <h2>{row.meaning}</h2>
              <div className="levels">
                {row.levels.map((words, l) => (
                  <div key={l}>
                    <h3>{data.levels[l]}</h3>
                    <ul className="chips">
                      {words.map(w => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </section>
      <section className="sheet-part">
        <h3>A List of Discourse Markers With Examples</h3>
        {data.examples.map(g => (
          <div key={g.markers} className="marker-group">
            <h4>{g.markers}</h4>
            <p>{g.note}</p>
            <ul>
              {g.examples.map(e => (
                <li key={e}>
                  <Inline text={emphasisOf(e, g.markers.split(/,\s*/))} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
      <section className="sheet-part">
        <h3>Connectors Table</h3>
        {data.connectors.map((rows, i) => (
          <div key={i} className="study-card connectors study-table-scroll">
            <table className="study-table">
              <thead>
                <tr>
                  <th scope="col">Type of Connector</th>
                  <th scope="col">Connectors</th>
                  <th scope="col">Examples</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.type + r.connectors}>
                    <td>{r.type}</td>
                    <td className="strong">{r.connectors}</td>
                    <td className="eg">
                      <Inline text={emphasisOf(r.example, r.connectors.split(/,\s*/))} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </section>
    </>
  );
}

function Block({ block, id }: { block: RuleBlock; id: string }) {
  if ('p' in block)
    return (
      <p id={id}>
        <Inline text={block.p} />
      </p>
    );
  if ('h' in block)
    return (
      <h4 id={id}>
        <Inline text={block.h} />
      </h4>
    );
  if ('example' in block)
    return (
      <p id={id} className="eg">
        <Inline text={block.example} />
      </p>
    );
  if ('list' in block)
    return (
      <ul id={id}>
        {block.list.map((x, i) => (
          <li key={i}>
            <Inline text={x} />
          </li>
        ))}
      </ul>
    );
  if ('table' in block)
    return (
      <div id={id} className="study-table-scroll">
        <table className="study-table">
          {block.table.head.length > 0 && (
            <thead>
              <tr>
                {block.table.head.map((h, i) => (
                  <th key={i} scope="col">
                    <Inline text={h} />
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {block.table.rows.map((row, i) => (
              <tr key={i}>
                {row.map((c, j) => (
                  <td key={j}>
                    <Inline text={c} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  const w = block.words;
  return (
    <div id={id} className="word-table">
      <h5>{w.title}</h5>
      <ul className="w">
        {w.words.map((x, i) => (
          <li key={i}>
            <Inline text={x} />
          </li>
        ))}
      </ul>
      <ul className="x">
        {w.examples.map((x, i) => (
          <li key={i}>
            <Inline text={x} />
          </li>
        ))}
      </ul>
    </div>
  );
}
const blockText = (b: RuleBlock) =>
  'p' in b
    ? b.p
    : 'h' in b
      ? b.h
      : 'example' in b
        ? b.example
        : 'list' in b
          ? b.list.join(' ')
          : 'table' in b
            ? [...b.table.head, ...b.table.rows.flat()].join(' ')
            : [b.words.title, ...b.words.words, ...b.words.examples].join(' ');
const ruleText = (r: Rule) => plain([`Rule ${r.n}`, r.title, r.aside ?? '', ...r.blocks.map(blockText)].join(' ')).toLowerCase();

const ruleNo = (n: number) => String(n).padStart(2, '0');

/** Essay Rules: a closed card per rule, numbered in order (the file's rules and its Academic Style poster, rewritten plainly). A search opens the rules that hold the words. */
export function Rules({ data }: { data: EssayRules }) {
  const [query, setQuery] = useState(''),
    [open, setOpen] = useState<Set<number>>(() => new Set()),
    q = query.trim().toLowerCase();
  const texts = useMemo(() => new Map(data.rules.map(r => [r.n, ruleText(r)])), [data]);
  const shown = data.rules.filter(r => !q || texts.get(r.n)!.includes(q)),
    allOpen = shown.length > 0 && shown.every(r => open.has(r.n));
  return (
    <>
      <div className="rules-tools">
        <span className="search-box">
          <Icon name="search" />
          <input
            className="search"
            type="search"
            placeholder="Search the rules"
            aria-label="Search Essay Rules"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </span>
        <button type="button" className="open-all" onClick={() => setOpen(allOpen ? new Set() : new Set(shown.map(r => r.n)))}>
          {allOpen ? 'Close All' : 'Open All'}
        </button>
      </div>
      <div className="rules">
        {shown.map(r => (
          <details
            key={r.n}
            id={`rule-${r.n}`}
            className="rule"
            open={!!q || open.has(r.n)}
            onToggle={e => {
              const on = (e.currentTarget as HTMLDetailsElement).open;
              if (!q && on !== open.has(r.n))
                setOpen(s => {
                  const n = new Set(s);
                  if (on) n.add(r.n);
                  else n.delete(r.n);
                  return n;
                });
            }}
          >
            <summary>
              <span className="rule-n">Rule {ruleNo(r.n)}</span>
              <span className="t">
                <Inline text={r.title} />
                {r.aside && (
                  <span className="aside">
                    <Inline text={r.aside} />
                  </span>
                )}
              </span>
            </summary>
            <div className="rule-body">
              {r.blocks.map((b, i) => (
                <Block key={i} block={b} id={`rule-${r.n}-${i}`} />
              ))}
              {r.from && <p className="rule-from">From {r.from}, explained in our own words.</p>}
            </div>
          </details>
        ))}
      </div>
      {!shown.length && <p className="rules-empty">No rule has “{query.trim()}”. Try a shorter word.</p>}
    </>
  );
}

function Essay({ paragraphs, notes }: { paragraphs: string[]; notes: Record<string, string> }) {
  return (
    <>
      {paragraphs.map((p, i) => {
        const ns = notesIn(p);
        return (
          <React.Fragment key={i}>
            <p>
              <Marks marks={parseMarks(p)} />
            </p>
            {ns.length > 0 && (
              <ul className="study-notes">
                {ns.map(n => (
                  <li key={n}>
                    <b>{n}</b>
                    <span>{notes[n]}</span>
                  </li>
                ))}
              </ul>
            )}
          </React.Fragment>
        );
      })}
    </>
  );
}
const START_ORDER = [2, 0, 3, 1]; // her four ideas, shown out of order

/**
 * Her four ideas as cards to drag into order (a mouse anywhere on a card, a finger on its grip), or with the grip focused, Up and
 * Down. The list reorders as the dragged card passes another's middle. After Check My Order each place is marked right or wrong.
 */
function OrderCards({
  texts,
  order,
  setOrder,
  checked,
}: {
  texts: readonly string[];
  order: number[];
  setOrder: (o: number[]) => void;
  checked: boolean;
}) {
  const list = useRef<HTMLOListElement>(null),
    drag = useRef<{ id: number; grab: number; y: number } | null>(null);
  const [dragging, setDragging] = useState<number | null>(null),
    [said, setSaid] = useState('');
  const card = (id: number) => list.current!.querySelector<HTMLElement>(`[data-id="${id}"]`)!;
  const follow = () => {
    // keeps the dragged card under the pointer, measured from the place the list now gives it
    const d = drag.current;
    if (!d) return;
    const el = card(d.id);
    el.style.transform = '';
    el.style.transform = `translateY(${d.y - d.grab - el.getBoundingClientRect().top}px)`;
  };
  useLayoutEffect(follow, [order]);
  const move = (id: number, to: number) => {
    const n = order.filter(x => x !== id);
    n.splice(to, 0, id);
    setOrder(n);
  };
  const down = (e: React.PointerEvent<HTMLLIElement>, id: number) => {
    if (checked || e.button !== 0 || (e.pointerType !== 'mouse' && !(e.target as HTMLElement).closest('.grip'))) return;
    e.preventDefault();
    drag.current = { id, grab: e.clientY - e.currentTarget.getBoundingClientRect().top, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(id);
  };
  const drift = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    d.y = e.clientY;
    const el = card(d.id),
      middle = d.y - d.grab + el.offsetHeight / 2;
    const to = [...list.current!.children].filter(
      o => o !== el && o.getBoundingClientRect().top + (o as HTMLElement).offsetHeight / 2 < middle,
    ).length;
    if (to !== order.indexOf(d.id)) move(d.id, to);
    else follow();
  };
  const drop = () => {
    const d = drag.current;
    if (!d) return;
    card(d.id).style.transform = '';
    drag.current = null;
    setDragging(null);
    setSaid(`Moved to place ${order.indexOf(d.id) + 1}.`);
  };
  const nudge = (e: React.KeyboardEvent, id: number) => {
    const at = order.indexOf(id),
      to = e.key === 'ArrowUp' ? at - 1 : e.key === 'ArrowDown' ? at + 1 : -1;
    if (checked || to < 0 || to > 3) return;
    e.preventDefault();
    move(id, to);
    setSaid(`Moved to place ${to + 1}.`);
  };
  return (
    <>
      <ol ref={list} className={`order-cards${dragging === null ? '' : ' sorting'}`}>
        {order.map((id, at) => (
          <li
            key={id}
            data-id={id}
            className={[dragging === id && 'lifted', checked && (id === at ? 'right' : 'wrong')].filter(Boolean).join(' ')}
            onPointerDown={e => down(e, id)}
            onPointerMove={drift}
            onPointerUp={drop}
            onPointerCancel={drop}
          >
            <span className="place" aria-hidden="true">
              {at + 1}
            </span>
            <span className="idea">{texts[id]}</span>
            {!checked && (
              <button
                type="button"
                className="grip"
                aria-label={`Move “${texts[id]}”, place ${at + 1} of 4: Up or Down Arrow`}
                onKeyDown={e => nudge(e, id)}
              >
                <span aria-hidden="true">⠿</span>
              </button>
            )}
          </li>
        ))}
      </ol>
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
    </>
  );
}

/** Band 6 to 7: Pauline Cullen's sheet as four steps. Your order and your idea are practice: nothing here is saved. */
export function BandSix({ data }: { data: Band6 }) {
  const [order, setOrder] = useState(START_ORDER),
    [checked, setChecked] = useState(false),
    [shown, setShown] = useState(false),
    [final, setFinal] = useState<'0' | '1'>('0');
  const verdict = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (checked) verdict.current?.focus({ preventScroll: true });
  }, [checked]);
  return (
    <ol className="b6">
      <li className="study-card">
        <h2>Read the Sample Answer</h2>
        <p className="by">
          {data.intro} <cite>{data.author}</cite>
        </p>
        <p className="by">{data.language}</p>
        <ul className="study-legend" aria-label={data.caption}>
          <li>
            <i className="b56" />
            Band 5 and 6 language
          </li>
          <li>
            <i className="b7" />
            Band 7 language
          </li>
          <li>
            <i className="said" />
            Her comment, numbered
          </li>
        </ul>
        <div className="b6-text">
          <Essay paragraphs={data.answer} notes={data.answerNotes} />
        </div>
      </li>
      <li className="study-card">
        <h2>Put the Ideas in Order</h2>
        <p className="by">{data.cohesion}</p>
        <div className="order-cols">
          <div>
            <h3>The Order in the Answer</h3>
            <ol>
              {data.currentOrder.map(x => (
                <li key={x}>{x}</li>
              ))}
            </ol>
          </div>
          <div>
            <h3>Drag Her Four Ideas into a Logical Order</h3>
            <OrderCards texts={data.betterOrder} order={order} setOrder={setOrder} checked={checked} />
            <div className="order-actions">
              {checked ? (
                <button
                  key="again"
                  type="button"
                  onClick={() => {
                    setOrder(START_ORDER);
                    setChecked(false);
                  }}
                >
                  Start Again
                </button>
              ) : (
                <button key="check" type="button" className="primary" onClick={() => setChecked(true)}>
                  Check My Order
                </button>
              )}
            </div>
            {checked && (
              <div className="verdict" role="status" tabIndex={-1} ref={verdict}>
                <strong>{order.every((p, i) => p === i) ? 'Her order exactly.' : 'Her order:'}</strong>
                <ol>
                  {data.betterOrder.map(x => (
                    <li key={x}>{x}</li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </div>
      </li>
      <li className="study-card">
        <h2>Find the Paragraph Problem</h2>
        <p className="by">{data.paragraphing}</p>
        <label className="field-label" htmlFor="b6-idea">
          Your Idea
        </label>
        <textarea id="b6-idea" placeholder="What is wrong with the last sentence of each body paragraph?" />
        {!shown && (
          <button type="button" className="primary" onClick={() => setShown(true)}>
            Show the Corrections
          </button>
        )}
      </li>
      {shown && (
        <li className="study-card" id="b6-corrections">
          <h2>Her Corrections</h2>
          <p className="by">{data.check}</p>
          <Segmented
            className="speak-seg view-seg"
            label="Show"
            value={final}
            onChange={setFinal}
            options={[
              ['0', 'Show Changes'],
              ['1', 'Corrected Text'],
            ]}
          />
          {final === '0' && (
            <ul className="study-legend">
              <li>
                <i style={{ background: 'var(--bad-tint)' }} />
                Struck out in red: taken out
              </li>
              <li>
                <i style={{ background: 'var(--ok-tint)' }} />
                Green: added
              </li>
            </ul>
          )}
          <div className={`b6-text${final === '1' ? ' final' : ''}`}>
            <Essay paragraphs={data.corrected} notes={data.correctedNotes} />
          </div>
        </li>
      )}
    </ol>
  );
}
