import React, { useEffect, useState } from 'react';
import { library } from '../../content/library';
import type { WritingPrompt } from '../../content/types';
import { Toggle } from '../../components/Toggle';
import {
  createEssay,
  essayTitle,
  essayWords,
  isTimed,
  MAX_PROMPT_CHARACTERS,
  type Essay,
  type EssayTask,
  type NewEssay,
} from '../../engine/essays';
import { readEssays, writeEssay } from '../../storage/essays';
import { useActivity } from '../../storage/activity';
import { StatusBadge } from '../../components/StatusBadge';

const PREVIEW_CHARACTERS = 170;
const newId = () => `essay-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
export const OWN_PROMPT = 'My Own Prompt';

/** Where a built-in prompt comes from, in words: "GregMat Practice Test 1" or "ETS Official Guide Test 1". */
export function promptOrigin(prompt: WritingPrompt): string {
  if (prompt.label) return prompt.label.replace(/ (Issue|Argument)$/, '');
  const test = prompt.testId ? library.tests[prompt.testId] : undefined;
  return `${library.sources[prompt.sourceId]?.label ?? 'GregMat'} ${test?.title ?? ''}`.replace('GregMat Practice Tests', 'GregMat').trim();
}
const taskName = (task: EssayTask) => (task === 'issue' ? 'Issue Essay' : 'Argument Essay');
const preview = (text: string) => (text.length > PREVIEW_CHARACTERS ? `${text.slice(0, PREVIEW_CHARACTERS).trimEnd()}…` : text);
const fromPrompt = (p: WritingPrompt): Omit<NewEssay, 'id' | 'timed'> => ({
  promptId: p.id,
  task: p.task,
  origin: promptOrigin(p),
  promptText: p.content.text,
});

/** Starting an essay: create and save the record first, then open it; a failure is shown and can be retried. */
function useEssayStarter(blocked: boolean, openEssay: (id: string) => void) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function begin(input: Omit<NewEssay, 'id' | 'timed'>, timed: boolean) {
    if (busy || blocked) return;
    setBusy(true);
    setError('');
    try {
      const essay = createEssay({ ...input, id: newId(), timed });
      await writeEssay(essay);
      openEssay(essay.id);
      setBusy(false);
    } catch (e) {
      // the pane stays mounted behind the editor, so it must be ready again on return
      setBusy(false);
      setError(`The essay could not be started. ${(e as Error).message}`);
    }
  }
  return { begin, stuck: busy || blocked, error };
}
type Starter = ReturnType<typeof useEssayStarter>;

function Starts({ input, starter, label }: { input: Omit<NewEssay, 'id' | 'timed'>; starter: Starter; label?: string }) {
  return (
    <div className="prompt-actions">
      <button disabled={starter.stuck} aria-label={label && `Write ${label} untimed`} onClick={() => void starter.begin(input, false)}>
        Write Untimed
      </button>
      <button disabled={starter.stuck} aria-label={label && `Write ${label} timed`} onClick={() => void starter.begin(input, true)}>
        Write Timed
      </button>
    </div>
  );
}

/** Your own prompt, and the essays you have written. These show in every Writing view, so you never have to switch source. */
function WritingExtras({ blocked, openEssay, starter }: { blocked: boolean; openEssay: (id: string) => void; starter: Starter }) {
  const [essays, setEssays] = useState<Essay[]>([]),
    [error, setError] = useState('');
  const [ownText, setOwnText] = useState(''),
    [ownTask, setOwnTask] = useState<EssayTask>('issue'),
    activity = useActivity();
  useEffect(() => {
    const load = () =>
      readEssays()
        .then(setEssays)
        .catch(e => setError((e as Error).message));
    void load();
    const events = ['hashchange', 'popstate', 'gre-essays', 'gre-imported']; // coming back from an essay, or a restored backup
    events.forEach(name => window.addEventListener(name, load));
    return () => events.forEach(name => window.removeEventListener(name, load));
  }, [activity.pending]);
  const own = { promptId: null, task: ownTask, origin: OWN_PROMPT, promptText: ownText };

  return (
    <>
      <h3 className="family">Use My Own Prompt</h3>
      <div className="own-prompt">
        {/* The task first; then the prompt; then the Write buttons, sized as the prompt list's (the user, 2026-12-06). */}
        <Toggle
          label="Task"
          value={ownTask}
          onChange={v => setOwnTask(v as EssayTask)}
          options={[
            ['issue', 'Issue Essay'],
            ['argument', 'Argument Essay'],
          ]}
        />
        <label className="field-label own-text-label" htmlFor="own-prompt-text">
          Prompt Text
        </label>
        <textarea
          id="own-prompt-text"
          value={ownText}
          maxLength={MAX_PROMPT_CHARACTERS}
          onChange={e => setOwnText(e.target.value)}
          placeholder="Paste the prompt here, for example one copied from the ETS website."
        />
        <div className="own-prompt-foot">
          {ownText.trim() ? (
            <Starts input={own} starter={starter} />
          ) : (
            <div className="prompt-actions">
              <button disabled>Write Untimed</button>
              <button disabled>Write Timed</button>
            </div>
          )}
        </div>
      </div>
      <h3 className="family">Your Essays</h3>
      {error && (
        <div role="alert" className="error">
          <p>{error}</p>
        </div>
      )}
      {essays.length === 0 ? (
        <p className="empty">No essays yet. Choose a prompt above and start writing.</p>
      ) : (
        <ul className="sessions">
          {essays.map(e => (
            <li key={e.id} className="session-row">
              <div>
                <strong>{essayTitle(e)}</strong>
                <p>
                  {essayWords(e).toLocaleString('en-US')} words{isTimed(e) ? ' · timed' : ''} · {new Date(e.updatedAt).toLocaleDateString()}
                </p>
              </div>
              <StatusBadge done={e.status === 'finished'} doneLabel="Finished" />
              <button
                disabled={blocked}
                onClick={() => openEssay(e.id)}
                aria-label={`${e.status === 'finished' ? 'View' : 'Resume'} ${essayTitle(e)}, ${new Date(e.updatedAt).toLocaleDateString()}`}
              >
                {e.status === 'finished' ? 'View' : 'Resume'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** The Writing area of a source: its prompts, then your own prompt and your essays. No scoring: the app only keeps your writing. */
export function WritingPanel({
  prompts,
  blocked,
  openEssay,
}: {
  prompts: WritingPrompt[];
  blocked: boolean;
  openEssay: (id: string) => void;
}) {
  const starter = useEssayStarter(blocked, openEssay);
  return (
    <section className="writing-panel" aria-label="Writing">
      <h2 className="page-heading">Writing</h2>
      <p className="hint">
        Write an essay on a prompt and keep it on this device. Timed essays lock after 30 minutes, like the real test. The app does not
        score essays: copy yours to Claude, or compare it with the book&rsquo;s sample essays where there are some.
      </p>
      {starter.error && (
        <div role="alert" className="error">
          <p>{starter.error}</p>
        </div>
      )}
      <h3 className="family">Prompts</h3>
      <ul className="prompt-list">
        {prompts.map(p => {
          const title = `${promptOrigin(p)} · ${taskName(p.task)}`;
          return (
            <li key={p.id} className="prompt-row">
              <div>
                <strong>{title}</strong>
                <p>{preview(p.content.text)}</p>
              </div>
              <Starts input={fromPrompt(p)} starter={starter} label={title} />
            </li>
          );
        })}
      </ul>
      <WritingExtras blocked={blocked} openEssay={openEssay} starter={starter} />
    </section>
  );
}

/** What shows under the GregMat board when its Writing tile is chosen: that test's prompt, then your own prompt and your essays. */
export function WritingBoardPane({
  prompt,
  blocked,
  openEssay,
}: {
  prompt: WritingPrompt;
  blocked: boolean;
  openEssay: (id: string) => void;
}) {
  const starter = useEssayStarter(blocked, openEssay),
    title = `${promptOrigin(prompt)} · ${taskName(prompt.task)}`;
  return (
    <section className="writing-panel board-writing" aria-label="Writing">
      {starter.error && (
        <div role="alert" className="error">
          <p>{starter.error}</p>
        </div>
      )}
      <div className="start-bar two-up">
        {' '}
        {/* two buttons: laid out like a section's bar, title above, the two buttons side by side and the same width */}
        <div>
          <strong>{title}</strong>
          <p>{preview(prompt.content.text)}</p>
        </div>
        <div className="start-actions">
          <Starts input={fromPrompt(prompt)} starter={starter} label={title} />
        </div>
      </div>
      <WritingExtras blocked={blocked} openEssay={openEssay} starter={starter} />
    </section>
  );
}
