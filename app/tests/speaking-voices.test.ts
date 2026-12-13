import { describe, expect, it } from 'vitest';
import { clipFor, clipUrl, recordedVoices, resolveVoice, sampleUrl } from '../src/engine/speaking';
import type { SpeakingAudio, SpeakingVoice } from '../src/content/ielts';

const voice = (id: string): SpeakingVoice => ({ id, name: id, accent: 'American', gender: 'female' });
const audio = (ids: string[], cards: Record<number, string[]> = { 1: ['p1-1', 'p2'] }): SpeakingAudio => ({
  default: 'af_nicole',
  voices: ids.map(voice),
  cards,
});

describe('the examiner voices', () => {
  it("lists the recorded voices of all the books once each, in the first book's order", () => {
    const books = [{ speakingAudio: audio(['af_nicole', 'bf_emma']) }, { speakingAudio: audio(['bf_emma', 'am_adam']) }];
    expect(recordedVoices(books).map(v => v.id)).toEqual(['af_nicole', 'bf_emma', 'am_adam']);
    expect(recordedVoices([])).toEqual([]);
  });

  it('reads a saved choice: nothing saved or a gone voice means the default recorded voice', () => {
    const recorded = ['af_nicole', 'bf_emma'].map(voice);
    expect(resolveVoice('', recorded, 'af_nicole')).toEqual({ recorded: 'af_nicole' });
    expect(resolveVoice('rec:bf_emma', recorded, 'af_nicole')).toEqual({ recorded: 'bf_emma' });
    expect(resolveVoice('rec:gone_voice', recorded, 'af_nicole')).toEqual({ recorded: 'af_nicole' });
    expect(resolveVoice('', recorded, 'not_a_voice')).toEqual({ recorded: 'af_nicole' }); // the first one, when the default is missing
  });

  it('keeps a browser voice the user chose, and uses the browser when there are no recordings', () => {
    expect(resolveVoice('com.apple.voice.compact.en-GB.Daniel', [voice('af_nicole')], 'af_nicole')).toEqual({
      browser: 'com.apple.voice.compact.en-GB.Daniel',
    });
    expect(resolveVoice('', [], 'af_nicole')).toEqual({});
    expect(resolveVoice('rec:af_nicole', [], 'af_nicole')).toEqual({});
  });

  it('names a clip only for a voice and card the book has', () => {
    const book = { id: 'ielts-cambridge-21', speakingAudio: audio(['af_nicole']) };
    expect(clipFor(book, 'af_nicole', 1, 'p1-1')).toBe('/speaking-audio/ielts-cambridge-21/af_nicole/test-1/p1-1.ogg');
    expect(clipFor(book, 'af_nicole', 1, 'p3-1-1')).toBeUndefined(); // no clip for that card: the browser's voice reads it
    expect(clipFor(book, 'af_nicole', 2, 'p1-1')).toBeUndefined();
    expect(clipFor(book, 'bf_emma', 1, 'p1-1')).toBeUndefined();
    expect(clipFor(book, undefined, 1, 'p1-1')).toBeUndefined();
  });

  it('serves clips and samples under fixed addresses', () => {
    expect(clipUrl('ielts-cambridge-20', 'bm_george', 4, 'p3-2-1')).toBe('/speaking-audio/ielts-cambridge-20/bm_george/test-4/p3-2-1.ogg');
    expect(sampleUrl('af_nicole')).toBe('/speaking-audio/voices/af_nicole.ogg');
  });
});
