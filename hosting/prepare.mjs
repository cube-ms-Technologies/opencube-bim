// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The release made ready for the site that serves it: node hosting/prepare.mjs [dist]   (default: dist/)
//
// .github/workflows/deploy.yml runs this on the release it builds (npm run build), with what the repository's secrets
// say of the site (hosting/README.md); anyone may run it the same way. Without it the release stays as the build made it:
//   USER_COOKIE        the name of a cookie the site sets for the page's scripts after it signs someone in: base64url
//                      of the JSON { email, firstName, lastName }. The page then gives the app that person's name
//                      (person.mjs).
// With it, it adds one script to the folder, site.js (start.mjs and what that imports, in one file), and its tag before
// the page's first script, so that it runs before anything of the app. The app itself is the one anybody builds: nothing
// here is part of `npm run build`. Each of these is refused, with nothing written: a folder no build wrote, a page made
// ready already, a USER_COOKIE that is no cookie's name, and a Content Security Policy that comes after the page's first
// script or does not run the page's own files.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The script this adds, and its tag in the page. */
export const SCRIPT = 'site.js';
export const TAG = `<script src="${SCRIPT}"></script>`;
// (the script's first line says its licence, as the release's bundles do; REUSE reads none of this file's in it: the markers)
// REUSE-IgnoreStart
const SPDX = '// SPDX-License-Identifier: ';
// REUSE-IgnoreEnd

/** USER_COOKIE as it is, where it is the name of a cookie the page's scripts can read; '' for none. Throws on another,
 *  without repeating it. */
export function userCookie(name) {
  if (!name) return '';
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(name)) throw new Error('USER_COOKIE is not the name of a cookie (letters, digits, - and _)');
  return name;
}

/** A page's Content Security Policy, where a page says it (in what it holds: [1]). */
const POLICY = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/;
/** The page with the script's tag before its first script, and the rest as it was. Or throws, saying why. */
export function ready(page) {
  if (page.includes(TAG)) throw new Error(`made ready already (the page loads ${SCRIPT}): build it afresh`);
  // (a tag in a comment is not one: each comment is blanked, each character left where it is)
  const bare = page.replace(/<!--[\s\S]*?-->/g, (c) => ' '.repeat(c.length));
  const policy = POLICY.exec(bare);
  const first = bare.search(/<script\b/i);
  if (!policy || first < policy.index) throw new Error('index.html has no Content Security Policy before its first script');
  if (!/(?:^|; )script-src 'self'[ ;]/.test(policy[1])) throw new Error("the policy of index.html does not run the page's own files, this script among them");
  return `${page.slice(0, first)}${TAG}\n${page.slice(first)}`;
}

/** Makes the build in the folder `dist` ready for its site, whose cookie is `cookie` ('' for none), and says what it did;
 *  or throws, having written nothing. */
export async function prepare(dist, { cookie = '' } = {}) {
  const at = (f) => path.join(dist, f);
  const missing = ['.opencube-build', 'index.html'].filter((f) => !fs.existsSync(at(f)));
  if (missing.length) throw new Error(`not a build of the app (no ${missing.join(', ')}): npm run build writes one`);
  const name = userCookie(cookie);
  if (!name) return 'left as the build made it (no USER_COOKIE)';
  const page = ready(fs.readFileSync(at('index.html'), 'utf8'));
  const { build } = await import('esbuild');
  const { outputFiles: [script] } = await build({
    entryPoints: [fileURLToPath(new URL('./start.mjs', import.meta.url))],
    bundle: true, write: false, minify: true, format: 'iife', platform: 'browser', target: 'es2022',
    banner: { js: `${SPDX}AGPL-3.0-only\n// The source: About links it` },
    define: { USER_COOKIE: JSON.stringify(name) },
  });
  // (all is checked and made: now it is written)
  fs.writeFileSync(at(SCRIPT), script.contents);
  fs.writeFileSync(at('index.html'), page);
  return `ready for its site: the page loads ${SCRIPT} (${Math.ceil(script.contents.length / 1e3)} KB) before its first script, `
    + 'which gives the app the name of whom the site signed in';
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = path.resolve(process.argv[2] || 'dist');
  const name = path.relative(process.cwd(), dist) || dist;
  try {
    console.log(`${name}: ${await prepare(dist, { cookie: process.env.USER_COOKIE?.trim() || '' })}`);
  } catch (err) {
    console.error(`prepare: ${name}: ${err.message}`);
    process.exit(1);
  }
}
