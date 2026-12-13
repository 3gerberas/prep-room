# Prep Room

A personal practice app for the GRE and IELTS exams, made with React 19, TypeScript and Vite 7. It runs in the browser on your own computer. Progress is saved in the browser (IndexedDB) and stays on your device: there are no accounts and nothing is hosted.

What it does: GRE practice sets, timed sections, full tests and essays; IELTS Listening, Reading, Writing and Speaking practice, full tests, progress charts and Study cards; backups you can download and restore.

## No Test Material Included

This repository ships no books, questions, answers or audio. It comes with `content-sample/`, a small library of our own text, so the app builds, runs and passes its checks out of the box. To practise with real material, put your own legally obtained copies in `content/` in the same format. That folder is ignored by git and stays on your computer.

## Quick Start

You need Node 24 (see `.node-version`) and Python 3 (for the data checks).

```bash
cd app
npm ci
PREP_CONTENT=content-sample npm run dev     # development server on http://127.0.0.1:5180
PREP_CONTENT=content-sample npm run build   # data checks, typecheck, production build
PREP_CONTENT=content-sample npm run preview # serves the build on 5180
```

Without `PREP_CONTENT` the app reads `content/`, which a fresh clone does not have: every command then stops with a "No such file … meta/sources.json" error. On a Mac, `PREP_CONTENT=content-sample app/offline.command` builds and serves the app in one step; turn on Offline Access in Settings and it opens even after the server is closed.

## Tests

From `app/`:

```bash
npm run test:sample   # data checks and unit tests on the sample library
npm run typecheck
npm run lint
npm run format:check
```

These are the checks CI runs. More commands are in [`CONTRIBUTING.md`](CONTRIBUTING.md), and a map of the code is in [`ARCHITECTURE.md`](ARCHITECTURE.md).

## Disclaimer

Prep Room is an independent personal project. It is not affiliated with or endorsed by ETS, Cambridge University Press & Assessment, IDP, the British Council or GregMat. GRE is a registered trademark of ETS. IELTS is a registered trademark of the British Council, IDP: IELTS Australia and Cambridge University Press & Assessment. No copyrighted test material is included in this repository; you are responsible for having the right to use anything you put in `content/`. The app shows raw scores only and gives no official GRE score or IELTS band.

## License

MIT. See [`LICENSE`](LICENSE).
