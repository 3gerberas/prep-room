import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { contentFolder } from '../src/offline/contentFolder';

/** The repository root, and the library folder the build and the tests read (`PREP_CONTENT`, `content` unless set). */
export const root = resolve(__dirname, '..', '..');
export const CONTENT = contentFolder(root);
/** A file of the library folder, from its path inside it. */
export const contentFile = (path: string) => resolve(CONTENT, path);
/** True when the real library is there (GregMat's tests and the Cambridge IELTS books). A test of the real books' facts is skipped without it, as on the sample library (`npm run test:sample`). */
export const realLibrary = existsSync(contentFile('data/tests.json')) && existsSync(contentFile('ielts-cambridge-21/book.json'));
/**
 * Test files that read the real library throughout (GregMat's tests, the ETS books, a Cambridge book or the user's study sheets), as facts or as fixtures,
 * so the sample run (`vitest.sample.config.ts`) leaves them out; a file with only some such tests marks them `it.skipIf(!realLibrary)` instead.
 */
export const realLibraryFiles = [
  'adaptive',
  'backup',
  'content-upgrades',
  'delete-session',
  'ets-quant',
  'fixed-exam',
  'highlights',
  'ielts-book-19',
  'ielts-books',
  'ielts-listening-data',
  'ielts-listening-grading',
  'ielts-progress',
  'practice-sets',
  'progress',
  'quiz-letters-source-version',
  'set-titles',
  'speaking-store',
  'study-packs',
  'sync',
  'untimed',
].map(name => `tests/${name}.test.ts`);
