import { CHANGED_ELSEWHERE } from './recovery';

/** The sentence under a failed-save banner: what to do first, then what the browser reported, as a sentence of its own. A change made in another tab already has its own full sentence. */
export function saveFailureText(message: string | undefined, advice = 'Keep this tab open and retry.'): string {
  if (message === CHANGED_ELSEWHERE) return message;
  const report = message?.trim();
  return report ? `${advice} The browser reported: ${/[.!?]$/.test(report) ? report : `${report}.`}` : advice;
}
