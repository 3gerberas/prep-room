import { offlineBuild } from './src/offline/build';
import { syncHub } from './src/offline/syncHub';
import { speakingStore } from './src/offline/speakingStore';
import { speakingTranscribe } from './src/offline/speakingTranscribe';
import { audioMiddleware, AUDIO_PREFIX } from './src/offline/ieltsAudio';
import { contentFolder, ieltsBookIds } from './src/offline/contentFolder';
import { speakingCards } from './src/engine/speaking';
import { fileInside, gzipCache, leavesFolder } from './src/offline/staticFiles';
import { defineConfig, type Plugin } from 'vite';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assembleLibrary, COLLECTIONS, type Collection, type SourceDefinition } from './src/content/assemble';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'),
  content = contentFolder(root);

function libraryPlugin(): Plugin {
  const definitions: SourceDefinition[] = Object.values(JSON.parse(readFileSync(resolve(content, 'meta/sources.json'), 'utf8')).items);
  const filesOf = (d: SourceDefinition) => COLLECTIONS.map(name => resolve(root, d.dataRoot, `${name}.json`));
  const tagsFile = resolve(content, 'meta/tags.json'),
    keywordsFile = resolve(content, 'meta/keywords.json'),
    difficultyFile = resolve(content, 'meta/difficulty.json'),
    topicsFile = resolve(content, 'meta/topics.json'),
    promptsFile = resolve(content, 'meta/writing-prompts.json'),
    compatibleFile = resolve(content, 'meta/compatible-versions.json'),
    questionsFile = resolve(content, 'meta/questions.json');
  const optional = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : undefined);
  const extraFiles = (d: SourceDefinition) => Object.values(d.extras ?? {}).map(file => resolve(root, file));
  const extrasOf = (d: SourceDefinition) =>
    d.extras
      ? Object.fromEntries(Object.entries(d.extras).map(([key, file]) => [key, readFileSync(resolve(root, file), 'utf8')]))
      : undefined;
  const watched = [
    resolve(content, 'meta/sources.json'),
    tagsFile,
    difficultyFile,
    topicsFile,
    ...(existsSync(questionsFile) ? [questionsFile] : []),
    keywordsFile,
    promptsFile,
    compatibleFile,
    ...definitions.flatMap(filesOf),
    ...definitions.flatMap(extraFiles),
  ];
  const read = () =>
    assembleLibrary(
      definitions.map(definition => ({
        definition,
        extras: extrasOf(definition),
        files: Object.fromEntries(
          COLLECTIONS.map(name => [name, readFileSync(resolve(root, definition.dataRoot, `${name}.json`), 'utf8')]),
        ) as Record<Collection, string>,
      })),
      {
        questions: optional(questionsFile),
        tags: optional(tagsFile),
        difficulty: optional(difficultyFile),
        topics: optional(topicsFile),
        keywords: optional(keywordsFile),
        writingPrompts: optional(promptsFile),
        compatibleVersions: optional(compatibleFile),
        choices: JSON.parse(readFileSync(resolve(content, 'meta/sources.json'), 'utf8')).choices,
      },
    );
  const assets = new Map<string, { path: string; type: string }>(
    definitions.flatMap(d =>
      Object.values<any>(JSON.parse(readFileSync(resolve(root, d.dataRoot, 'assets.json'), 'utf8')).items).map(
        a => [`/${a.path.split('/').pop()}`, { path: resolve(root, d.assetRoot, a.path), type: a.mediaType }] as const,
      ),
    ),
  );
  return {
    name: 'canonical-gre-library',
    api: { library: read },
    resolveId(id) {
      return id === 'virtual:gre-library' ? '\0virtual:gre-library' : undefined;
    },
    load(id) {
      if (id !== '\0virtual:gre-library') return;
      for (const file of watched) this.addWatchFile(file);
      return `export default ${JSON.stringify(read())};`;
    },
    configureServer(server) {
      server.middlewares.use('/library/assets', (req, res, next) => {
        const requested = (req.url || '').split('?')[0];
        const asset = assets.get(requested);
        if (!asset) {
          res.statusCode = 404;
          res.end('Asset not found');
          return;
        }
        res.setHeader('Content-Type', asset.type);
        res.setHeader('Cache-Control', 'no-cache');
        res.end(readFileSync(asset.path));
      });
    },
    generateBundle() {
      for (const [name, asset] of assets)
        this.emitFile({
          type: 'asset',
          fileName: `library/assets${name}`,
          source: readFileSync(asset.path),
        });
    },
  };
}

