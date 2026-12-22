// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The release made ready for www.cube.ms: node hosting/cube.ms/prepare.mjs [dist]   (default: dist/)
//
// .github/workflows/deploy.yml runs this on the release it builds (npm run build), then publishes the folder as a
// Webflow Cloud static app mounted at MOUNT on the cube.ms site (hosting/cube.ms/README.md). It adds to the folder:
//   cube-gate.js   gate.js, which the page loads before its first script: it sends someone not signed in to CUBE
//                  to sign in
//   cube-page.js   page.js, the script of the cube.ms pages that launch the editor (their custom code loads it)
//   webflow.json   says the folder is a static app: without it Webflow Cloud refuses the folder, whose package.json
//                  (vendor/web-ifc's) makes it look like a Node app's. Webflow Cloud publishes neither file
// It gives the page a <base> too, the app's folder (BASE_TAG). www.cube.ms serves the page at MOUNT, without a last
// slash (it redirects an address with one to it), and there the files the page names from where it is would be
// looked for in the folder above the app's. The <base> goes first in the page's head, before the page's Content
// Security Policy, whose base-uri 'none' holds only for what comes after it, so it still keeps out any other <base>.
// _headers sends the same policy as a header, which holds for the whole page: there base-uri becomes 'self', which
// lets the <base> name the app's folder and no other site's.
// The gate's tag goes before the page's first script, after the page's policy, which runs the page's own files
// ('self'): that policy stays as it is. A folder no build wrote (no .opencube-build, index.html or _headers), one
// made ready already, a page with no head before its policy, a policy that would not run the gate or that comes
// after the first script, and a file larger than Webflow Cloud serves (MAX_BYTES) are each refused, with nothing
// written.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Where the app is on the cube.ms site. page.js and .github/workflows/deploy.yml name it too, and
 *  tests/hosting_cube_ms.mjs checks that they agree. */
export const MOUNT = '/open/bim/app';
/** The tag that loads the gate, from the top of the site. */
export const GATE_TAG = `<script src="${MOUNT}/cube-gate.js"></script>`;
/** The page's base, the app's folder: the page is served at MOUNT, and its files are in MOUNT/. */
export const BASE_TAG = `<base href="${MOUNT}/">`;
/** The largest file Webflow Cloud serves in a static app, in bytes (20 MB). */
export const MAX_BYTES = 20e6;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');

/** Whether a Content Security Policy runs a script the page loads from its own origin: the directive a <script src>
 *  is held to (script-src-elem, else script-src, else default-src) allows 'self', or there is none. */
export function runsOwnScripts(policy) {
  const directives = new Map(policy.toLowerCase().split(';').map((d) => d.trim().split(/\s+/)).map(([name, ...sources]) => [name, sources]));
  const sources = directives.get('script-src-elem') || directives.get('script-src') || directives.get('default-src');
  return !sources || sources.includes("'self'");
}

/** Makes the build in the folder `dist` ready for www.cube.ms, as the header says, and says what it did; or throws,
 *  saying why, having written nothing. */
export function prepare(dist) {
  const at = (f) => path.join(dist, f);
  const missing = ['.opencube-build', 'index.html', '_headers'].filter((f) => !fs.existsSync(at(f)));
  if (missing.length) throw new Error(`not a build of the app (no ${missing.join(', ')}): npm run build writes one`);
  const added = {
    'cube-gate.js': fs.readFileSync(path.join(HERE, 'gate.js')),
    'cube-page.js': fs.readFileSync(path.join(HERE, 'page.js')),
    'webflow.json': `${JSON.stringify({ cloud: { framework: 'static' } }, null, 2)}\n`,
  };
  const page = fs.readFileSync(at('index.html'), 'utf8');
  const there = Object.keys(added).filter((f) => fs.existsSync(at(f)));
  if (there.length || page.includes(GATE_TAG)) throw new Error(`made ready already (${there.join(', ') || 'the page loads the gate'}): build it afresh`);
  const headers = fs.readFileSync(at('_headers'), 'utf8');
  const header = /^\s*Content-Security-Policy:\s*(.*)$/im.exec(headers)?.[1];
  if (!header) throw new Error('_headers gives the page no Content Security Policy');
  // (a tag in a comment is not one: the comments are blanked, each character left where it is)
  const bare = page.replace(/<!--[\s\S]*?-->/g, (c) => ' '.repeat(c.length));
  const meta = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/i.exec(bare);
  const first = bare.search(/<script\b/i);
  if (first < 0) throw new Error('index.html has no script for the gate to go before');
  if (!meta || meta.index > first) throw new Error('index.html has no Content Security Policy before its first script, to hold the gate to');
  const head = /<head(?:\s[^>]*)?>/i.exec(bare);
  if (!head || head.index > meta.index) throw new Error('index.html has no <head> before its Content Security Policy, for the <base> to go first in');
  const refusing = [['_headers', header], ['index.html', meta[1]]].filter(([, policy]) => !runsOwnScripts(policy)).map(([f]) => f);
  if (refusing.length) throw new Error(`the Content Security Policy of ${refusing.join(' and ')} does not run the page's own scripts, the gate among them`);
  const files = fs.readdirSync(dist, { recursive: true }).map((f) => [f, fs.statSync(at(f))]).filter(([, s]) => s.isFile());
  const big = files.filter(([, s]) => s.size > MAX_BYTES).map(([f]) => f);
  if (big.length) throw new Error(`${big.join(', ')} ${big.length > 1 ? 'are' : 'is'} over the ${MAX_BYTES / 1e6} MB Webflow Cloud serves of a file`);
  // (all is checked: now it is written)
  for (const [f, data] of Object.entries(added)) fs.writeFileSync(at(f), data);
  const inHead = head.index + head[0].length;
  fs.writeFileSync(at('index.html'), `${page.slice(0, inHead)}\n${BASE_TAG}${page.slice(inHead, first)}${GATE_TAG}\n${page.slice(first)}`);
  fs.writeFileSync(at('_headers'), headers.replace(/^([ \t]*Content-Security-Policy:.*?)\bbase-uri\b[^;\n]*/im, "$1base-uri 'self'"));
  return `ready for www.cube.ms${MOUNT}: the page has the app's folder as its base and loads the sign-in gate (cube-gate.js) before its first script, `
    + `_headers lets that base be (base-uri 'self'), and the cube.ms pages' script (cube-page.js) and webflow.json (a static app) are beside it; `
    + `${files.length + Object.keys(added).length} files, none over ${MAX_BYTES / 1e6} MB`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = path.resolve(process.argv[2] || path.join(ROOT, 'dist'));
  const name = path.relative(process.cwd(), dist) || dist;
  try {
    console.log(`${name}: ${prepare(dist)}`);
  } catch (err) {
    console.error(`prepare: ${name}: ${err.message}`);
    process.exit(1);
  }
}
