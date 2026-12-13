import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

/** The library folder: `PREP_CONTENT`, a path from the repository root; `content` (the real library) unless set, `content-sample` for the small library of our own. */
export const contentFolder = (root: string) => resolve(root, process.env.PREP_CONTENT || 'content');
/** The IELTS books of a library folder: every `ielts-*` folder with a `book.json`, newest name first (Cambridge 21, 20, 19). */
export const ieltsBookIds = (content: string) =>
  readdirSync(content, { withFileTypes: true })
    .filter(d => d.isDirectory() && /^ielts-[a-z0-9-]+$/.test(d.name) && readdirSync(resolve(content, d.name)).includes('book.json'))
    .map(d => d.name)
    .sort()
    .reverse();
