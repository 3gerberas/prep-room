import { describe, expect, it } from 'vitest';
import { workersToServe } from '../src/offline/handover';

const OLD = 'old worker, before the handover marker',
  PRIOR_HANDOVER = 'const HANDOVER=true; copy of an earlier build',
  REAL = 'const HANDOVER=false; a real worker',
  NEW = 'const HANDOVER=false; this release';

describe('which bytes each worker address serves', () => {
  const served = workersToServe(
    { 'sw-old.js': OLD, 'sw-prior.js': PRIOR_HANDOVER, 'sw-real.js': REAL, 'sw-now.js': 'stale copy of this release' },
    'sw-now.js',
    NEW,
    'HANDOVER COPY',
  );
  it('gives older workers and earlier handover copies the new handover copy', () => {
    expect(served['sw-old.js']).toBe('HANDOVER COPY');
    expect(served['sw-prior.js']).toBe('HANDOVER COPY');
  });
  it("leaves a real worker of this generation exactly as it was, so updates stay the user's choice", () => {
    expect(served['sw-real.js']).toBe(REAL);
  });
  it("serves this release's own worker as the real one", () => {
    expect(served['sw-now.js']).toBe(NEW);
  });
  it("adds this release's worker even when the archive does not list it yet", () => {
    expect(workersToServe({}, 'sw-new.js', NEW, 'HANDOVER COPY')).toEqual({ 'sw-new.js': NEW });
  });
});
