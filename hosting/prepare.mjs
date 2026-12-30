// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The release made ready for the site that serves it: node hosting/prepare.mjs [dist]   (default: dist/)
//
// .github/workflows/deploy.yml runs this on the release it builds (npm run build), with what the repository's secrets
// say of the site (hosting/README.md); anyone may run it the same way. Each of the three is optional, and with none the
// release stays as the build made it:
//   USER_COOKIE  the name of a cookie the site sets for the page's scripts after it signs someone in: base64url of the
//                JSON { email, firstName, lastName }. The page then gives the app that person's name (person.mjs).
//   SENTRY_DSN   where error reports go (https://<key>@<host>/<project>), with SITE_URL, the address the site serves the
//                app at (https://<host>/<path>/): a copy of the page served from any other host reports nothing. The
//                reports' host is then the one address besides its own that the page's Content Security Policy lets it
//                ask, and THIRD-PARTY-NOTICES.md there names Sentry's code. Without SENTRY_DSN the page reports nothing.
//   FEEDBACK_FORM  the https address of a feedback form that lets other sites show it. The Feedback button then opens it
//                inside the app (plugins/feedback): the page says where it is, in <meta name="opencube-feedback">, and its
//                policy lets it show pages of that host in a frame, and of no other. Without it the button offers the
//                edition's email address and public list.
// With one of the first two, it adds one script to the folder, site.js (start.mjs and what that imports, in one file), and its tag
// before the page's first script, so that it runs before anything of the app.
// The app itself is the one anybody builds: nothing here is part of `npm run build`. Each of these is refused, with
// nothing written: a folder no build wrote, a page made ready already, a USER_COOKIE that is no cookie's name, a
// SENTRY_DSN of another form or without a SITE_URL, a SITE_URL or FEEDBACK_FORM that is no https address, and a Content Security Policy
// that comes after the page's first script, does not run the page's own files or has no place for the reports' host.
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

/** Where the reports of a SENTRY_DSN go, as a source of a policy; '' for none. Throws on one of another form, without
 *  repeating it: what this says is in the log of a public repository. */
export function reportsTo(dsn) {
  if (!dsn) return '';
  const host = /^https:\/\/[0-9a-f]{32}@([a-z0-9-]+(?:\.[a-z0-9-]+)+)\/\d+$/.exec(dsn)?.[1];
  if (!host) throw new Error('SENTRY_DSN is not https://<key>@<host>/<project>');
  return `https://${host}`;
}

/** The host of SITE_URL, where reports may come from; '' for none. Throws on one that is no https address of a page's
 *  folder, without repeating it. */
export function siteHost(url) {
  if (!url) return '';
  const host = /^https:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?:\/[A-Za-z0-9._~-]+)*\/$/.exec(url)?.[1];
  if (!host) throw new Error('SITE_URL is not https://<host>/<path>/');
  return host;
}

/** USER_COOKIE as it is, where it is the name of a cookie the page's scripts can read; '' for none. Throws on another,
 *  without repeating it. */
export function userCookie(name) {
  if (!name) return '';
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(name)) throw new Error('USER_COOKIE is not the name of a cookie (letters, digits, - and _)');
  return name;
}

/** FEEDBACK_FORM as an address the page can hold as it is: { url, host }, or null for none. Throws on one that is no https
 *  address, without repeating it. */
export function feedbackForm(url) {
  if (!url) return null;
  const host = /^https:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)\/[A-Za-z0-9._~/?=%-]*$/.exec(url)?.[1];
  if (!host) throw new Error('FEEDBACK_FORM is not https://<host>/<path>');
  return { url, host: `https://${host}` };
}

