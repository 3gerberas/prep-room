import { describe, expect, it } from 'vitest';
import { CHECK_SECONDS, listeningSteps } from '../src/engine/listening';
import type { ListeningAudio } from '../src/content/ielts';

const audio: ListeningAudio = {
  intro: { url: '/a/intro.mp3', seconds: 48.7 },
  parts: [1, 2, 3, 4].map(part => ({ part, url: `/a/part-${part}.mp3`, seconds: 400 + part })),
};

describe('what plays for a Listening choice', () => {
  it('plays the introduction and then the four parts for the whole recording', () => {
    expect(listeningSteps(audio, 0).map(s => s.label)).toEqual(['Introduction', 'Part 1', 'Part 2', 'Part 3', 'Part 4']);
    expect(listeningSteps(audio, 0).map(s => s.url)).toEqual([
      '/a/intro.mp3',
      '/a/part-1.mp3',
      '/a/part-2.mp3',
      '/a/part-3.mp3',
      '/a/part-4.mp3',
    ]);
  });

  it('plays just the chosen part for practice, without the introduction', () => {
    expect(listeningSteps(audio, 3)).toEqual([{ part: 3, url: '/a/part-3.mp3', seconds: 403, label: 'Part 3' }]);
  });

  it('has two minutes to check at the end', () => {
    expect(CHECK_SECONDS).toBe(120);
  });
});
