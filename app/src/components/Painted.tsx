import React, { useLayoutEffect, useRef } from 'react';
import type { KeywordTarget, Region, Span } from '../content/types';
import { keywordSpans, toggleSpan } from '../engine/highlights';
import { paint, regionText, selectedSpan, unpaint } from './paint';

/** What a screen hands a question: the saved highlights, the words to underline, and how to save a change. */
export interface Tools {
  marks: Partial<Record<Region, Span[]>> | undefined;
  targets: KeywordTarget[];
  editable: boolean;
  onHighlight: (region: Region, spans: Span[]) => void;
}

const NONE: Span[] = [];

/**
 * Draws the keyword underline and the user's highlights over rich content, and turns a mouse selection
 * into a highlight. Selecting text that is already highlighted removes the highlight.
 */
export function Painted({ region, tools, children }: { region: Region; tools?: Tools; children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null),
    spans = tools?.marks?.[region] ?? NONE;
  const targetKey = JSON.stringify(tools?.targets ?? []);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    unpaint(el);
    paint(el, keywordSpans(regionText(el), tools!.targets, region), 'span', 'kw');
    paint(el, spans, 'mark', 'user-hl');
  }, [!!tools, targetKey, spans]);
  if (!tools) return <>{children}</>;
  const onPointerDown = () => {
    if (!tools.editable) return;
    document.addEventListener(
      'pointerup',
      () => {
        const el = root.current,
          span = el && selectedSpan(el);
        if (!el || !span) return;
        window.getSelection()?.removeAllRanges();
        tools.onHighlight(region, toggleSpan(spans, span[0], span[1]));
      },
      { once: true },
    );
  };
  return (
    <div className="painted" data-region={region} ref={root} onPointerDown={onPointerDown}>
      {children}
    </div>
  );
}
