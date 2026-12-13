import { describe, expect, it } from 'vitest';
import { audioPath, byteRange } from '../src/offline/ieltsAudio';
import { CONTENT, realLibrary } from './realLibrary';

describe('serving the Listening audio', () => {
  it.skipIf(!realLibrary)('names only the known recordings of the two books', () => {
    expect(audioPath(CONTENT, '/ielts-audio/ielts-cambridge-21/test-1/part-1.ogg')).toMatch(
      /content\/ielts-cambridge-21\/audio\/test-1\/part-1\.ogg$/,
    );
    expect(audioPath(CONTENT, '/ielts-audio/ielts-cambridge-19/test-3/part-2.ogg')).toMatch(
      /ielts-cambridge-19\/audio\/test-3\/part-2\.ogg$/,
    ); // book 19 (2026-11-23: it was refused, so the offline update failed on its clips)
    expect(audioPath(CONTENT, '/speaking-audio/ielts-cambridge-19/af_nicole/test-1/p1-1.ogg')).toMatch(
      /ielts-cambridge-19\/speaking-audio\/af_nicole\/test-1\/p1-1\.ogg$/,
    );
    expect(audioPath(CONTENT, '/ielts-audio/ielts-cambridge-20/test-4/intro.ogg?x=1')).toMatch(
      /ielts-cambridge-20\/audio\/test-4\/intro\.ogg$/,
    );
  });

  it.skipIf(!realLibrary)("serves a part's word timing beside its recording, and only that", () => {
    expect(audioPath(CONTENT, '/ielts-audio/ielts-cambridge-21/test-1/part-1.words.json')).toMatch(
      /ielts-cambridge-21\/audio\/test-1\/part-1\.words\.json$/,
    );
    for (const url of [
      '/ielts-audio/ielts-cambridge-21/test-1/intro.words.json',
      '/ielts-audio/ielts-cambridge-21/test-1/part-1.words.json.bak',
      '/ielts-audio/ielts-cambridge-21/test-1/part-5.words.json',
      '/ielts-audio/ielts-cambridge-18/test-1/part-1.words.json',
    ])
      expect(audioPath(CONTENT, url), url).toBeNull();
  });

  it('refuses anything else: other books, other names, paths that leave the folder', () => {
    for (const url of [
      '/ielts-audio/ielts-cambridge-18/test-1/part-1.ogg',
      '/ielts-audio/ielts-cambridge-21/test-5/part-1.ogg',
      '/ielts-audio/ielts-cambridge-21/test-1/part-5.ogg',
      '/ielts-audio/ielts-cambridge-21/test-1/../../book.json',
      '/ielts-audio/ielts-cambridge-21/test-1/part-1.ogg/../../x',
      '/ielts-audio/../package.json',
      '/ielts-audio/ielts-cambridge-21/work/test-1-words.json',
    ])
      expect(audioPath(CONTENT, url), url).toBeNull();
  });

  it.skipIf(!realLibrary)("names the examiner's clips and voice samples, and nothing else under that address", () => {
    expect(audioPath(CONTENT, '/speaking-audio/ielts-cambridge-21/af_nicole/test-1/p1-1.ogg')).toMatch(
      /content\/ielts-cambridge-21\/speaking-audio\/af_nicole\/test-1\/p1-1\.ogg$/,
    );
    expect(audioPath(CONTENT, '/speaking-audio/voices/af_nicole.ogg')).toMatch(/content\/ielts-speaking-voices\/af_nicole\.ogg$/);
    for (const url of [
      '/speaking-audio/ielts-cambridge-18/af_nicole/test-1/p1-1.ogg',
      '/speaking-audio/ielts-cambridge-21/af_nicole/test-9/p1-1.ogg',
      '/speaking-audio/ielts-cambridge-21/af_nicole/test-1/p5.ogg',
      '/speaking-audio/ielts-cambridge-21/../../book.json',
      '/speaking-audio/ielts-cambridge-21/af_nicole/test-1/p1-1.ogg/../../x',
      '/speaking-audio/voices/../../package.json',
      '/speaking-audio/voices/af_nicole.ogg.part',
      '/speaking-audio/ielts-cambridge-21/af_nicole/marks.json',
    ])
      expect(audioPath(CONTENT, url), url).toBeNull();
  });

  it('reads one byte range, as a browser asks when it seeks', () => {
    expect(byteRange('bytes=0-99', 1000)).toEqual({ start: 0, end: 99 });
    expect(byteRange('bytes=900-', 1000)).toEqual({ start: 900, end: 999 });
    expect(byteRange('bytes=-100', 1000)).toEqual({ start: 900, end: 999 });
    expect(byteRange('bytes=500-5000', 1000)).toEqual({ start: 500, end: 999 });
  });

  it('refuses a range it cannot give', () => {
    for (const header of ['bytes=1000-', 'bytes=50-10', 'bytes=-', 'bytes=-0', 'items=0-5', 'bytes=0-5,10-20', undefined])
      expect(byteRange(header, 1000), String(header)).toBeNull();
  });
});
