import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { figuresOf, shownWords, type HeardWord } from '../src/engine/speakingTranscript';
import { readTake, readWords, saveTake, saveWords } from '../src/storage/recordings';
import { friendlyError } from '../src/offline/speakingTranscribe';

// "Um, I go to the, the hairdresser yesterday, er, because ..." with the model unsure of one word
const words: HeardWord[] = [
  { w: 'Um,', s: 0, e: 0.3, p: 0.58 },
  { w: 'I', s: 0.4, e: 0.5, p: 0.99 },
  { w: 'go', s: 0.5, e: 0.7, p: 0.99 },
  { w: 'to', s: 0.7, e: 0.8, p: 0.99 },
  { w: 'the,', s: 0.8, e: 1, p: 0.99 },
  { w: 'the', s: 1.1, e: 1.2, p: 0.99 },
  { w: 'hairdresser', s: 1.2, e: 1.9, p: 0.98 },
  { w: 'er,', s: 2, e: 2.2, p: 0.36 },
  { w: 'enjoyed,', s: 4.5, e: 5, p: 0.33 },
];

describe('what the transcript marks', () => {
  const shown = shownWords(words);
  it('marks fillers, a word said twice in a row, and words the model was unsure of', () => {
    expect(shown[0].marks).toEqual(['filler', 'unsure']); // "Um," (58% sure)
    expect(shown[5].marks).toEqual(['repeat']); // "the," then "the"
    expect(shown[7].marks).toEqual(['filler', 'unsure']);
    expect(shown[1].marks).toEqual([]);
    expect(shown[8].unsure).toBeCloseTo(0.67, 2);
  });
  it('shows a pause of 1.2 seconds or more before the word that follows it, and no other', () => {
    expect(shown.map(w => w.pauseBefore)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      2.3,
    ]);
    expect(shown[8].pauseBefore).toBeCloseTo(2.3, 5);
  });
  it("keeps each word's start second, so a click can play from there", () => expect(shown.map(w => w.start)).toEqual(words.map(w => w.s)));
  it('says how it went in one line, and says so when no speech was heard', () => {
    expect(figuresOf(words)).toMatch(/^9 words, \d+ words a minute, 2 fillers, 1 long pause$/);
    expect(figuresOf([])).toBe('No speech was heard.');
    expect(figuresOf([{ w: 'Yes.', s: 0, e: 0.5, p: 1 }])).toMatch(/^1 word, /);
  });
});

describe('keeping a transcript with its take', () => {
  const take = {
    id: 'ielts-cambridge-21/test-1/p1-1',
    data: new ArrayBuffer(8),
    type: 'audio/webm',
    seconds: 4,
    createdAt: '2026-11-24T18:30:12.000Z',
  };
  it('saves the words with the take and reads them back for that audio', async () => {
    const factory = new IDBFactory();
    await saveTake(take, factory);
    expect(await saveWords(take.id, words, 8, factory)).toBe(true);
    expect(await readWords(take.id, 8, factory)).toEqual(words);
  });
  it('a new recording of the card replaces the take, transcript and all', async () => {
    const factory = new IDBFactory();
    await saveTake(take, factory);
    await saveWords(take.id, words, 8, factory);
    await saveTake({ ...take, data: new ArrayBuffer(20), createdAt: '2026-11-24T18:45:00.000Z' }, factory);
    expect((await readTake(take.id, factory))?.words).toBeUndefined();
  });
  it('shows no old transcript for the audio on screen when that is not the audio saved (the screen shows a new recording just before it is saved), and keeps none for it', async () => {
    const factory = new IDBFactory();
    await saveTake(take, factory);
    await saveWords(take.id, words, 8, factory); // the old answer, 8 bytes, with its transcript
    expect(await readWords(take.id, 20, factory)).toBeUndefined(); // the new recording, 20 bytes, is on screen
    expect(await saveWords(take.id, words, 20, factory)).toBe(false); // and a transcript of it is not put on the old take
    expect(await saveWords('nothing-saved', words, 8, factory)).toBe(false);
    expect(await readWords('nothing-saved', 8, factory)).toBeUndefined();
  });
});

describe('what the user is told when the model cannot run', () => {
  it('says the model is missing, or uv is, or just that it failed', () => {
    expect(friendlyError('huggingface_hub.errors.LocalEntryNotFoundError: cannot find the requested files')).toContain('download it');
    expect(friendlyError('', 'spawn uv ENOENT')).toContain('uv');
    expect(friendlyError('', 'boom')).toBe('The answer could not be transcribed (boom).');
  });
});
