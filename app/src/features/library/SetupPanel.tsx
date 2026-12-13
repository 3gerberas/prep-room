import React, { useRef, useState } from 'react';
import { library } from '../../content/library';
import { SUBJECT_LABEL, TIER_LABEL, TOPIC_LABEL, TOPICS } from '../../content/labels';
import { Toggle } from '../../components/Toggle';
import type { Pools } from '../../engine/pools';
import type { Observation } from '../../engine/progress';
import {
  candidates,
  MAX_SET,
  PACE,
  paceMinutes,
  poolStats,
  previewNewCount,
  seenQuestions,
  topicCounts,
  type PoolStat,
  type SetRequest,
  type Subject,
  type TierChoice,
} from '../../engine/sets';

const PRESETS = [5, 10, 20, 30] as const;
const PACES = [
  [1, 'Test Pace'],
  [1.5, 'Relaxed 1.5×'],
  [2, 'Extra 2×'],
  [0, 'Custom Minutes'],
] as const;
const paceText = (subject: Subject) => {
  const seconds = Math.round(PACE[subject] * 60);
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s per ${SUBJECT_LABEL[subject]} question`;
};
const TIERS: TierChoice[] = ['easy', 'medium', 'hard', 'mixed', 'unrated'];
const sum = (stats: PoolStat[]): PoolStat =>
  stats.reduce(
    (a, s) => ({ total: a.total + s.total, seen: a.seen + s.seen, responses: a.responses + s.responses, correct: a.correct + s.correct }),
    { total: 0, seen: 0, responses: 0, correct: 0 },
  );

/** One short line; the longer wording, when there is some, opens under it. */
function Note({ short, more }: { short: string; more?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="note">
      <p className="hint">
        {short}
        {open && more && <> {more}</>}
      </p>
      {more && (
        <button type="button" className="text-button more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Less' : 'More'}
        </button>
      )}
    </div>
  );
}

/** One difficulty choice: its name and how many questions it holds. Progress stays in the Progress tab and the button's spoken name. */
function TierChip({
  tier,
  stat,
  selected,
  onPick,
  hint,
}: {
  tier: TierChoice;
  stat: PoolStat;
  selected: boolean;
  onPick: () => void;
  hint?: string;
}) {
  const progress = stat.seen
    ? `${stat.seen} answered, ${Math.round((stat.correct / Math.max(1, stat.responses)) * 100)}% correct`
    : 'Not started';
  return (
    <button
      className={`tier-chip tier-${tier}`}
      aria-pressed={selected}
      disabled={stat.total === 0}
      onClick={onPick}
      aria-label={`${TIER_LABEL[tier]}, ${stat.total} questions, ${progress}`}
      title={hint ?? progress}
    >
      {tier === 'mixed' && (
        <span className="ramp" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      )}
      {TIER_LABEL[tier]}
      <span className="chip-count">{stat.total}</span>
    </button>
  );
}

export function SetupPanel({
  subject,
  pools,
  rows,
  blocked,
  onStart,
}: {
  subject: Subject;
  pools: Pools;
  rows: Observation[];
  blocked: boolean;
  onStart: (request: SetRequest, minutes: number | null) => void;
}) {
  const [tier, setTier] = useState<TierChoice>(pools[subject].medium.length ? 'medium' : 'unrated'),
    [topic, setTopic] = useState('');
  const [preset, setPreset] = useState<number | 'all'>(10),
    [custom, setCustom] = useState('');
  const [preferNew, setPreferNew] = useState(true),
    [timed, setTimed] = useState<'untimed' | 'timed'>('untimed');
  const [pace, setPace] = useState<number>(1),
    [minutesText, setMinutesText] = useState('20');
  const confirm = useRef<HTMLDialogElement>(null);

  const counts = topicCounts(library, pools, subject, tier),
    topicKey = topic && counts.byTopic[topic] ? topic : '';
  const pool = candidates(library, pools, { subject, tier, topic: topicKey || null }),
    available = Math.min(pool.length, MAX_SET);
  const estimated = pool.filter(c => library.tags[c.questionId]?.tierBasis === 'estimated').length;
  const seen = seenQuestions(rows);
  const asked = custom !== '' ? Number(custom) : preset === 'all' ? available : preset;
  const count = Number.isFinite(asked) ? Math.min(Math.max(0, Math.floor(asked)), available) : 0;
  const customMinutes = Number(minutesText),
    customBad = timed === 'timed' && pace === 0 && (!Number.isFinite(customMinutes) || customMinutes < 1 || customMinutes > 240);
  const minutes = timed === 'timed' ? (pace === 0 ? Math.round(customMinutes) : paceMinutes(subject, count, pace)) : null;
  const stats = poolStats(library, pools, rows, topicKey || null)[subject];
  const unsorted = counts.total - Object.values(counts.byTopic).reduce((a, b) => a + b, 0);
  const request: SetRequest = { subject, tier, topic: topicKey || null, count, preferNew };
  const fresh = previewNewCount(library, pools, request, seen);
  const shown = TIERS.map(t => ({ t, stat: t === 'mixed' ? sum([stats.easy, stats.medium, stats.hard]) : stats[t] })).filter(
    ({ t, stat }) => stat.total > 0 || t === tier,
  );
  const hintFor = (t: TierChoice) =>
    t === 'mixed'
      ? stats.unrated.total > 0
        ? 'Easy, medium, hard; skips unrated'
        : 'Easy, then medium, then hard'
      : t === 'unrated'
        ? 'Questions without a difficulty rating'
        : undefined;
  const estimate = `${estimated} of these ${pool.length} ratings are estimates.`;
  const topicOptions = TOPICS[subject].filter(t => counts.byTopic[t]);
  const go = () => {
    confirm.current?.close();
    onStart(request, minutes);
  };

  return (
    <section className="setup-card" aria-label={`${SUBJECT_LABEL[subject]} practice setup`}>
      {shown.length > 1 && (
        <div className="field">
          <span className="field-label">Difficulty</span>
          <div className="tier-row" role="group" aria-label="Difficulty">
            {shown.map(({ t, stat }) => (
              <TierChip key={t} tier={t} selected={t === tier} onPick={() => setTier(t)} stat={stat} hint={hintFor(t)} />
            ))}
          </div>
          {(hintFor(tier) || estimated > 0) && (
            <Note
              short={hintFor(tier) ?? estimate}
              more={
                estimated > 0
                  ? `${hintFor(tier) ? `${estimate} ` : ''}An estimate is a difficulty set for this app, not an official rating.`
                  : undefined
              }
            />
          )}
        </div>
      )}
      {topicOptions.length > 1 && (
        <Toggle
          label="Topic"
          value={topicKey}
          onChange={setTopic}
          options={[
            ['', `All Topics · ${counts.total}`],
            ...topicOptions.map(t => [t, `${TOPIC_LABEL[t]} · ${counts.byTopic[t]}`] as const),
          ]}
          note={unsorted > 0 && !topicKey ? <Note short={`Includes ${unsorted} not yet sorted into a topic.`} /> : undefined}
        />
      )}
      <div className="field">
        <span className="field-label">Questions</span>
        <div className="count-row">
          <div className="toggle" role="group" aria-label="Number of questions">
            {PRESETS.map(n => (
              <button
                key={n}
                aria-pressed={custom === '' && preset === n}
                disabled={n > available}
                onClick={() => {
                  setPreset(n);
                  setCustom('');
                }}
              >
                {n}
              </button>
            ))}
            <button
              aria-pressed={custom === '' && preset === 'all'}
              disabled={available === 0}
              onClick={() => {
                setPreset('all');
                setCustom('');
              }}
            >
              {pool.length > MAX_SET ? `Max ${MAX_SET}` : `All ${available}`}
            </button>
          </div>
          <label className="custom-count">
            or{' '}
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={available}
              placeholder="Type a number"
              aria-label="Custom number of questions"
              value={custom}
              onChange={e => setCustom(e.target.value)}
            />
          </label>
        </div>
        {pool.length > MAX_SET && <p className="hint">A set holds at most {MAX_SET} questions.</p>}
        {custom !== '' && asked > available && (
          <p className="hint">
            Only {available} are available here, so the set will have {available}.
          </p>
        )}
        <label className="check">
          <input type="checkbox" checked={preferNew} onChange={e => setPreferNew(e.target.checked)} />
          <span>
            Prefer questions I haven't answered
            {fresh !== null && count > 0 && (
              <em>
                {' '}
                · {fresh} new{count - fresh > 0 ? `, ${count - fresh} seen before` : ''}
              </em>
            )}
          </span>
        </label>
      </div>
      <div className="mode-row">
        <Toggle
          label="How"
          value={timed}
          onChange={setTimed}
          options={[
            ['untimed', 'Untimed'],
            ['timed', 'Timed'],
          ]}
        />
        {timed === 'timed' && <Toggle label="Pace" value={pace} onChange={setPace} options={PACES} />}
      </div>
      {timed === 'timed' && (
        <div className="pace-card" role="note">
          {pace === 0 ? (
            <label>
              Minutes for the whole set
              <input
                type="number"
                min={1}
                max={240}
                aria-label="Minutes for the whole set"
                value={minutesText}
                onChange={e => setMinutesText(e.target.value)}
              />
            </label>
          ) : (
            <p className="pace-minutes">
              <b>{minutes}</b> minutes
            </p>
          )}
          <Note
            short={
              pace === 0
                ? customBad
                  ? 'Choose between 1 and 240 minutes.'
                  : `Test pace for ${count} questions would be ${paceMinutes(subject, count)} minutes. The clock cannot be paused.`
                : `Test pace is ${paceText(subject)}. The clock cannot be paused.`
            }
            more={pace === 0 ? undefined : 'The pace comes from the real section lengths, and the clock covers the whole set.'}
          />
        </div>
      )}
      <div className="start-bar">
        <div>
          <strong>
            {count} {count === 1 ? 'question' : 'questions'}
          </strong>
          <p>
            {minutes !== null ? `${minutes} min` : 'Untimed'} · {SUBJECT_LABEL[subject]} · {TIER_LABEL[tier]}
            {topicKey && ` · ${TOPIC_LABEL[topicKey]}`}
          </p>
        </div>
        <button
          className="primary"
          disabled={blocked || count === 0 || customBad}
          onClick={() => (minutes === null ? go() : confirm.current?.showModal())}
        >
          {minutes === null ? 'Start Practice' : 'Start Timed Practice'}
        </button>
      </div>
      <dialog ref={confirm} aria-label="Confirm timed start" className="start-confirm">
        <h3>Ready to Start the Clock?</h3>
        <p>
          You have {minutes} minutes for {count} questions. The timer starts immediately and cannot be paused. When it ends, the set locks
          and unanswered questions count as wrong.
        </p>
        <div className="dialog-actions">
          <button onClick={() => confirm.current?.close()}>Cancel Start</button>
          <button className="primary" onClick={go}>
            Start Clock
          </button>
        </div>
      </dialog>
    </section>
  );
}