/** Phone only: send text files gzip-compressed, so the big app file crosses Wi-Fi in a fraction of the time. */
function gzipPreview(): Plugin {
  const types: Record<string, string> = {
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.html': 'text/html',
    '.svg': 'image/svg+xml',
    '.webmanifest': 'application/manifest+json',
  };
  const gzipped = gzipCache();
  return {
    name: 'gre-gzip-preview',
    configurePreviewServer(server) {
      const out = resolve(server.config.root, server.config.build.outDir);
      server.middlewares.use((req, res, next) => {
        const accepted = String(req.headers['accept-encoding'] ?? ''),
          path = (req.url ?? '/').split('?')[0],
          name = path === '/' ? '/index.html' : path;
        if (leavesFolder(out, name)) {
          res.writeHead(404);
          res.end();
          return;
        } // a link out of the build folder is never served, with or without gzip
        const file = req.method === 'GET' && accepted.includes('gzip') && types[extname(name)] ? fileInside(out, name) : undefined;
        if (!file) return next();
        const body = gzipped(file);
        res.writeHead(200, {
          'content-type': types[extname(name)],
          'content-encoding': 'gzip',
          'content-length': body.length,
          'cache-control': 'no-cache',
          vary: 'accept-encoding',
        });
        res.end(body);
      });
    },
  };
}

