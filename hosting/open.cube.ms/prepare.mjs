// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The release made ready for open.cube.ms: node hosting/open.cube.ms/prepare.mjs [dist]   (default: dist/)
//
// .github/workflows/deploy.yml runs this on the release it builds (npm run build). It adds one script to the folder,
// open-cube-ms.js (start.mjs and what that imports, in one file), and its tag before the page's first script, so that
// it runs before anything of the app: it gives the page the name of the person the site signed in, and reports the
// app's faults to its makers. SENTRY_DSN is where reports go (https://<key>@<host>/<project>): its host is then the one
// address besides its own that the page's Content Security Policy lets it ask, and THIRD-PARTY-NOTICES.md there names
// Sentry's code. Without SENTRY_DSN the page reports nothing, and both stay as they are.
// The app itself is the one anybody builds: nothing here is part of `npm run build`. Each of these is refused, with
// nothing written: a folder no build wrote, a page made ready already, a SENTRY_DSN of another form, and a Content
// Security Policy that comes after the page's first script, does not run the page's own files or has no place for the
// reports' host.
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

/** Where the reports of a SENTRY_DSN go, as a source of a policy; '' for none. Throws on one of another form, without
 *  repeating it: what this says is in the log of a public repository. */
export function reportsTo(dsn) {
  if (!dsn) return '';
  const host = /^https:\/\/[0-9a-f]{32}@([a-z0-9-]+(?:\.[a-z0-9-]+)+)\/\d+$/.exec(dsn)?.[1];
  if (!host) throw new Error('SENTRY_DSN is not https://<key>@<host>/<project>');
  return `https://${host}`;
}

/** The page with the script's tag before its first script and, for reports, their host in its policy, and the rest as it
 *  was; or throws, saying why. */
export function ready(page, host = '') {
  if (page.includes(TAG)) throw new Error(`made ready already (the page loads ${SCRIPT}): build it afresh`);
  // (a tag in a comment is not one: the comments are blanked, each character left where it is)
  const bare = page.replace(/<!--[\s\S]*?-->/g, (c) => ' '.repeat(c.length));
  const policy = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(bare);
  const first = bare.search(/<script\b/i);
  if (!policy || first < policy.index) throw new Error('index.html has no Content Security Policy before its first script');
  if (!/(?:^|; )script-src 'self'[ ;]/.test(policy[1])) throw new Error("the policy of index.html does not run the page's own files, this script among them");
  const connect = "connect-src 'self';", held = policy[1].split(connect);
  if (host && held.length !== 2) throw new Error(`the policy of index.html does not hold "${connect}" once, for the reports' host to go in`);
  const at = policy.index + policy[0].indexOf(connect) + "connect-src 'self'".length;
  const head = host ? `${page.slice(0, at)} ${host}${page.slice(at, first)}` : page.slice(0, first);
  return `${head}${TAG}\n${page.slice(first)}`;
}

/** Makes the build in the folder `dist` ready, and says what it did; or throws, having written nothing. */
export async function prepare(dist, dsn = '') {
  const at = (f) => path.join(dist, f);
  const missing = ['.opencube-build', 'index.html', 'THIRD-PARTY-NOTICES.md'].filter((f) => !fs.existsSync(at(f)));
  if (missing.length) throw new Error(`not a build of the app (no ${missing.join(', ')}): npm run build writes one`);
  const built = fs.readFileSync(at('index.html'), 'utf8');
  const page = ready(built, reportsTo(dsn));
  // (the version reports name: the commit the build stamped the page with)
  const release = `open-bim@${/<meta name="opencube-commit" content="([0-9a-f]{7})[0-9a-f]{33}">/.exec(built)?.[1] ?? 'dev'}`;
  const { build } = await import('esbuild');
  const { outputFiles: [script] } = await build({
    entryPoints: [fileURLToPath(new URL('./start.mjs', import.meta.url))],
    bundle: true, write: false, minify: true, format: 'iife', platform: 'browser', target: 'es2022',
    banner: { js: `${SPDX}AGPL-3.0-only${dsn ? ' AND MIT' : ''}\n// The source: About links it; others' code: THIRD-PARTY-NOTICES.md` },
    // (the last two are Sentry's own switches: it says nothing on the console, and leaves out what times pages)
    define: { SENTRY_DSN: JSON.stringify(dsn), RELEASE: JSON.stringify(release), __SENTRY_DEBUG__: 'false', __SENTRY_TRACING__: 'false' },
  });
  const sentry = (f) => fs.readFileSync(new URL(`../../node_modules/@sentry/browser/${f}`, import.meta.url), 'utf8');
  const notice = dsn ? ['', `## Sentry's browser SDK ${JSON.parse(sentry('package.json')).version}`, '',
    `In \`${SCRIPT}\`, which open.cube.ms adds to the page: https://github.com/getsentry/sentry-javascript (MIT).`, '',
    '```text', sentry('LICENSE').trim(), '```', ''].join('\n') : '';
  // (all is checked and made: now it is written)
  fs.appendFileSync(at('THIRD-PARTY-NOTICES.md'), notice);
  fs.writeFileSync(at(SCRIPT), script.contents);
  fs.writeFileSync(at('index.html'), page);
  return `ready for open.cube.ms: the page loads ${SCRIPT} (${Math.ceil(script.contents.length / 1e3)} KB) before its first script, `
    + `and ${dsn ? `reports faults as ${release}` : 'reports nothing (no SENTRY_DSN)'}`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = path.resolve(process.argv[2] || 'dist');
  const name = path.relative(process.cwd(), dist) || dist;
  try {
    console.log(`${name}: ${await prepare(dist, process.env.SENTRY_DSN?.trim())}`);
  } catch (err) {
    console.error(`prepare: ${name}: ${err.message}`);
    process.exit(1);
  }
}
