import { describe, expect, it } from 'vitest';
import { saveFailureText } from '../src/storage/saveFailure';
import { CHANGED_ELSEWHERE } from '../src/storage/recovery';

describe('the sentence under a failed-save banner', () => {
  it('gives the advice first and the browser report as a sentence of its own', () => {
    expect(saveFailureText('IDBTransaction will abort due to uncaught exception in an event handler')).toBe(
      'Keep this tab open and retry. The browser reported: IDBTransaction will abort due to uncaught exception in an event handler.',
    );
  });
  it('does not double a full stop the report already has', () => {
    expect(saveFailureText('The disk is full.', 'Keep this tab open.')).toBe('Keep this tab open. The browser reported: The disk is full.');
  });
  it('says only the advice when the browser reported nothing', () => {
    expect(saveFailureText(undefined)).toBe('Keep this tab open and retry.');
    expect(saveFailureText('  ')).toBe('Keep this tab open and retry.');
  });
  it('leaves the changed-in-another-tab sentence as it is, with no advice to keep the tab open', () => {
    expect(saveFailureText(CHANGED_ELSEWHERE)).toBe(CHANGED_ELSEWHERE);
  });
});
