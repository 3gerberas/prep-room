import { describe, expect, it } from 'vitest';
import { savedName, fromThisComputer, SAVE_PREFIX } from '../src/offline/speakingStore';
import { cardLabel, extensionOf, recordingName, recordingNote } from '../src/engine/speakingExport';
import { speakingCards } from '../src/engine/speaking';
import { ieltsBooks } from '../src/content/ielts';

const book = ieltsBooks.find(b => b.id === 'ielts-cambridge-21')!,
  test = book.speakingTests[1],
  cards = speakingCards(test);
const take = { type: 'audio/webm;codecs=opus', seconds: 18.4, createdAt: '2026-11-24T18:30:12.345Z' };

describe('what the launcher accepts as a saved recording', () => {
  it('takes a plain audio or note name and nothing else', () => {
    expect(savedName(`${SAVE_PREFIX}IELTS-21-Test-1-Part-1-Question-2-Practice-20261124-183012.webm`)).toBe(
      'IELTS-21-Test-1-Part-1-Question-2-Practice-20261124-183012.webm',
    );
    expect(savedName(`${SAVE_PREFIX}a.json?x=1`)).toBe('a.json');
    for (const bad of [
      '/speaking-save/',
      '/speaking-save/../x.webm',
      '/speaking-save/%2e%2e%2fx.webm',
      '/speaking-save/a/b.webm',
      '/speaking-save/x.exe',
      '/speaking-save/.hidden.webm',
      '/speaking-save/a..webm',
      '/other/a.webm',
      `/speaking-save/${'a'.repeat(200)}.webm`,
    ])
      expect(savedName(bad), bad).toBeNull();
  });
  it("accepts a request only from this computer's own page", () => {
    const make = (host: string, remote: string, site?: string) =>
      ({ headers: { host, ...(site ? { 'sec-fetch-site': site } : {}) }, socket: { remoteAddress: remote } }) as never;
    expect(fromThisComputer(make('127.0.0.1:5173', '127.0.0.1', 'same-origin'))).toBe(true);
    expect(fromThisComputer(make('localhost:5173', '::1'))).toBe(true);
    expect(fromThisComputer(make('127.0.0.1:5173', '127.0.0.1', 'cross-site'))).toBe(false);
    expect(fromThisComputer(make('192.168.1.5:5443', '192.168.1.20', 'same-origin'))).toBe(false);
    expect(fromThisComputer(make('example.com', '127.0.0.1'))).toBe(false);
  });
});

describe('the name and note of a saved recording', () => {
  it('names the test, part, question, mode and time, so a second take never replaces the first', () => {
    const q2 = cards.find(c => c.id === 'p1-2')!;
    expect(recordingName(book.label, 1, q2, cards, false, take, 'webm')).toBe(
      'IELTS-21-Test-1-Part-1-Question-2-Practice-20261124-183012.webm',
    );
    expect(
      recordingName(
        book.label,
        1,
        cards.find(c => c.id === 'p2')!,
        cards,
        true,
        take,
        'm4a',
      ),
    ).toBe('IELTS-21-Test-1-Part-2-Cue-Card-Timed-20261124-183012.m4a');
  });
  it('counts Part 3 questions across its topics, as the Your Answers page does', () => {
    const part3 = cards.filter(c => c.part === 3);
    expect(cardLabel(part3[0], cards)).toBe('Part 3, Question 1');
    expect(cardLabel(part3[part3.length - 1], cards)).toBe(`Part 3, Question ${part3.length}`);
    expect(new Set(part3.map(c => recordingName(book.label, 1, c, cards, false, take, 'webm'))).size).toBe(part3.length);
  });
  it('picks the extension the browser recorded in', () => {
    expect(extensionOf('audio/webm;codecs=opus')).toBe('webm');
    expect(extensionOf('audio/mp4')).toBe('m4a');
    expect(extensionOf('audio/ogg;codecs=opus')).toBe('ogg');
    expect(extensionOf('')).toBe('webm');
  });
  it('carries the question the examiner reads, the whole cue card for Part 2', () => {
    const note = recordingNote(
      book.label,
      1,
      cards.find(c => c.id === 'p2')!,
      cards,
      false,
      take,
      'x.webm',
    );
    expect(note).toMatchObject({
      book: 'Cambridge IELTS 21',
      test: 1,
      mode: 'Practice',
      part: 2,
      label: 'Part 2, Cue Card',
      seconds: 18.4,
      recordedAt: take.createdAt,
      audio: 'x.webm',
    });
    expect(note.question).toContain('You should say:');
  });
});
