import { configDefaults, mergeConfig } from 'vitest/config';
import base from './vite.config';
import { realLibraryFiles } from './tests/realLibrary';

/** The unit tests on the sample library (`npm run test:sample`, which sets PREP_CONTENT=content-sample): the files that need the real library are left out. */
export default mergeConfig(base, { test: { exclude: [...configDefaults.exclude, ...realLibraryFiles] } });
