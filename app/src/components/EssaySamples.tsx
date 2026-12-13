import React, { useState } from 'react';
import { library } from '../content/library';
import { Rich } from './Question';
import { Toggle } from './Toggle';

/** The book's scored sample essays for a prompt, with the readers' comments; nothing is shown for a prompt that has none. */
export function EssaySamples({ promptId }: { promptId?: string }) {
  const samples = (promptId && library.writingSamples[promptId]) || [],
    [score, setScore] = useState(samples[0]?.score ?? 6);
  if (!samples.length) return null;
  const sample = samples.find(s => s.score === score) ?? samples[0];
  return (
    <section className="samples" aria-label="The book's sample essays">
      <h3>Compare With the Book&rsquo;s Sample Essays</h3>
      <p className="hint">Six essays the book scored from 6 (best) to 1, with the readers&rsquo; comments. The app does not score yours.</p>
      <Toggle
        compact
        label="Sample"
        value={String(sample.score)}
        onChange={v => setScore(Number(v))}
        options={samples.map(s => [String(s.score), `Score ${s.score}`] as const)}
      />
      <h4>Sample Essay, Score {sample.score}</h4>
      <Rich content={sample.response} />
      <h4>Readers&rsquo; Comments</h4>
      <Rich content={sample.readerCommentary} />
    </section>
  );
}
