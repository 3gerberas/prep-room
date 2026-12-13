# Prep Room App

The web app itself. Setup, the sample library and the checks are in the [root README](../README.md) and [`CONTRIBUTING.md`](../CONTRIBUTING.md); the map of the code is in [`ARCHITECTURE.md`](../ARCHITECTURE.md).

## Launchers

- `offline.command`: builds the app and serves it on http://127.0.0.1:5180/ (another port with `GRE_PORT=<port>`). Open Settings, Offline Access, and choose Enable Offline Access; the app then opens at the same address after the server is closed. Updates are offered under Settings, Updates when the launcher serves a newer release. On a fresh clone, start it as `PREP_CONTENT=content-sample ./offline.command`.
- `start.command`: the development server on 5180.
- `mockups.command`: design mockups on 5181 (the mockups are not in the repository).

All three use `scripts/use-node.sh`, which warns when Node is not version 24. Do not open `index.html` directly.

## Where Progress Lives

Progress is saved in the browser's IndexedDB for the exact address: `localhost`, another port, another browser or a private window each has separate storage, and clearing site data removes it. Settings, Backups downloads a backup file and restores one, so progress can move between addresses and browsers.

When offline access is on, run development on another port (`GRE_PORT=5176 npm run dev`) so the installed service worker does not serve its cached copy.

## Optional Servers

- Phone: `offline.command` can also serve the build over https on the local Wi-Fi (port 5443). It is off unless started with `GRE_PHONE=1`; it makes a private certificate in `.phone-cert/` (never in git).
- Sync: the dev and preview servers keep a copy of each paired device's progress in `.sync/progress.json` (never in git). A device syncs only after it is paired with a code.

## Scores

Results are raw counts and percentages. A scaled score is shown only where a library provides a book's own score table for that test, labelled as the book's table and not an official score. There is no essay scoring and no IELTS band score.
