import { wordCount } from './exam';

/**
 * A practice essay: one prompt and what the user wrote. The prompt text is kept inside the record, so an essay never loses its prompt
 * when the library changes, and so an essay on the user's own prompt has the same shape as one on a built-in prompt.
 */
export type EssayTask = 'issue' | 'argument';
export interface Essay {
  schemaVersion: 1;
  id: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  /** The built-in prompt this essay answers, or null for a prompt the user pasted. */
  promptId: string | null;
  task: EssayTask;
  /** Where the prompt comes from, in words: "GregMat Practice Test 1", "ETS Official Guide Test 2", "My Own Prompt". */
  origin: string;
  promptText: string;
  text: string;
  status: 'writing' | 'finished';
  /** Seconds a timed essay gets (30 minutes in the real test); null when untimed. */
  durationSeconds: number | null;
  /** Wall-clock times in milliseconds, so a reload does not restart the clock. Null when untimed. */
  startedAt: number | null;
  deadline: number | null;
  finishedAt?: string;
}
export type EssayAction = { type: 'write'; text: string } | { type: 'finish' } | { type: 'expire' };

export const ESSAY_SECONDS = 1800;
export const MAX_ESSAY_CHARACTERS = 100_000;
export const MAX_PROMPT_CHARACTERS = 5_000;

export interface NewEssay {
  id: string;
  promptId: string | null;
  task: EssayTask;
  origin: string;
  promptText: string;
  timed: boolean;
}

export function createEssay(input: NewEssay, now = Date.now()): Essay {
  const at = new Date(now).toISOString();
  return {
    schemaVersion: 1,
    id: input.id,
    revision: 0,
    createdAt: at,
    updatedAt: at,
    promptId: input.promptId,
    task: input.task,
    origin: input.origin,
    promptText: input.promptText.trim().slice(0, MAX_PROMPT_CHARACTERS),
    text: '',
    status: 'writing',
    durationSeconds: input.timed ? ESSAY_SECONDS : null,
    startedAt: input.timed ? now : null,
    deadline: input.timed ? now + ESSAY_SECONDS * 1000 : null,
  };
}

export const isTimed = (essay: Essay) => essay.deadline !== null;
export const remainingSeconds = (essay: Essay, now = Date.now()) =>
  essay.deadline === null ? null : Math.max(0, Math.ceil((essay.deadline - now) / 1000));
export const isExpired = (essay: Essay, now = Date.now()) => essay.status === 'writing' && essay.deadline !== null && now >= essay.deadline;
/** Words are counted the same way as in a full test. */
export const essayWords = (essay: Pick<Essay, 'text'>) => wordCount(essay.text);

/** The next saved state. A finished essay is locked: nothing but a no-op comes back. */
export function transitionEssay(essay: Essay, action: EssayAction, now = Date.now()): Essay {
  if (essay.status === 'finished') return essay;
  const at = new Date(now).toISOString();
  if (action.type === 'write') {
    if (isExpired(essay, now)) return transitionEssay(essay, { type: 'expire' }, now);
    return { ...essay, text: action.text.slice(0, MAX_ESSAY_CHARACTERS), updatedAt: at, revision: essay.revision + 1 };
  }
  return { ...essay, status: 'finished', finishedAt: at, updatedAt: at, revision: essay.revision + 1 };
}

export function isEssay(value: unknown): value is Essay {
  const e = value as Essay;
  const text = (v: unknown, max: number) => typeof v === 'string' && v.length <= max;
  return (
    !!e &&
    typeof e === 'object' &&
    e.schemaVersion === 1 &&
    text(e.id, 500) &&
    e.id.length > 0 &&
    Number.isSafeInteger(e.revision) &&
    e.revision >= 0 &&
    text(e.createdAt, 64) &&
    text(e.updatedAt, 64) &&
    (e.promptId === null || text(e.promptId, 500)) &&
    (e.task === 'issue' || e.task === 'argument') &&
    text(e.origin, 200) &&
    text(e.promptText, MAX_PROMPT_CHARACTERS) &&
    e.promptText.trim().length > 0 &&
    text(e.text, MAX_ESSAY_CHARACTERS) &&
    (e.status === 'writing' || e.status === 'finished') &&
    (e.durationSeconds === null
      ? e.startedAt === null && e.deadline === null
      : Number.isFinite(e.durationSeconds) &&
        e.durationSeconds > 0 &&
        e.durationSeconds <= 21600 &&
        Number.isFinite(e.startedAt) &&
        Number.isFinite(e.deadline)) &&
    (e.finishedAt === undefined || text(e.finishedAt, 64))
  );
}

/** What to paste into Claude: the prompt first, then the essay, in plain text. */
export const essayForCopy = (essay: Essay, withPrompt: boolean) => {
  const task = essay.task === 'issue' ? 'Analyze an Issue' : 'Analyze an Argument';
  return withPrompt ? `GRE Analytical Writing, ${task}\n\nPrompt:\n${essay.promptText}\n\nMy essay:\n${essay.text}\n` : essay.text;
};

/** A short name for lists: the origin and the task. */
export const essayTitle = (essay: Essay) => `${essay.origin} · ${essay.task === 'issue' ? 'Issue Essay' : 'Argument Essay'}`;
