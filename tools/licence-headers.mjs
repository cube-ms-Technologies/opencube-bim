// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The licence header every source file of this repository starts with: node tools/licence-headers.mjs [--write]
//
// Two lines, the licence (SPDX-License-Identifier, as the SPDX list names it) and the copyright, in the
// file's own comments and then a blank line: at the very top, or after what has to come first (a "#!"
// line, <!doctype html>, @echo off). NOTICE says the same of the whole. Without --write it lists the
// source files without it and exits 1 if there are any (tests/repo_docs.mjs checks it too); --write adds
// it where it is missing, and replaces one of another holder, year or licence. What others made (vendor/, types/vendor/) keeps its own notices
// (THIRD-PARTY-NOTICES.md), and what the tests and builds write is not source.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const LICENCE = 'AGPL-3.0-only';
export const HOLDER = 'CDBE Technologies Private Limited';
export const YEAR = 2026;
const LINES = [`SPDX-License-Identifier: ${LICENCE}`, `Copyright (C) ${YEAR} ${HOLDER}`];

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
// the comments of each kind of source file: [before, after] a line
const COMMENT = {
  '.ts': ['// ', ''], '.mjs': ['// ', ''], '.js': ['// ', ''], '.py': ['# ', ''], '.command': ['# ', ''],
  '.css': ['/* ', ' */'], '.html': ['<!-- ', ' -->'], '.bat': ['REM ', ''],
};
// what has to stay the first line where a file has it
const FIRST = /^(#!.*|<!doctype html>|@echo off)$/i;
// the folders of source, and the files at the top that are source; and what in them is not the company's, or is written
const FOLDERS = ['src', 'plugins', 'tests', 'tools', 'types', 'styles', 'hosting'];
const TOP = ['index.html', 'serve.py', 'start.bat', 'start.command'];
const NOT = new Set(['types/vendor', 'tests/out', 'node_modules', '__pycache__', 'dist', 'dist-site']);

/** The repository's source files (paths from its root, with /), each of a kind COMMENT knows. */
export function sourceFiles(root = ROOT) {
  const out = [];
  const walk = (rel) => {
    for (const d of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const r = `${rel}/${d.name}`;
      if (NOT.has(r) || NOT.has(d.name)) continue;
      if (d.isDirectory()) walk(r);
      else if (COMMENT[path.extname(d.name)]) out.push(r);
    }
  };
  for (const f of FOLDERS) if (fs.existsSync(path.join(root, f))) walk(f);
  for (const f of TOP) if (fs.existsSync(path.join(root, f))) out.push(f);
  return out.sort();
}

/** The header as a file of this kind (its extension) writes it, its lines. */
export const headerOf = (ext) => LINES.map((l) => `${COMMENT[ext][0]}${l}${COMMENT[ext][1]}`);

/** Whether the text starts with the header (after a first line that has to stay first). */
export function hasHeader(text, ext) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const at = FIRST.test(lines[0]) ? 1 : 0;
  return headerOf(ext).every((l, i) => lines[at + i] === l);
}

/** The text with the header at its top (after a first line that has to stay first), and a blank line; a header
 *  it has already, of another holder, year or licence, is replaced (so changing HOLDER and --write is all a rename takes). */
export function withHeader(text, ext) {
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const at = FIRST.test(lines[0]) ? 1 : 0;
  const [open, close] = COMMENT[ext];
  const said = (i, what) => lines[i]?.startsWith(`${open}${what}`) && lines[i].endsWith(close);
  const old = said(at, 'SPDX-License-Identifier: ') && said(at + 1, 'Copyright (C) ') ? 2 : 0;
  lines.splice(at, old, ...headerOf(ext), ...(lines[at + old] === '' ? [] : ['']));
  return lines.join(nl);
}

/** The source files without the header. */
export const withoutHeader = (root = ROOT) => sourceFiles(root).filter((f) => !hasHeader(fs.readFileSync(path.join(root, f), 'utf8'), path.extname(f)));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const missing = withoutHeader();
  if (process.argv.includes('--write')) {
    for (const f of missing) fs.writeFileSync(path.join(ROOT, f), withHeader(fs.readFileSync(path.join(ROOT, f), 'utf8'), path.extname(f)));
    console.log(`${missing.length} file(s) given the licence header, of ${sourceFiles().length}`);
  } else {
    for (const f of missing) console.log(`no licence header: ${f}`);
    console.log(missing.length ? `${missing.length} file(s) without the licence header (node tools/licence-headers.mjs --write)` : `every one of ${sourceFiles().length} source files has the licence header`);
    process.exit(missing.length ? 1 : 0);
  }
}
