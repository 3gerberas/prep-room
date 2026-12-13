import type { Library, Region, Span, Highlights } from '../content/types';
import type { Tools } from './Painted';

/** The practice tools for one question: its saved highlights, its keyword underline, and where a change goes. */
export function toolsFor(
  data: Library,
  questionId: string,
  marks: Highlights[string] | undefined,
  editable: boolean,
  onHighlight: (region: Region, spans: Span[]) => void,
): Tools {
  return { marks, targets: data.keywords[questionId]?.targets ?? [], editable, onHighlight };
}
