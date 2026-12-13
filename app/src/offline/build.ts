import type { Plugin } from 'vite';
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { workerSource } from './worker';
import { currentVersions } from '../engine/versions';
import type { Library } from '../content/types';
import { workersToServe } from './handover';
const isWorkerFile = (file: string) => /^sw-[a-f0-9]{20}\.js$/.test(file);
export function offlineBuild(): Plugin {
  let output = '',
    archive = '',
    plugins: readonly Plugin[] = [];
  return {
    name: 'gre-offline-build',
    apply: 'build',
    configResolved(config) {
      plugins = config.plugins;
      output = resolve(config.root, config.build.outDir);
      archive = resolve(config.root, '.offline-workers');
      mkdirSync(archive, { recursive: true });
      if (existsSync(output))
        for (const file of readdirSync(output)) if (isWorkerFile(file)) copyFileSync(resolve(output, file), resolve(archive, file));
    },
    writeBundle() {
      const paths = (readdirSync(output, { recursive: true }) as string[])
        .filter(p => (/\.(html|js|css|svg|png|webmanifest)$/.test(p) || /^speaking-audio\/.*\.ogg$/.test(p)) && !/^sw(?:-|\.)/.test(p))
        .sort();
      const files = paths.map(path => ({
        path: '/' + path.replaceAll('\\', '/'),
        sha256: createHash('sha256')
          .update(readFileSync(resolve(output, path)))
          .digest('hex'),
      }));
      const names = files.map(f => f.path),
        hashes = Object.fromEntries(files.map(f => [f.path, f.sha256]));
      const version = createHash('sha256')
          .update(JSON.stringify(files) + workerSource('build-version', names))
          .digest('hex')
          .slice(0, 20),
        worker = `sw-${version}.js`;
      writeFileSync(resolve(archive, worker), workerSource(version, names, hashes));
      const handover = workerSource(version, names, hashes, true),
        archived: Record<string, string> = {};
      for (const file of readdirSync(archive).filter(isWorkerFile)) archived[file] = readFileSync(resolve(archive, file), 'utf8');
      for (const [file, bytes] of Object.entries(
        workersToServe(archived, worker, readFileSync(resolve(archive, worker), 'utf8'), handover),
      ))
        writeFileSync(resolve(output, file), bytes);
      const library = (plugins.find(p => p.name === 'canonical-gre-library') as (Plugin & { api?: { library: () => Library } }) | undefined)
        ?.api?.library;
      if (!library) throw Error('The library plugin is missing, so the release cannot list the session versions it opens.');
      writeFileSync(
        resolve(output, 'offline-inventory.json'),
        JSON.stringify({ version, worker: '/' + worker, versions: currentVersions(library()), files }, null, 2),
      );
    },
  };
}