/** The page with the form's address in it, and its host let into the page's frames; or throws, saying why. */
export function withForm(page, form) {
  const policy = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">\n/.exec(page.replace(/<!--[\s\S]*?-->/g, (c) => ' '.repeat(c.length)));
  if (!policy) throw new Error('index.html has no Content Security Policy for the form to go in');
  if (/(?:^|; )frame-src /.test(policy[1])) throw new Error('the policy of index.html says already what the page may show in a frame');
  const end = policy.index + policy[0].length;
  return `${page.slice(0, end - '">\n'.length)}; frame-src ${form.host}">\n<meta name="opencube-feedback" content="${form.url}">\n${page.slice(end)}`;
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

/** Makes the build in the folder `dist` ready for its site, `site` ({ dsn, url, cookie, form }, each optional), and says what it
 *  did; or throws, having written nothing. */
export async function prepare(dist, { dsn = '', url = '', cookie = '', form = '' } = {}) {
  const at = (f) => path.join(dist, f);
  const missing = ['.opencube-build', 'index.html', 'THIRD-PARTY-NOTICES.md'].filter((f) => !fs.existsSync(at(f)));
  if (missing.length) throw new Error(`not a build of the app (no ${missing.join(', ')}): npm run build writes one`);
  const reports = reportsTo(dsn), host = siteHost(url), name = userCookie(cookie), feedback = feedbackForm(form);
  if (reports && !host) throw new Error('SENTRY_DSN needs SITE_URL, the address the site serves the app at: a copy served anywhere else reports nothing');
  if (!reports && !name && !feedback) return 'left as the build made it (no USER_COOKIE, SENTRY_DSN or FEEDBACK_FORM)';
  const built = fs.readFileSync(at('index.html'), 'utf8');
  const shows = feedback ? 'shows the feedback form' : 'shows no feedback form (no FEEDBACK_FORM)';
  if (!reports && !name) {
    fs.writeFileSync(at('index.html'), withForm(built, feedback));
    return `ready for its site: the page ${shows}, and loads no ${SCRIPT} (no USER_COOKIE or SENTRY_DSN)`;
  }
  const own = ready(built, reports), page = feedback ? withForm(own, feedback) : own;
  // (the version reports name: the commit the build stamped the page with)
  const release = `open-bim@${/<meta name="opencube-commit" content="([0-9a-f]{7})[0-9a-f]{33}">/.exec(built)?.[1] ?? 'dev'}`;
  const { build } = await import('esbuild');
  const { outputFiles: [script] } = await build({
    entryPoints: [fileURLToPath(new URL('./start.mjs', import.meta.url))],
    bundle: true, write: false, minify: true, format: 'iife', platform: 'browser', target: 'es2022',
    banner: { js: `${SPDX}AGPL-3.0-only${dsn ? ' AND MIT' : ''}\n// The source: About links it; others' code: THIRD-PARTY-NOTICES.md` },
    // (the last two are Sentry's own switches: it says nothing on the console, and leaves out what times pages)
    define: {
      SENTRY_DSN: JSON.stringify(dsn), SITE_HOST: JSON.stringify(reports ? host : ''), USER_COOKIE: JSON.stringify(name),
      RELEASE: JSON.stringify(release), __SENTRY_DEBUG__: 'false', __SENTRY_TRACING__: 'false',
    },
  });
  const sentry = (f) => fs.readFileSync(new URL(`../node_modules/@sentry/browser/${f}`, import.meta.url), 'utf8');
  const notice = dsn ? ['', `## Sentry's browser SDK ${JSON.parse(sentry('package.json')).version}`, '',
    `In \`${SCRIPT}\`, which the site adds to the page: https://github.com/getsentry/sentry-javascript (MIT).`, '',
    '```text', sentry('LICENSE').trim(), '```', ''].join('\n') : '';
  // (all is checked and made: now it is written)
  fs.appendFileSync(at('THIRD-PARTY-NOTICES.md'), notice);
  fs.writeFileSync(at(SCRIPT), script.contents);
  fs.writeFileSync(at('index.html'), page);
  return `ready for its site: the page loads ${SCRIPT} (${Math.ceil(script.contents.length / 1e3)} KB) before its first script, `
    + `${name ? 'gives the app the name of whom the site signed in' : 'gives no name (no USER_COOKIE)'}, ${shows}, `
    + `and ${dsn ? `reports faults as ${release}` : 'reports nothing (no SENTRY_DSN)'}`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = path.resolve(process.argv[2] || 'dist');
  const name = path.relative(process.cwd(), dist) || dist;
  try {
    const env = (key) => process.env[key]?.trim() || '';
    console.log(`${name}: ${await prepare(dist, { dsn: env('SENTRY_DSN'), url: env('SITE_URL'), cookie: env('USER_COOKIE'), form: env('FEEDBACK_FORM') })}`);
  } catch (err) {
    console.error(`prepare: ${name}: ${err.message}`);
    process.exit(1);
  }
}
