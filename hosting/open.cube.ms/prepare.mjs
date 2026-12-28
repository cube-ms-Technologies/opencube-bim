// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The release made ready for open.cube.ms: node hosting/open.cube.ms/prepare.mjs [dist]   (default: dist/)
//
// .github/workflows/deploy.yml runs this on the release it builds (npm run build). It adds one script to the folder,
// open-cube-ms.js (start.mjs and what that imports, in one file), and its tag before the page's first script, so that
// it runs before anything of the app: it gives the page the name of the person the site signed in.
// The app itself is the one anybody builds: nothing here is part of `npm run build`. A folder no build wrote, a page made
// ready already, and one whose Content Security Policy comes after its first script or does not run the page's own files
// are each refused, with nothing written.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The script this adds, and its tag in the page. */
export const SCRIPT = 'open-cube-ms.js';
export const TAG = `<script src="${SCRIPT}"></script>`;
// (the script's first line says its licence, as the release's bundles do; REUSE reads none of this file's in it: the markers)
// REUSE-IgnoreStart
const SPDX = '// SPDX-License-Identifier: ';
// REUSE-IgnoreEnd

/** The page with the script's tag before its first script, and the rest as it was; or throws, saying why. */
export function ready(page) {
  if (page.includes(TAG)) throw new Error(`made ready already (the page loads ${SCRIPT}): build it afresh`);
  // (a tag in a comment is not one: the comments are blanked, each character left where it is)
  const bare = page.replace(/<!--[\s\S]*?-->/g, (c) => ' '.repeat(c.length));
  const policy = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(bare);
  const first = bare.search(/<script\b/i);
  if (!policy || first < policy.index) throw new Error('index.html has no Content Security Policy before its first script');
  if (!/(?:^|; )script-src 'self'[ ;]/.test(policy[1])) throw new Error("the policy of index.html does not run the page's own files, this script among them");
  return `${page.slice(0, first)}${TAG}\n${page.slice(first)}`;
}

/** Makes the build in the folder `dist` ready, and says what it did; or throws, having written nothing. */
export async function prepare(dist) {
  const at = (f) => path.join(dist, f);
  const missing = ['.opencube-build', 'index.html'].filter((f) => !fs.existsSync(at(f)));
  if (missing.length) throw new Error(`not a build of the app (no ${missing.join(', ')}): npm run build writes one`);
  const page = ready(fs.readFileSync(at('index.html'), 'utf8'));
  const { build } = await import('esbuild');
  const { outputFiles: [script] } = await build({
    entryPoints: [fileURLToPath(new URL('./start.mjs', import.meta.url))],
    bundle: true, write: false, minify: true, format: 'iife', platform: 'browser', target: 'es2022',
    banner: { js: `${SPDX}AGPL-3.0-only\n// The source: About links it` },
  });
  // (all is checked and made: now it is written)
  fs.writeFileSync(at(SCRIPT), script.contents);
  fs.writeFileSync(at('index.html'), page);
  return `ready for open.cube.ms: the page loads ${SCRIPT} (${Math.ceil(script.contents.length / 1e3)} KB) before its first script`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = path.resolve(process.argv[2] || 'dist');
  const name = path.relative(process.cwd(), dist) || dist;
  try {
    console.log(`${name}: ${await prepare(dist)}`);
  } catch (err) {
    console.error(`prepare: ${name}: ${err.message}`);
    process.exit(1);
  }
}
