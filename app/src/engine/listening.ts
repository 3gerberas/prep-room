import type { AudioFile, ListeningAudio } from '../content/ielts';

/** The check time after the last part of a Listening test, as on the computer test. */
export const CHECK_SECONDS = 120;

export interface Step extends AudioFile {
  label: string;
}

/**
 * What plays for a choice of part: the whole recording is the test's introduction and its four parts, one after another (test mode); a part is
 * just that part's recording (practice).
 */
export function listeningSteps(audio: ListeningAudio, part: 0 | 1 | 2 | 3 | 4): Step[] {
  if (part === 0) return [{ ...audio.intro, label: 'Introduction' }, ...audio.parts.map(p => ({ ...p, label: `Part ${p.part}` }))];
  const chosen = audio.parts.find(p => p.part === part);
  return chosen ? [{ ...chosen, label: `Part ${chosen.part}` }] : [];
}
