import { sectionName } from './library';
import { displayTitle, setTitle } from './labels';
import { sourceLabel } from './sources';
import { sectionTitle } from './titles';
import type { Library } from './types';
import type { Drill } from '../engine/progress';

/** The name shown for a saved set. Sets with an origin are named from current labels; older sets patch their stored text. */
export function drillTitle(drill: Pick<Drill, 'title' | 'plan' | 'origin'>, library: Library): string {
  const { origin, plan } = drill;
  if (origin?.kind === 'random' && plan) {
    const prefix = origin.choice === 'gregmat' ? '' : `${origin.choice ? sourceLabel(library, origin.choice) : 'All Sources'} · `;
    return prefix + setTitle(plan);
  }
  const s = origin?.kind === 'section' && origin.sectionId ? library.sections[origin.sectionId] : undefined;
  if (s)
    return `${s.kind === 'practice_set' ? s.title : `${sectionTitle(library, s)} · ${sectionName(s)}`}${origin?.shuffled ? ' (Shuffled)' : ''}`;
  return displayTitle(drill.title);
}
