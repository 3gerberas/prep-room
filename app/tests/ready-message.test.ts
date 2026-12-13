import { describe, expect, it } from 'vitest';
import { readyMessage } from '../src/offline/readyMessage';

describe('the offline status line', () => {
  it('says the download is ready when nothing failed', () => {
    expect(readyMessage(751, '')).toBe('Offline download ready: 751 app files, including all diagrams. Videos still need Internet.');
  });
  it('keeps a failed update visible when the old app reports ready', () => {
    const failure = 'Update download failed; your previous cache is preserved.';
    expect(readyMessage(751, failure)).toBe(failure);
  });
});
