# Contributing

How to set up, run and check Prep Room. [`ARCHITECTURE.md`](ARCHITECTURE.md) is the map of the code and data.

## Setup

- Node 24 (see `.node-version`) and npm. The launchers and `scripts/test-prod.sh` warn when another version is found (`app/scripts/use-node.sh`).
- Python 3 for the data checks in `tools/data/` (standard library only). A few data builders need extra packages and run through `uv` (named in each script's docstring).

```bash
cd app
npm ci
```

Turn on the pre-commit guard once per clone, from the repository root:

```bash
git config core.hooksPath tools/git-hooks
git config blame.ignoreRevsFile .git-blame-ignore-revs   # optional: git blame skips the one-time reformat
```

## The Library

The app reads its questions from `content/` (ignored by git) unless `PREP_CONTENT` names another folder, a path from the repository root. The repository ships `content-sample/`, a small library of our own text: set `PREP_CONTENT=content-sample` to build, serve and test without any test material.

## Folders

- `app/`: the app (`src/`, unit and browser tests in `tests/`, `public/`, `scripts/`, the launchers)
- `content-sample/`: the sample library (in git)
- `content/`: your own library (local only, never in git)
- `tools/data/`: importers, builders and the data checks; `tools/git-hooks/`: the pre-commit guard

## Commands (from `app/`)

| Command | What it does |
|---|---|
| `npm run dev` | Development server on 5180 |
| `npm run build` | Data checks, typecheck, then the production build |
| `npm run preview` | Serves the build on 5180 |
| `npm run typecheck` | TypeScript check |
| `npm run test:sample` | Data checks and unit tests on `content-sample/` (what CI runs) |
| `npm test` | All unit tests (Vitest); needs a full library in `content/` (use `test:sample` otherwise) |
| `npm run lint` | ESLint (0 errors required; warnings allowed) |
| `npm run format` | Prettier on the code (CSS and JSON are left alone); `format:check` only checks |
| `npm run validate:data` | The data checks alone |
| `npm run test:quick` | Core browser tests on a production build |
| `npm run test:browser` | The whole browser suite in Chromium on a production build |
| `npm run test:browser:firefox` | The same in Firefox |

Add `PREP_CONTENT=content-sample` in front of a command to run it on the sample library. The browser tests (Playwright) build into a scratch folder and serve it on 5190 (`scripts/test-prod.sh`); most of them still need a full library, so CI does not run them.

Launchers: `offline.command` (build and serve on 5180; then turn on Offline Access in Settings; on a fresh clone, start it as `PREP_CONTENT=content-sample ./offline.command`), `start.command` (development server), `mockups.command` (design mockups on 5181; the mockups themselves are not in the repository).

## Checks

- A small UI change: the typecheck and the browser spec for that screen.
- A change to data or logic: the typecheck, its unit tests and the specs of the screens it feeds.
- A big change across screens: the whole browser suite.
- Every feature gets unit tests, plus a browser test when it changes a screen. UI work is checked at 1280, 820 and 540 px wide with no sideways scrolling.
- A unit test that needs the full library is marked `it.skipIf(!realLibrary)` (`tests/realLibrary.ts`), so `npm run test:sample` and CI pass without it.

## Git

- Never commit test material: books, questions, answers or audio. `.gitignore` and the pre-commit guard keep out `content/`, audio and PDF files, keys and certificates, saved progress, recordings and any file over 5 MB.
- One commit per piece of work, with a clear message. Run `npm run format` first.
- CI (`.github/workflows/ci.yml`) runs the typecheck, lint, the format check and `test:sample` on every push and pull request.

## Ports

- 5180: the app (`npm run dev`, `npm run preview`, `offline.command`; another port with `GRE_PORT=<port>`)
- 5181: the mockups launcher
- 5190: scratch production builds for the browser tests (`AUDIT_PORT` to change it)
- 5443: an optional https server for a phone on the same Wi-Fi, part of `offline.command`; off unless started with `GRE_PHONE=1`
