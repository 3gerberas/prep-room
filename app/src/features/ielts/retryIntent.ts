import type { ScoredSkill } from '../../engine/ieltsProgress';

/** Start Retry on the Progress page asks the IELTS page to begin that part or passage as soon as its sessions have loaded. Read once. */
interface Retry {
  bookId: string;
  test: number;
  skill: ScoredSkill;
  part: number;
}
let wanted: Retry | null = null;
export const wantRetry = (r: Retry) => {
  wanted = r;
};
export const takeRetry = () => {
  const r = wanted;
  wanted = null;
  return r;
};