/** The IELTS books, one folder per book (`content/ielts-NN/book.json`, found by `ieltsBookIds`), kept apart from the GRE library so neither changes the other. */
const IELTS_BOOKS = ieltsBookIds(content);
/** Serves the Listening recordings from the tests folder (dev and preview), with byte ranges so the player can seek; they are never part of the build. */
function ieltsAudio(): Plugin {
  return {
    name: 'ielts-audio',
    configureServer(server) {
      server.middlewares.use(audioMiddleware(content));
    },
    configurePreviewServer(server) {
      server.middlewares.use(audioMiddleware(content));
    },
  };
}
/** The study sheets of `content/ielts-study/` (made by `tools/data/import_study_words.py`, `import_study_formal.py`, `build_study_parts.py` and transcribed by hand), loaded only when the Study page opens. */
function studyPlugin(): Plugin {
  const sheets = (task: string, names: string[][]) =>
    names.map(([key, name]) => [key, resolve(content, 'ielts-study', 'writing', task, `${name}.json`)]);
  const two = sheets('task-2', [
    ['words', 'words'],
    ['parts', 'word-parts'],
    ['meanings', 'word-meanings'],
    ['packs', 'word-packs'],
    ['formal', 'formal'],
    ['linking', 'linking'],
    ['linkingGaps', 'linking-gaps'],
    ['rules', 'rules'],
    ['band6', 'band6'],
  ]);
  const one = sheets('task-1', [
    ['structure', 'structure'],
    ['trends', 'trends'],
    ['numbers', 'numbers'],
    ['maps', 'maps'],
    ['gaps', 'trend-gaps'],
    ['mapGaps', 'map-gaps'],
  ]);
  const read = (files: string[][]) => Object.fromEntries(files.map(([name, file]) => [name, JSON.parse(readFileSync(file, 'utf8'))]));
  return {
    name: 'ielts-study',
    resolveId(id) {
      return id === 'virtual:ielts-study' ? '\0virtual:ielts-study' : undefined;
    },
    load(id) {
      if (id !== '\0virtual:ielts-study') return;
      for (const [, file] of [...two, ...one]) this.addWatchFile(file);
      return `export default ${JSON.stringify({ writing2: read(two), writing1: read(one) })};`;
    },
  };
}
/** The IELTS band descriptors (`ielts-band-descriptors.json` in the library folder): a reference page, kept with the library because its words are not ours. */
function bandsPlugin(): Plugin {
  const file = resolve(content, 'ielts-band-descriptors.json');
  return {
    name: 'ielts-bands',
    resolveId(id) {
      return id === 'virtual:ielts-bands' ? '\0virtual:ielts-bands' : undefined;
    },
    load(id) {
      if (id !== '\0virtual:ielts-bands') return;
      this.addWatchFile(file);
      return `export default ${readFileSync(file, 'utf8')};`;
    },
  };
}
function ieltsPlugin(): Plugin {
  const json = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
  /** A book with its Reading tests (`reading/test-N.json`), by test number. */
  const testsIn = (id: string, skill: string) => {
    const folder = resolve(content, id, skill);
    return existsSync(folder)
      ? readdirSync(folder)
          .filter(f => /^test-\d+\.json$/.test(f))
          .map(f => resolve(folder, f))
      : [];
  };
  /** Each test's recordings (`audio/parts.json`, made by `tools/data/split_ielts_audio.py`): an intro and four parts, as the URLs under which they are served, and their lengths. */
  const audioOf = (id: string) => {
    const file = resolve(content, id, 'audio', 'parts.json');
    if (!existsSync(file)) return { file: [file], audio: {} }; // watched even before it exists, so cutting the audio while the server runs shows it at once
    const row = (r: { file: string; start: number; end: number }) => ({
      url: `${AUDIO_PREFIX}${id}/${r.file}`,
      seconds: Math.round((r.end - r.start) * 10) / 10,
    });
    return {
      file: [file],
      audio: Object.fromEntries(
        json(file).tests.map((t: any) => [t.test, { intro: row(t.intro), parts: t.parts.map((p: any) => ({ part: p.part, ...row(p) })) }]),
      ),
    };
  };
  /**
   * The examiner's recorded voices (`content/ielts-speaking-voices/voices.json`, clips made by `tools/data/make_speaking_audio.py`): the voices this book has a clip for in every card of every test
   * (a voice still being rendered is left out), and the card ids of each test. A voice's sample counts too.
   */
  const voicesFile = resolve(content, 'ielts-speaking-voices', 'voices.json');
  const clipFile = (id: string, voice: string, test: number, card: string) =>
    resolve(content, id, 'speaking-audio', voice, `test-${test}`, `${card}.ogg`);
  const speakingAudioOf = (id: string, tests: Record<number, any>) => {
    if (!existsSync(voicesFile)) return { default: '', voices: [], cards: {} };
    const catalog = json(voicesFile),
      cards: Record<number, string[]> = Object.fromEntries(
        Object.values(tests).map((t: any): [number, string[]] => [t.test, speakingCards(t).map(c => c.id)]),
      );
    const complete = (v: { id: string }) =>
      existsSync(resolve(content, 'ielts-speaking-voices', `${v.id}.ogg`)) &&
      Object.entries(cards).every(([n, ids]) => ids.every(c => existsSync(clipFile(id, v.id, Number(n), c))));
    return { default: catalog.default, voices: catalog.voices.filter(complete), cards };
  };
  /** A book with its Reading and Writing tests (`reading/test-N.json`, `writing/test-N.json`), by test number; a Writing picture is imported as an asset. */
  const figures: string[] = [];
  const bookOf = (id: string) => {
    const files = testsIn(id, 'reading'),
      writing = testsIn(id, 'writing'),
      speaking = testsIn(id, 'speaking'),
      listening = testsIn(id, 'listening');
    const listeningTests = Object.fromEntries(
      listening.map(f => {
        const l = json(f);
        for (const p of l.passages)
          for (const g of p.groups)
            if (g.figure) {
              figures.push(resolve(dirname(f), g.figure.src));
              g.figure.src = `__FIG_${figures.length - 1}__`;
            }
        return [l.test, l];
      }),
    ); // a map is imported as an asset, like a Writing picture
    const speakingTests = Object.fromEntries(
      speaking.map(f => {
        const s = json(f);
        return [s.test, s];
      }),
    );
    const writingTests = Object.fromEntries(
      writing.map(f => {
        const w = json(f);
        for (const t of w.tasks)
          if (t.figure) {
            figures.push(resolve(dirname(f), t.figure));
            t.figure = `__FIG_${figures.length - 1}__`;
          }
        return [w.test, w];
      }),
    );
    const { file: audioFile, audio } = audioOf(id),
      speakingAudio = speakingAudioOf(id, speakingTests);
    return {
      files: [resolve(content, id, 'book.json'), voicesFile, ...files, ...writing, ...speaking, ...listening, ...audioFile],
      book: {
        ...json(resolve(content, id, 'book.json')),
        listeningAudio: audio,
        speakingAudio,
        listeningTests,
        writingTests,
        speakingTests,
        readingTests: Object.fromEntries(
          files.map(f => {
            const r = json(f);
            return [r.test, r];
          }),
        ),
      },
    };
  };
  return {
    name: 'ielts-books',
    resolveId(id) {
      return id === 'virtual:ielts-books' ? '\0virtual:ielts-books' : undefined;
    },
    load(id) {
      if (id !== '\0virtual:ielts-books') return;
      figures.length = 0; // read again on every load, so the numbers start from zero
      const books = IELTS_BOOKS.map(bookOf);
      for (const file of books.flatMap(b => b.files)) this.addWatchFile(file);
      const code = JSON.stringify(books.map(b => b.book)).replace(/"__FIG_(\d+)__"/g, 'figure$1'); // a Writing picture is the URL of the file
      return figures.map((f, i) => `import figure${i} from ${JSON.stringify(f)};`).join('\n') + `\nexport default ${code};`;
    },
    /** The build carries the default examiner voice only (a few megabytes), so the offline copy can read the cards aloud; the other voices are served from the tests folder and need the launcher. */
    generateBundle() {
      const emit = (fileName: string, file: string) => this.emitFile({ type: 'asset', fileName, source: readFileSync(file) });
      let sample = '';
      for (const id of IELTS_BOOKS) {
        const tests = Object.fromEntries(
            testsIn(id, 'speaking').map(f => {
              const s = json(f);
              return [s.test, s];
            }),
          ),
          audio = speakingAudioOf(id, tests);
        if (!audio.voices.some((v: { id: string }) => v.id === audio.default)) continue;
        sample = audio.default;
        for (const [n, ids] of Object.entries(audio.cards))
          for (const card of ids as string[])
            emit(`speaking-audio/${id}/${audio.default}/test-${n}/${card}.ogg`, clipFile(id, audio.default, Number(n), card));
      }
      if (sample) emit(`speaking-audio/voices/${sample}.ogg`, resolve(content, 'ielts-speaking-voices', `${sample}.ogg`));
    },
  };
}

