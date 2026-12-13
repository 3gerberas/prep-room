import { useState } from 'react';
import type { IeltsBook, SpeakingTest } from '../../content/ielts';
import { readTake, takeIds } from '../../storage/recordings';
import { extensionOf, recordingName, recordingNote } from '../../engine/speakingExport';
import { speakingCards } from '../../engine/speaking';

const NO_LAUNCHER = 'Saving needs the Mac’s launcher: start offline.command and open the app from it.';

async function send(name: string, body: BodyInit, type: string): Promise<void> {
  let reply: Response;
  try {
    reply = await fetch(`/speaking-save/${encodeURIComponent(name)}`, { method: 'POST', body, headers: { 'content-type': type } });
  } catch {
    throw Error(NO_LAUNCHER);
  }
  if (!reply.ok)
    throw Error(
      reply.status === 404 || reply.status === 405
        ? NO_LAUNCHER
        : (((await reply.json().catch(() => null)) as { error?: string } | null)?.error ?? 'The recording could not be saved.'),
    );
}

/** Writes every saved recording of one test, practice and timed, to the `speaking-recordings` folder beside the app, through the launcher. Returns how many. */
export async function saveRecordings(book: IeltsBook, test: SpeakingTest): Promise<number> {
  const cards = speakingCards(test),
    prefix = `${book.id}/test-${test.test}/`;
  let count = 0;
  for (const id of await takeIds(prefix)) {
    const take = await readTake(id),
      rest = id.slice(prefix.length),
      timed = rest.startsWith('timed/'),
      card = cards.find(c => c.id === rest.replace('timed/', ''));
    if (!take || !card) continue;
    const name = recordingName(book.label, test.test, card, cards, timed, take, extensionOf(take.type));
    await send(name, take.data, take.type || 'audio/webm');
    await send(
      name.replace(/\.[a-z0-9]+$/, '.json'),
      JSON.stringify(recordingNote(book.label, test.test, card, cards, timed, take, name), null, 2),
      'application/json',
    );
    count++;
  }
  return count;
}

/** The Save Recordings to This Mac button of the Speaking windows, with what happened under it. */
export function SaveRecordings({ book, test }: { book: IeltsBook; test: SpeakingTest }) {
  const [state, setState] = useState<{ busy: boolean; text: string; error: boolean }>({ busy: false, text: '', error: false });
  const save = () => {
    setState({ busy: true, text: '', error: false });
    saveRecordings(book, test).then(
      n =>
        setState({
          busy: false,
          error: false,
          text:
            n === 0
              ? 'There are no recordings of this test to save yet.'
              : `Saved ${n} ${n === 1 ? 'recording' : 'recordings'} to the speaking-recordings folder next to the app.`,
        }),
      e => setState({ busy: false, error: true, text: (e as Error).message }),
    );
  };
  return (
    <div className="save-recordings">
      <button onClick={save} disabled={state.busy}>
        {state.busy ? 'Saving…' : 'Save Recordings to This Mac'}
      </button>
      <p className={state.error ? 'hint error-text' : 'hint'} role="status">
        {state.text}
      </p>
    </div>
  );
}
