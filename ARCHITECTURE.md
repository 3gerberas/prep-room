# Architecture

A map of where things live in Prep Room and how they connect. Update it in the same change as any change to the folders, the data flow or the app structure.

Prep Room is a GRE and IELTS practice app. The GRE side has a practice library, full tests and Writing; the IELTS side has all four skills, a Full Test, Progress, Band Descriptors and Study. Internal names keep an older `gre-studio-` prefix (the IndexedDB databases, the backup format, the offline cache) so saved work and old backups keep loading. Never rename them.

## Folders

```text
app/                 the app: src/, tests/, public/, scripts/, the launchers (offline.command, start.command, mockups.command)
content/             your own library (ignored by git, never published); same layout as content-sample/
content-sample/      a small library of our own text (in git):
  meta/              sources.json (sources, labels, order, kind: Tests or Quizzes), questions.json (built),
                     tags, difficulty, topics, keywords, writing-prompts.json, compatible-versions.json
  sample-test/       a GRE source with a whole fixed test: data/ (the seven JSON files), test-definition.json, writing-samples.json
  sample-sets/       a GRE source of question sets: data/, assets/
  ielts-sample/      an IELTS book: book.json, reading/, writing/ (with figures/), speaking/
  ielts-study/       Study sheets: writing/task-1/, writing/task-2/
tools/data/          data checks, builders and importers (Python, plus one Node script)
tools/git-hooks/     the pre-commit guard (git config core.hooksPath tools/git-hooks)
```

## Data Flow

- The library folder is `content/` unless `PREP_CONTENT` names another (a path from the repository root, such as `content-sample`). The app and its server find it through `app/src/offline/contentFolder.ts`, the data tools through `tools/data/paths.py`.
- A GRE source is a folder with seven JSON files in `data/` (tests, sections, questions, passages, answers, explanations, assets). `app/src/content/assemble.ts`, run by a Vite plugin in `app/vite.config.ts`, reads them and `meta/` at build time and produces one virtual module with tests, sections, questions, passages, answers, explanations, assets, tags and writing prompts. The app imports it only through `content/library.ts`; it never reads the JSON files at run time.
- Sources are defined in `meta/sources.json`. `content/sources.ts` and `content/choices.ts` turn it into the source list, section filters and labels.
- Question facts that are not content (difficulty, topic, tags, keywords) live in one built file, `meta/questions.json`, made by `tools/data/build_question_meta.py`. Never edit it by hand; `validate_meta.py` fails if it is stale.
- An IELTS book is every `ielts-*` folder with a `book.json`, newest first. The `virtual:ielts-books` plugin in `vite.config.ts` reads them (and turns each Writing or map picture into an asset URL); `content/ielts.ts` reads that module.
- Study's sheets are read by the `virtual:ielts-study` plugin and loaded only when Study opens (`content/study.ts`).
- The Band Descriptors data is a JSON file in the library folder (`content/ielts-band-descriptors.json`, with a sample in `content-sample/`), read through `content/bandDescriptors.ts`.
- Build output: the GRE library and the IELTS books are files of their own, preloaded beside the app script (`dataChunks` in `vite.config.ts`).

## Sessions and Versions

- Saved work is local, in IndexedDB (`storage/`): attempts (sections), exams (full tests), drills (practice sets and retries), essays, IELTS sessions and Study card progress. Responses are keyed by position id.
- Every save goes through `saveGuarded` and `judgeWrite` (`storage/recovery.ts`): a tab holds the revision of each record it loaded or saved, and a save is refused when another tab has changed, finished or deleted the record since.
- Each source has a version, the hash of its seven data files. A saved session opens only while its version is current or listed in `compatible-versions.json`; otherwise it stays saved but cannot be reopened.
- Titles of practice sets are built when shown (`content/drillTitle.ts`, `sectionLabel.ts`), not stored.
- Backups export and import every record family (`engine/backup.ts`, `storage/backups.ts`).

## App Structure (`app/src`)

