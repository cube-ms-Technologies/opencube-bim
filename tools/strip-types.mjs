// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// TypeScript to the JavaScript the browser runs: node tools/strip-types.mjs <file.ts> | --serve
//
// The app is written in TypeScript and runs as JavaScript with its types taken out and nothing else
// changed: Node's own type stripping (module.stripTypeScriptTypes, Node 22.18 or later) puts blanks
// where the types were, so every line and column stays where it is in the source, and an error's place
// in the browser is its place in the .ts file. tsconfig.json (erasableSyntaxOnly) keeps out what cannot
// be stripped so (enums, namespaces, parameter properties). The modules import one another by the names
// of the JavaScript they are served as (doc.js for doc.ts), so the stripped text is the module as served.
//
//   node tools/strip-types.mjs src/model/doc.ts   the JavaScript, on standard output
//   node tools/strip-types.mjs --serve            for serve.py: a path per line in, a JSON line out
//                                                 ({ "code": ... } or { "error": ... })
// tools/build.mjs writes every module so for a static web server.
import { stripTypeScriptTypes } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

/** The JavaScript of a TypeScript module's text: its types blanked out, nothing else changed. */
export const strip = (text) => stripTypeScriptTypes(text, { mode: 'strip' });

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2];
  if (arg === '--serve') {
    const lines = readline.createInterface({ input: process.stdin });
    lines.on('line', (line) => {
      let out;
      try { out = { code: strip(fs.readFileSync(JSON.parse(line), 'utf8')) }; } catch (err) { out = { error: String(err?.message || err) }; }
      process.stdout.write(`${JSON.stringify(out)}\n`);
    });
  } else if (arg) {
    process.stdout.write(strip(fs.readFileSync(arg, 'utf8')));
  } else {
    console.error('node tools/strip-types.mjs <file.ts> | --serve');
    process.exit(2);
  }
}
