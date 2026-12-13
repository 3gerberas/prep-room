import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
/** The markup with the line breaks and indents a formatter adds between tags taken out, and `/>` written one way. */
const markup = (path: string) =>
  read(path)
    .replace(/>\s+</g, '><')
    .replace(/\s*\/>/g, ' />');
/** Every text file under a folder, as paths relative to the app folder. */
const filesIn = (dir: string): string[] =>
  readdirSync(join(root, dir)).flatMap(name => {
    const path = join(dir, name);
    return statSync(join(root, path)).isDirectory() ? filesIn(path) : /\.(tsx?|css|html|webmanifest|svg)$/.test(name) ? [path] : [];
  });

describe('the app is called Prep Room', () => {
  it('in the page title, the installed-app name and the logo', () => {
    expect(read('index.html')).toContain('<title>Prep Room · Practice at your pace</title>');
    const manifest = JSON.parse(read('public/manifest.webmanifest'));
    expect([manifest.name, manifest.short_name]).toEqual(['Prep Room', 'Prep Room']);
    expect(markup('src/main.tsx')).toContain(
      '<img className="brand-mark" src="/icon.svg" alt="" /><span className="brand-name">Prep Room</span>',
    ); // the name in its own span since the sidebar folds (2026-12-05)
    expect(read('public/icon.svg')).toContain('M146 120H276'); // the serif P, not the old sans-serif one that read as a parking sign
    expect(markup('index.html')).toContain('<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />'); // the phone's icon is the P file, not an old G picture inside the page (2026-12-06)
    expect(read('index.html')).not.toContain('data:image/png');
  });
  it('and no screen or message still says GRE Studio', () => {
    const stale = ['index.html', ...filesIn('public'), ...filesIn('src')].filter(path => read(path).includes('GRE Studio'));
    expect(stale).toEqual([]);
  });
  it('while the saved-data names keep their old prefix, so saved sessions and backups still load', () => {
    expect(read('src/storage/attempts.ts')).toContain("'gre-studio-attempts'");
    expect(read('src/storage/exams.ts')).toContain("'gre-studio-exams'");
    expect(read('src/storage/recovery.ts')).toContain("'gre-studio-recovery'");
    expect(read('src/engine/backup.ts')).toContain("b.format === 'gre-studio-backup'");
    expect(read('src/offline/worker.ts')).toContain("PREFIX='gre-studio-shell-'");
  });
});