- `main.tsx`: the shell and the views, chosen by the URL hash: the GRE page (`#library` or none), a running full test or timed section (`#exam=<id>`), My Sessions (`#sessions`), Progress (`#progress`, `#retry`), Settings (`#settings`), IELTS (`#ielts`, `#ielts=<session id>`, `#ielts=full:<id>`), Band Descriptors (`#ielts-bands`) and Study (`#ielts-study`).
- `routing.ts`: numbers every route in the browser history so an undone Back steps forward exactly; use `pushRoute`, never `history.pushState`. The unsaved-work guards it obeys are in `storage/activity.ts`.
- `features/library`: the GRE page. `PracticeLibrary` (the page), `LibraryNav` (source kinds, sources, area tabs, the Pick a Set / Random Mix switch), `SetupPanel` (random mix), `OriginalSections` (one board for every whole test: test buttons grouped by set from `content/testSets.ts`, a Practice choice of Full Test or One Section, the section tiles in `features/dashboard/RouteBoard.tsx`, timing, then Start in a fixed bar) and `CollectionPractice` (lists with a Start on every row, for sources without whole tests).
- `features/practice`, `exam`, `sessions`, `progress`: question screens, timed tests and full tests, the session list, performance, retries, backups and settings.
- Full tests (`engine/exam.ts`, `features/exam`): an adaptive test has one essay and four sections, its second sections routed by the first section's score (`engine/routing.ts`, this app's own rule). A fixed test is a book's own test with its own times; its definition, score table and sample essays are named under `extras` in `sources.json`, outside the seven hashed files. `engine/bookScore.ts` turns raw counts into the book's printed scaled scores, where a library provides them.
- Writing (`engine/essays.ts`, `storage/essays.ts`, `features/writing`): a practice essay is one saved record with its own prompt text, opened at `#essay=<id>`. `components/EssaySamples.tsx` shows sample essays.
- Calculator (`features/exam/Calculator.tsx`, `engine/calculator.ts`, `engine/calculatorKeys.ts`): `calculate` is the arithmetic parser (no `eval`) and `pressKey` what each key does to the calculator's state, as plain functions so every key is unit tested. It follows the layout of the on-screen calculator of the computer-delivered test.
- `engine/`: grading, pools and set building, timing, retries, backups, versions, sync rules, Study scheduling. Pure logic, unit tested.
- `storage/`: IndexedDB access, save queues, the activity tracker, remembered choices (`remembered.ts`, wrapped `localStorage`).
- `components/`: the question desk (`QuestionDesk.tsx`), `FocusBar`, `Toggle`, `SaveBadge`, `StatusBadge`, `TimerClock`, `MatchPick` (the drop-down), `MatchingInputs`, `SynonymPairs`, and figures (`capturedHtml.ts` puts each figure in a frame that opens `FigureZoom.tsx`; `figureCenter.ts` centres a drawing; `mathFit.ts` turns a too-wide formula into a block).
- `styles/`: `tokens.css` (colours, spacing, radii, fonts) and one stylesheet per area.

## Progress and Performance

`engine/performance.ts` holds the sums (`tally`, `weekly`, `calendar`, `topicTallies`); `features/progress/PerformanceCharts.tsx` draws them by hand from the design tokens, with exact figures under Show Numbers. IELTS Progress is `engine/ieltsProgress.ts` and `features/progress/IeltsProgress.tsx`, raw scores only. Progress and Settings are one `ProgressHub` with a `page` prop.

## Offline Access and Updates

`offline/build.ts` writes, at build time, a service worker per release (`sw-<version>.js`) and `offline-inventory.json` (release, file hashes, the session versions it can open). The worker copies unchanged files from the previous cache and downloads only the rest. `offline/OfflinePanel.tsx` has the Offline Access and Updates tabs in Settings; `offline/useUpdateAvailable.ts` shows the sidebar's Update App button when the server has a newer release. Listening audio and all but the default examiner voice stay out of the offline copy.

`offline.command` can also serve the build over https to a phone on the same Wi-Fi (port 5443, off unless started with `GRE_PHONE=1`; a private certificate in `app/.phone-cert/`, never in git). Its gzip step in `vite.config.ts` uses `offline/staticFiles.ts`.

## Sync

Sync keeps a copy of every record in a file on the computer that runs the server, for your own devices only. `engine/sync.ts` holds the merge rules (a finished copy beats an unfinished one, then the higher revision, then the later edit; deletions leave markers). `offline/syncHub.ts` adds `POST /sync` and `GET /sync/pairing` to the dev and preview servers and merges with `app/.sync/progress.json` (never in git). `storage/syncStore.ts` and `storage/sync.ts` are the browser side; the screen is `features/progress/SyncCard.tsx`. A device syncs only after it is paired with a code.

## IELTS

