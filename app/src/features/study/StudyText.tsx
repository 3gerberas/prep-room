import React from 'react';
import type { Mark } from '../../content/study';

/** A line of a study sheet with its inline marks: *italic*, **bold**, ***both***, ~~struck through~~. */
export function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|\*[^*]+\*|~~[^~]+~~)/).map((part, i) =>
        part.startsWith('***') && part.length > 6 ? (
          <strong key={i}>
            <em>{part.slice(3, -3)}</em>
          </strong>
        ) : part.startsWith('**') && part.length > 4 ? (
          <strong key={i}>{part.slice(2, -2)}</strong>
        ) : part.startsWith('~~') && part.length > 4 ? (
          <s key={i}>{part.slice(2, -2)}</s>
        ) : part.startsWith('*') && part.length > 2 ? (
          <em key={i}>{part.slice(1, -1)}</em>
        ) : (
          part
        ),
      )}
    </>
  );
}
/** The plain words of a marked line, for searching. */
export const plain = (text: string) => text.replace(/\*\*|\*|~~/g, '');

/** Pauline Cullen's marked essay text: band colours, her numbered comments, and what she took out or added. */
export function Marks({ marks }: { marks: Mark[] }) {
  return (
    <>
      {marks.map((m, i) =>
        m.kind === 'text' ? (
          m.text
        ) : m.kind === 'said' ? (
          <React.Fragment key={i}>
            <span className="said">
              <Marks marks={m.children} />
            </span>
            <sup>{m.note}</sup>
          </React.Fragment>
        ) : m.kind === 'del' ? (
          <del key={i}>
            <Marks marks={m.children} />
          </del>
        ) : m.kind === 'ins' ? (
          <ins key={i}>
            <Marks marks={m.children} />
          </ins>
        ) : (
          <mark key={i} className={m.kind}>
            <Marks marks={m.children} />
          </mark>
        ),
      )}
    </>
  );
}

export const Tick = ({ known }: { known: boolean }) =>
  known ? (
    <svg
      className="study-tick"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      role="img"
      aria-label="Known"
    >
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  ) : (
    <svg className="study-tick not" viewBox="0 0 24 24" role="img" aria-label="Not yet">
      <circle cx="12" cy="12" r="3.2" fill="currentColor" />
    </svg>
  );
