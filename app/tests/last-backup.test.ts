import { describe, expect, it } from 'vitest';
import { lastBackupLine } from '../src/engine/lastBackup';

describe('the last backup line', () => {
  const now = new Date(2026, 10, 26, 9, 0);
  const at = (day: number, hour = 23) => lastBackupLine(new Date(2026, 10, day, hour, 0).toISOString(), now);
  it('says when there has been none', () => expect(lastBackupLine('', now)).toBe('No backup downloaded from this browser yet.'));
  it('counts calendar days, not 24-hour blocks', () => {
    expect(at(26, 8)).toMatch(/^Last backup downloaded: .*\(today\)\.$/);
    expect(at(25)).toContain('(yesterday)');
    expect(at(19)).toContain('(7 days ago)');
  });
  it('gives the date with its year', () => expect(at(19)).toContain('2026'));
});
