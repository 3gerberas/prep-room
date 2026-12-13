import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Every file under src, but Study's own. */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? (p.endsWith(join('features', 'study')) ? [] : files(p)) : /\.tsx?$/.test(n) ? [p] : [];
  });
}

/** The class names written in className="..." outside Study. */
function classesOutsideStudy(): Set<string> {
  const out = new Set<string>();
  for (const f of files('src'))
    for (const m of readFileSync(f, 'utf8').matchAll(/className="([^"]*)"/g))
      m[1]
        .split(/\s+/)
        .filter(Boolean)
        .forEach(c => out.add(c));
  return out;
}

/** The class each rule in study.css starts from (`.legend li` starts from legend; `:is(.a, .b) x` from a and b). */
function leadingClasses(css: string): Map<string, string> {
  const out = new Map<string, string>();
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of plain.matchAll(/([^{}]+)\{/g))
    for (const sel of m[1].split(/,(?![^(]*\))/).map(s => s.trim())) {
      const is = sel.match(/^:is\(([^)]*)\)/),
        head = is ? [...is[1].matchAll(/\.([\w-]+)/g)].map(x => x[1]) : (sel.match(/^\.([\w-]+)/)?.slice(1) ?? []);
      head.forEach(c => out.set(c, sel));
    }
  return out;
}

describe('Study styles stay on Study', () => {
  it('no rule in study.css starts from a class another screen uses (2026-12-06: .mode-row put a line under the GRE and IELTS setups, and .notes broke every IELTS note-completion question)', () => {
    const shared = classesOutsideStudy(),
      leaks = [...leadingClasses(readFileSync('src/styles/study.css', 'utf8'))].filter(([c]) => shared.has(c));
    expect(leaks.map(([c, sel]) => `${c}: ${sel}`)).toEqual([]);
  });
});