/** The question library and the IELTS books are big and change seldom: each is its own file, loaded beside the app's code from the start (the page preloads both), so a code change leaves them cached and the app script stays small. */
function dataChunks(): Plugin {
  const chunks: Record<string, string> = { '\0virtual:gre-library': 'gre-library', '\0virtual:ielts-books': 'ielts-books' };
  return { name: 'data-chunks', config: () => ({ build: { rollupOptions: { output: { manualChunks: (id: string) => chunks[id] } } } }) };
}

/** offline.command with PHONE=1 also serves the built app over https on the local network; every other launcher is unchanged. */
const phoneCert = process.env.GRE_PHONE_CERT;
const preview = phoneCert
  ? {
      allowedHosts: true,
      https: { key: readFileSync(resolve(phoneCert, 'server.key')), cert: readFileSync(resolve(phoneCert, 'server.pem')) },
    }
  : undefined;

export default defineConfig({
  plugins: [
    libraryPlugin(),
    ieltsPlugin(),
    bandsPlugin(),
    studyPlugin(),
    dataChunks(),
    ieltsAudio(),
    offlineBuild(),
    syncHub(),
    speakingStore(root),
    speakingTranscribe(root),
    ...(phoneCert ? [gzipPreview()] : []),
  ],
  server: { strictPort: true, fs: { allow: [root] } },
  preview,
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
} as any);