- Data: one folder per book, `<library>/ielts-<book>/`: `book.json`, `reading/`, `listening/`, `writing/` (with `figures/`), `speaking/`, `audio/` (the Listening parts as Opus, `parts.json`, word timings) and `speaking-audio/` (examiner clips). Checked by `tools/data/validate_ielts.py` in the build.
- The IELTS page (`features/ielts/IeltsHub.tsx`, `styles/ielts.css`): a grid of tests and skills, its setup and Start bar, and the Study and Band Descriptors tiles. Each row starts with that test's Full Test (`engine/ieltsSitting.ts`, `features/ielts/FullTest.tsx`): Listening, Reading and Writing back to back, each an ordinary session.
- Sessions: the record family `ielts` (`engine/ieltsSessions.ts`, `storage/ieltsSessions.ts` through `storage/recordQueue.ts`), in backups, sync and My Sessions. A session is `skill` `reading`, `listening` or `writing`, `part` 0 for the whole test.
- Reading: `features/ielts/IeltsReading.tsx` (passage left, question groups right, Mark for Review, Submit, review; results in `ReadingResults.tsx`). Question groups render in `QuestionGroup.tsx`, one component per kind; `engine/ielts.ts` grades them against the key's accepted variants and word limits. The highlighter is `useHighlighter.ts` with `engine/highlights.ts`, drawn with `CSS.highlights`.
- Listening: a Reading-shaped test (parts without text, plus an audioscript). `IeltsListening.tsx` wraps `IeltsReading.tsx` through `ListeningHooks`; `ListeningPane.tsx` holds the player and the audioscript; `engine/listening.ts` decides what plays and the check time. The review underlines the word being said from a part's word timings (`engine/listeningWords.ts`). Audio is served from the computer by `offline/ieltsAudio.ts` with byte ranges, never put in the build.
- Writing: `features/ielts/IeltsWriting.tsx`, a session with `skill: 'writing'` and `essays`; after finishing it shows the book's sample answer where the library has one. No score.
- Speaking: `engine/speaking.ts` turns a test into cards; `SpeakingCardScreen.tsx` (practice), `SpeakingTimedRun.tsx` with `engine/speakingRun.ts` (a timed run as a pure state machine), `SpeakingLibrary.tsx`, `speech.ts` (plays recorded examiner clips, falls back to the browser's speech), `useRecorder.ts` (MediaRecorder), `RecordingPlayer.tsx`. Recordings live in their own database, `gre-studio-speaking` (`storage/recordings.ts`), outside backups and sync.
- Speaking transcription (optional, offline): `ReplayWithTranscript.tsx` and `AnswerTranscript.tsx` post a recording to `offline/speakingTranscribe.ts`, which feeds `tools/data/transcribe_worker.py` (faster-whisper); `engine/speakingTranscript.ts` marks fillers, repeats and pauses. `SaveRecordings.tsx` and `offline/speakingStore.ts` write recordings to a local `speaking-recordings/` folder (never in git).
- App sounds: `components/cues.ts` (Web Audio), used by the Speaking screens and `components/TimerClock.tsx`.
- Band Descriptors: `features/ielts/BandDescriptors.tsx`, a reference page; it reads and saves no sessions and never turns answers into a band.

## Study

`features/study/Study.tsx` (`#ielts-study`, styles in `styles/study.css`, every class `study-` prefixed or under a Study-only class): a contents rail and the open sheet. `Task1.tsx` draws the Task 1 sheets (with `TrendFigure.tsx` and `engine/trendScenes.ts`, `Compass.tsx`, `MapCards.tsx` and `engine/studyMaps.ts`, `Gap.tsx`, logic in `engine/studyTask1.ts`); `Sheets.tsx` the Task 2 sheets; `PackFinder.tsx` and `PackWindow.tsx` the Word List packs (`engine/studyPacks.ts`); `Cards.tsx` the flash cards and quiz; `Write.tsx` the typed-answer mode (`engine/studyWrite.ts`); `StudySessions.tsx` the session log (`engine/studySessions.ts`, `engine/studyHistory.ts`). Card progress (`engine/study.ts`, Anki's classic scheduler) is the record family `study`, saved through `storage/study.ts`, in backups and sync, not in My Sessions. Cards, Write and Quiz run full screen once started.

## Tools (`tools/data/`)

- Data checks, run by `npm run build` and `npm run validate:data`: `validate_dataset.py`, `validate_meta.py`, `validate_ets_quant.py`, `validate_ielts.py`, `validate_study.py`. They check a library's own consistency.
- Builders: `build_question_meta.py` (`meta/questions.json`), `build_study_parts.py` with `study_forms.py`, `build_study_packs.py`, `build_study_meanings.py` (Word List forms, packs and meanings from WordNet; run through `uv`), `make_speaking_audio.py` (examiner clips with a local text-to-speech model), `split_ielts_audio.py` and `ielts_align_words.py` (Listening parts and word timings), `place_listening_marks.py` (answer marks in an audioscript), `render_svg.mjs` (renders an SVG figure to PNG).
- Importers for your own copies of the books (not included): `import_ielts_reading.py`, `import_ielts_listening.py`, `import_ielts_writing.py`, `import_ielts_speaking.py`, with `promote_ielts_*.py` to publish a reviewed draft. Draft folders are never read by the app.
- `transcribe_worker.py` and `transcribe_speaking.py`: offline transcription of your own Speaking recordings.

## Tests

- `app/tests/*.test.ts`: unit tests (Vitest, fake IndexedDB). `npm run test:sample` runs the data checks and unit tests on `content-sample/`; a test that needs a full library is `it.skipIf(!realLibrary)` (`tests/realLibrary.ts`), and files that need it throughout are left out in `vitest.sample.config.ts`.
- `app/tests/browser/*.spec.ts`: Playwright browser tests; `helpers.ts` has shared steps. `scripts/test-prod.sh` runs them against a production build on 5190 (`playwright.audit.config.ts`).
- Style: ESLint (`eslint.config.js`; errors fail, warnings allowed) and Prettier (`.prettierrc.json`; CSS and JSON are not formatted). The one-time reformat is listed in `.git-blame-ignore-revs`.
- CI (`.github/workflows/ci.yml`): typecheck, lint, format check and `test:sample`.
