// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// REUSE.toml, the licence and copyright of each file that does not say them itself: node tools/reuse.mjs [--write]
//
// The REUSE specification (reuse.software) asks that every file say its licence and copyright, in the
// file or in REUSE.toml, and that the text of every licence named be in LICENSES/. The source files say
// them in their header (tools/licence-headers.mjs); REUSE.toml gives the rest:
//   - what the company made that has no header (JSON, Markdown, YAML, pictures): LICENCE and HOLDER's
//     copyright, as the headers say;
//   - the openCUBE marks (docs/images/opencube-*.svg), which that licence does not cover (TRADEMARKS.md):
//     LicenseRef-openCUBE-Marks;
//   - the company's files that quote others' notices (THIRD-PARTY-NOTICES.md, the SBOM, the manifest, and
//     tests and docs with a notice as an example), which REUSE would read as their own: QUOTING, said to
//     be the company's whatever they hold;
//   - others' text the company publishes as it is, with its own small changes (CODE_OF_CONDUCT.md, the
//     Contributor Covenant): QUOTED, under the text's own licence, with its authors' copyright and the
//     company's for what it changed;
//   - what others made: the licence and copyright vendor/manifest.json records for each component, for
//     its files and its licence text, all of them where components share a file (web-ifc.wasm is compiled
//     from twelve). In vendor/ and types/vendor/ that is all a file is said to be; a file elsewhere that
//     holds others' work (src/geometry/csg.ts) is that and what its own header says.
// Without --write it says whether REUSE.toml is what this gives, and whether LICENSES/ holds the text of
// each licence named and no other, and exits 1 if not; --write writes REUSE.toml. --lint also runs the
// REUSE tool (reuse, as tests/requirements.txt pins it): reuse lint must pass, and no file of the company's
// but those the manifest names may be read as anyone else's (a notice quoted in a new file: add it to
// QUOTING). CI runs --lint.
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LICENCE, HOLDER, YEAR } from './licence-headers.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
export const MARKS = 'LicenseRef-openCUBE-Marks';
const OTHERS = ['vendor/', 'types/vendor/'];
// the company's files that hold others' copyright notices as text, not as their own
export const QUOTING = ['THIRD-PARTY-NOTICES.md', 'docs/PLUGINS.md', 'sbom.cdx.json', 'tests/edition_open.mjs', 'tests/repo_docs.mjs',
  'tests/reuse.mjs', 'tools/licence-headers.mjs', 'types/plugin.schema.json', 'vendor/manifest.json'];
// others' text the company publishes outside vendor/: its licence, its authors and the company for what it changed
export const QUOTED = [
  { paths: ['CODE_OF_CONDUCT.md'], licence: 'CC-BY-4.0',
    copyright: ['Contributor Covenant contributors (https://www.contributor-covenant.org)', `${YEAR} ${HOLDER} (the contact details)`] },
];
const quoted = (f) => QUOTED.some((q) => q.paths.includes(f));

const str = (s) => JSON.stringify(s); // a TOML basic string: JSON's escapes are TOML's
// the REUSE.toml path of a path the manifest gives: a folder (ending in /) is everything in it
const glob = (p) => (p.endsWith('/') ? `${p}**` : p);
// does the manifest path a cover the path b
export const covers = (a, b) => a === b || (a.endsWith('/') && b.startsWith(a)) || (a.includes('*') && !b.endsWith('/') && new RegExp(`^${a.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')}$`).test(b));
// how specific a path is: a folder by its depth, then a pattern, then a file; later annotations win in REUSE.toml
const rank = (p) => (p.endsWith('/') ? p.split('/').length : p.includes('*') ? 100 : 200);
// a licence expression in an AND with others
const term = (e) => (/\s/.test(e) ? `(${e})` : e);

/** The annotations REUSE.toml holds, from the manifest: [{ paths, precedence, copyright[], licence }]. */
export function annotations(manifest) {
  const comps = manifest.components;
  const where = new Map(); // a manifest path -> the components that name it
  for (const c of comps) for (const p of [...c.files, c.licenceFile].filter(Boolean)) where.set(p, []);
  for (const p of where.keys()) for (const c of comps) if ([...c.files, c.licenceFile].filter(Boolean).some((q) => covers(q, p))) where.get(p).push(c);
  const groups = new Map();
  for (const [p, cs] of where) {
    const ours = !OTHERS.some((o) => p.startsWith(o));
    const key = `${rank(p)}|${ours}|${cs.map((c) => c.id).join(',')}`;
    if (!groups.has(key)) groups.set(key, { rank: rank(p), paths: [], precedence: ours ? 'aggregate' : 'override', comps: cs });
    groups.get(key).paths.push(glob(p));
  }
  const theirs = [...groups.values()].sort((a, b) => a.rank - b.rank).map((g) => ({
    paths: g.paths.sort(), precedence: g.precedence,
    copyright: [...new Set(g.comps.map((c) => c.copyright))],
    licence: [...new Set(g.comps.map((c) => c.spdx))].map((e, _i, all) => (all.length > 1 ? term(e) : e)).join(' AND '),
  }));
  const company = `${YEAR} ${HOLDER}`;
  return [
    { paths: ['**'], precedence: 'closest', copyright: [company], licence: LICENCE },
    { paths: ['docs/images/opencube-*.svg'], precedence: 'override', copyright: [company], licence: MARKS },
    { paths: QUOTING, precedence: 'override', copyright: [company], licence: LICENCE },
    ...QUOTED.map((q) => ({ paths: q.paths, precedence: 'override', copyright: q.copyright, licence: q.licence })),
    ...theirs,
  ];
}

