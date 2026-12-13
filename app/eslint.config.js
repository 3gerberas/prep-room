import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig([
  globalIgnores([
    'node_modules/',
    'dist/',
    'test-results/',
    'playwright-report/',
    '.npm-cache/',
    '.offline-workers/',
    'mockups/',
    'public/',
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  { files: ['src/**'], languageOptions: { globals: globals.browser } },
  { files: ['src/offline/worker.ts'], languageOptions: { globals: globals.serviceworker } },
  { files: ['*.{js,ts}', 'scripts/**', 'tests/**'], languageOptions: { globals: globals.node } },
  { files: ['tests/browser/**'], languageOptions: { globals: { ...globals.node, ...globals.browser } } }, // page.evaluate callbacks run in the page
  {
    rules: {
      // A leading underscore marks a value left out on purpose (`const { paths: _paths, ...rest } = x`). Unused imports and
      // values are dead code, not faults: warnings, so they show without blocking.
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
      // The raw library JSON is assembled untyped on purpose (src/content), and tests stub browser objects: warnings.
      '@typescript-eslint/no-explicit-any': 'warn',
      // The app does not use the React Compiler. These rules flag what it could not optimise: reading a ref during render to
      // keep the latest value (keyboard handlers read the card's state from refs on purpose), Date.now() in render for a
      // clock's starting point, setState in an effect, and writing to a ref passed in as a prop. They are legal React 19
      // and the app relies on them, so they are warnings, not errors. rules-of-hooks and the rest stay errors.
      'react-hooks/refs': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/use-memo': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
    },
  },
]);