/** The licence of code made from the files at paths (from the repository's root): the company's for its own files,
 *  and that of each component of the manifest that a file is, or holds (src/geometry/csg.ts); a file of vendor/ is
 *  only its components'. The company's licence first, then the others in order, joined with AND; the company's
 *  alone for none (a chunk that only names others, which the build writes). */
export function licenceOf(paths, manifest) {
  const ids = new Set();
  for (const p of paths) {
    const cs = manifest.components.filter((c) => c.files.some((f) => covers(f, p)));
    if (!OTHERS.some((o) => p.startsWith(o)) || !cs.length) ids.add(LICENCE);
    for (const c of cs) ids.add(c.spdx);
  }
  if (!ids.size) ids.add(LICENCE);
  const rest = [...ids].filter((e) => e !== LICENCE).sort();
  const all = [...(ids.has(LICENCE) ? [LICENCE] : []), ...rest];
  return all.map((e) => (all.length > 1 ? term(e) : e)).join(' AND ');
}

/** REUSE.toml's text for those annotations. */
export function reuseToml(list) {
  const head = [
    '# The licence and copyright of each file that does not say them itself, as the REUSE specification',
    '# reads them (reuse.software). Written by node tools/reuse.mjs --write from vendor/manifest.json:',
    '# change the manifest, not this. Later annotations win over earlier ones.',
    '',
    'version = 1',
  ];
  const tables = list.map((a) => [
    '',
    '[[annotations]]',
    `path = ${a.paths.length === 1 ? str(a.paths[0]) : `[\n${a.paths.map((p) => `  ${str(p)},`).join('\n')}\n]`}`,
    `precedence = ${str(a.precedence)}`,
    `SPDX-FileCopyrightText = ${a.copyright.length === 1 ? str(a.copyright[0]) : `[\n${a.copyright.map((c) => `  ${str(c)},`).join('\n')}\n]`}`,
    `SPDX-License-Identifier = ${str(a.licence)}`,
  ].join('\n'));
  return `${[...head, ...tables].join('\n')}\n`;
}

/** The licences and exceptions an expression names. */
export const named = (expr) => expr.replace(/[()]/g, ' ').split(/\s+/).filter((w) => w && !['AND', 'OR', 'WITH'].includes(w));

/** What is wrong with REUSE.toml and LICENSES/ under root: [] when nothing. */
export function problems(root = ROOT) {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'vendor', 'manifest.json'), 'utf8'));
  const list = annotations(manifest);
  const out = [];
  const file = path.join(root, 'REUSE.toml');
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== reuseToml(list)) out.push('REUSE.toml is not what vendor/manifest.json gives (node tools/reuse.mjs --write)');
  const used = new Set(list.flatMap((a) => named(a.licence)));
  const dir = path.join(root, 'LICENSES');
  const have = new Set(fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.txt')).map((f) => f.slice(0, -4)) : []);
  for (const id of used) if (!have.has(id)) out.push(`LICENSES/${id}.txt is missing`);
  for (const id of have) if (!used.has(id)) out.push(`LICENSES/${id}.txt names a licence no file is under`);
  return out;
}

/** Each file's copyright texts, from an SPDX document as reuse spdx writes it: Map(path -> [text]). */
export function copyrights(spdx) {
  const out = new Map();
  let file = null;
  for (const m of spdx.matchAll(/^FileName: \.\/(.*)$|^FileCopyrightText: <text>([\s\S]*?)<\/text>/gm)) {
    if (m[1] !== undefined) { file = m[1]; out.set(file, []); } else if (file) out.get(file).push(...m[2].split('\n').map((l) => l.trim()).filter(Boolean));
  }
  return out;
}

/** The company's files (outside vendor/ and types/vendor/, not named by the manifest nor QUOTED) that REUSE reads as someone else's too. */
export function claimed(spdx, manifest) {
  const named = manifest.components.flatMap((c) => c.files);
  return [...copyrights(spdx)].filter(([f, cs]) => !OTHERS.some((o) => f.startsWith(o)) && !quoted(f) && !named.some((p) => covers(p, f)) && cs.some((c) => !c.includes(HOLDER)))
    .map(([f, cs]) => `${f}: ${cs.find((c) => !c.includes(HOLDER))}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--write')) {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'vendor', 'manifest.json'), 'utf8'));
    fs.writeFileSync(path.join(ROOT, 'REUSE.toml'), reuseToml(annotations(manifest)));
  }
  const wrong = problems();
  if (process.argv.includes('--lint')) {
    const reuse = (...a) => spawnSync('reuse', ['--root', ROOT, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });
    const lint = reuse('lint');
    if (lint.error || lint.status !== 0) { console.log(lint.error ? `reuse could not be run: ${lint.error.message}` : lint.stdout); wrong.push('reuse lint fails'); }
    const spdx = reuse('spdx');
    if (!spdx.error && spdx.status === 0) {
      for (const c of claimed(spdx.stdout, JSON.parse(fs.readFileSync(path.join(ROOT, 'vendor', 'manifest.json'), 'utf8')))) wrong.push(`${c} is read as its copyright (QUOTING in tools/reuse.mjs)`);
    } else wrong.push('reuse spdx fails');
  }
  for (const w of wrong) console.log(w);
  console.log(wrong.length ? `${wrong.length} problem(s)` : `REUSE.toml is what vendor/manifest.json gives, and LICENSES/ holds the text of each licence named${process.argv.includes('--lint') ? '; reuse lint passes, and no file of the company\'s is read as anyone else\'s' : ''}`);
  process.exit(wrong.length ? 1 : 0);
}
