// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The release made ready for the site that serves it: node hosting/prepare.mjs [dist]   (default: dist/)
//
// .github/workflows/deploy.yml runs this on the release it builds (npm run build), with what the repository's secrets
// say of the site (hosting/README.md); anyone may run it the same way. Each of the three is optional, and with none the
// release stays as the build made it:
//   USER_COOKIE        the name of a cookie the site sets for the page's scripts after it signs someone in: base64url
//                      of the JSON { email, firstName, lastName }. The page then gives the app that person's name
//                      (person.mjs).
//   SENTRY_DSN         where error reports go (https://<key>@<host>/<project>), with SITE_URL, the address the site
//                      serves the app at (https://<host>/<path>/): a copy of the page served from any other host
//                      reports nothing. The reports' host is then an address besides its own that the page's Content
//                      Security Policy lets it ask, and THIRD-PARTY-NOTICES.md there names Sentry's code. Without
//                      SENTRY_DSN the page reports nothing.
//   GA_MEASUREMENT_ID  the Google Analytics data stream that counts the page's visits (G-<capital letters and digits>),
//                      with SITE_URL too: a copy served from any other host counts nothing. The page then starts
//                      Google's tag as measure.mjs says, which is told the title the page was built with, never the one
//                      the app gives it, and its policy lets it load the tag and send to Google Analytics from the
//                      hosts Google lists (GOOGLE, below, which says what that costs). Without GA_MEASUREMENT_ID the
//                      page counts no visits.
// With any of them, it adds one script to the folder, site.js (start.mjs and what that imports, in one file), and its
// tag before the page's first script, so that it runs before anything of the app. Where the page's policy then lets it
// ask more, the same policy as a header, which the build writes into the folder's _headers for the hosts that read it
// (README.md, Running it), goes as far: a browser holds the page to both.
// The app itself is the one anybody builds: nothing here is part of `npm run build`. Each of these is refused, with
// nothing written: a folder no build wrote, a page made ready already, a USER_COOKIE that is no cookie's name, a
// SENTRY_DSN or GA_MEASUREMENT_ID of another form or without a SITE_URL, a SITE_URL that is no https address, a Content
// Security Policy that comes after the page's first script, does not run the page's own files or has no place for the
// reports' host, a _headers that does not give that policy as the build wrote it where the page's policy is to ask
// more, and, to count visits, a page with no title before its first script or with more than one policy, and a policy
// that says what scripts load in script-src-elem or has no place for Google's hosts.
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

/** GA_MEASUREMENT_ID as it is, where it is the ID of a Google Analytics data stream; '' for none. Throws on another,
 *  without repeating it. */
export function measurementId(id) {
  if (!id) return '';
  if (!/^G-[A-Z0-9]{6,16}$/.test(id)) throw new Error('GA_MEASUREMENT_ID is not a Google Analytics measurement ID (G-, then capital letters and digits)');
  return id;
}

/** What the page's policy lets it load and ask of Google where it counts visits, by directive: the hosts Google lists for
 *  its tag without its ads features (https://developers.google.com/tag-platform/security/guides/csp), but for two. That
 *  list lets the page ask any host of google.com: here only Google Analytics' own among them, *.analytics.google.com,
 *  which Google's help for Analytics names with *.google-analytics.com for a page's img-src and connect-src both
 *  (https://support.google.com/analytics/answer/12017362), and so it is in both. And the list puts the tag's host in
 *  script-src-elem; it goes in script-src here, which is where the page's policy says what scripts run
 *  (tests/hosting_page.mjs loads the tag under it).
 *  What that costs: no source can tell Google's tag from anyone's Tag Manager container, which the tag's own address
 *  serves too (gtag/js?id=GTM-...), so the policy trusts whatever Google serves from www.googletagmanager.com. A
 *  container of anyone's can read what the page's scripts can, the cookie that names whom the site signed in among it,
 *  and send it to Google Analytics, to a data stream of its maker's. Without counting, markup that a fault of the
 *  editor's let into the page (from a project's text, say) could run nothing; with counting, it can load such a
 *  container, in an <iframe srcdoc>, which the page's policy holds to the same rules. Only a page that runs no script
 *  of Google's keeps that guard (hosting/README.md, What is measured). */
const GOOGLE = {
  'script-src': 'https://www.googletagmanager.com',
  'img-src': 'https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com',
  'connect-src': 'https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com',
};

/** A page's Content Security Policy, where a page says it (in what it holds: [1]). */
const POLICY = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/;
/** The page with its comments blanked, each character left where it is: what is in one is not in the page. */
const blank = (page) => page.replace(/<!--[\s\S]*?-->/g, (c) => ' '.repeat(c.length));
/** The policy of the page, as its first outside a comment says it; '' for none. */
const policyOf = (page) => POLICY.exec(blank(page))?.[1] ?? '';

/** The page with the script's tag before its first script and, for reports, their host in its policy, and to count
 *  visits (`measuring`), Google's hosts there too; the rest as it was. Or throws, saying why. */
export function ready(page, host = '', measuring = false) {
  if (page.includes(TAG)) throw new Error(`made ready already (the page loads ${SCRIPT}): build it afresh`);
  // (a tag in a comment is not one)
  const bare = blank(page);
  const policy = POLICY.exec(bare);
  const first = bare.search(/<script\b/i);
  if (!policy || first < policy.index) throw new Error('index.html has no Content Security Policy before its first script');
  if (!/(?:^|; )script-src 'self'[ ;]/.test(policy[1])) throw new Error("the policy of index.html does not run the page's own files, this script among them");
  const connect = "connect-src 'self';", held = policy[1].split(connect);
  if (host && held.length !== 2) throw new Error(`the policy of index.html does not hold "${connect}" once, for the reports' host to go in`);
  // (what goes in, and where in the page: the reports' host after the page's own, and Google's at the end of the
  // directive each is for, after the reports' host where both go in at one place)
  const adds = host ? [[policy.index + policy[0].indexOf(connect) + "connect-src 'self'".length, ` ${host}`]] : [];
  if (measuring) {
    // (the script reads the title before anything else runs: the title the page was built with, which Google is told)
    const title = /<title>([^<]*)<\/title>/i.exec(bare.slice(0, first))?.[1].trim();
    if (!title) throw new Error("index.html has no title before its first script, which Google is told in place of the app's");
    // (Google's hosts go in this policy's script-src: a browser holds the page to every policy it has, and loads scripts
    // by a policy's script-src-elem where it has one, so either would keep Google's tag out)
    const policies = bare.match(/<meta\b[^>]*\shttp-equiv\s*=\s*["']?content-security-policy(?![\w-])/gi) ?? [];
    if (policies.length > 1) throw new Error("index.html has more than one Content Security Policy, and Google's hosts would go in only one");
    if (/(?:^|;)\s*script-src-elem\b/i.test(policy[1])) throw new Error("the policy of index.html has script-src-elem, where Google's tag would have to go");
    const content = policy.index + policy[0].length - policy[1].length - '">'.length;
    for (const [name, sources] of Object.entries(GOOGLE)) {
      const found = [...policy[1].matchAll(new RegExp(`(?:^|; )${name} 'self'(?: [^;]*)?(?=;|$)`, 'g'))];
      if (found.length !== 1) throw new Error(`the policy of index.html does not hold "${name} 'self'" once, for Google's hosts to go in`);
      adds.push([content + found[0].index + found[0][0].length, ` ${sources}`]);
    }
  }
  let head = '', from = 0;
  for (const [at, text] of adds.sort((a, b) => a[0] - b[0])) {
    head += `${page.slice(from, at)}${text}`;
    from = at;
  }
  return `${head}${page.slice(from, first)}${TAG}\n${page.slice(first)}`;
}

/** The release's _headers (`headers`, as the build writes it: the page's policy as a header, with who may frame the page)
 *  with the page's policy as it is now, `now`, where it was `was`; or throws where it does not give `was` so. */
export function headersWith(headers, was, now) {
  const header = (policy) => `Content-Security-Policy: ${policy}; frame-ancestors 'none'`;
  const held = headers.split(header(was));
  if (held.length < 2) throw new Error('_headers does not give the policy of index.html as the build wrote it, for what the page may ask to go in there too');
  return held.join(header(now));
}

/** Makes the build in the folder `dist` ready for its site, `site` ({ dsn, url, cookie, ga }, each optional), and says
 *  what it did; or throws, having written nothing. */
export async function prepare(dist, { dsn = '', url = '', cookie = '', ga = '' } = {}) {
  const at = (f) => path.join(dist, f);
  const missing = ['.opencube-build', 'index.html', 'THIRD-PARTY-NOTICES.md'].filter((f) => !fs.existsSync(at(f)));
  if (missing.length) throw new Error(`not a build of the app (no ${missing.join(', ')}): npm run build writes one`);
  const reports = reportsTo(dsn), host = siteHost(url), name = userCookie(cookie), id = measurementId(ga);
  if (reports && !host) throw new Error('SENTRY_DSN needs SITE_URL, the address the site serves the app at: a copy served anywhere else reports nothing');
  if (id && !host) throw new Error('GA_MEASUREMENT_ID needs SITE_URL, the address the site serves the app at: a copy served anywhere else counts nothing');
  if (!reports && !name && !id) return 'left as the build made it (no USER_COOKIE, SENTRY_DSN or GA_MEASUREMENT_ID)';
  const built = fs.readFileSync(at('index.html'), 'utf8');
  const page = ready(built, reports, !!id);
  // (where the page's policy lets it ask more, its _headers does too: a host that sends that would hold it to the old)
  const was = policyOf(built), now = policyOf(page);
  const headers = was !== now && fs.existsSync(at('_headers')) ? headersWith(fs.readFileSync(at('_headers'), 'utf8'), was, now) : null;
  // (the version reports name: the commit the build stamped the page with)
  const release = `open-bim@${/<meta name="opencube-commit" content="([0-9a-f]{7})[0-9a-f]{33}">/.exec(built)?.[1] ?? 'dev'}`;
  const { build } = await import('esbuild');
  const { outputFiles: [script] } = await build({
    entryPoints: [fileURLToPath(new URL('./start.mjs', import.meta.url))],
    bundle: true, write: false, minify: true, format: 'iife', platform: 'browser', target: 'es2022',
    banner: { js: `${SPDX}AGPL-3.0-only${dsn ? ' AND MIT' : ''}\n// The source: About links it; others' code: THIRD-PARTY-NOTICES.md` },
    // (the last two are Sentry's own switches: it says nothing on the console, and leaves out what times pages)
    define: {
      SENTRY_DSN: JSON.stringify(dsn), SITE_HOST: JSON.stringify(reports || id ? host : ''), USER_COOKIE: JSON.stringify(name),
      GA_MEASUREMENT_ID: JSON.stringify(id), RELEASE: JSON.stringify(release), __SENTRY_DEBUG__: 'false', __SENTRY_TRACING__: 'false',
    },
  });
  const sentry = (f) => fs.readFileSync(new URL(`../node_modules/@sentry/browser/${f}`, import.meta.url), 'utf8');
  const notice = dsn ? ['', `## Sentry's browser SDK ${JSON.parse(sentry('package.json')).version}`, '',
    `In \`${SCRIPT}\`, which the site adds to the page: https://github.com/getsentry/sentry-javascript (MIT).`, '',
    '```text', sentry('LICENSE').trim(), '```', ''].join('\n') : '';
  // (all is checked and made: now it is written)
  fs.appendFileSync(at('THIRD-PARTY-NOTICES.md'), notice);
  fs.writeFileSync(at(SCRIPT), script.contents);
  if (headers !== null) fs.writeFileSync(at('_headers'), headers);
  fs.writeFileSync(at('index.html'), page);
  return `ready for its site: the page loads ${SCRIPT} (${Math.ceil(script.contents.length / 1e3)} KB) before its first script, `
    + `${name ? 'gives the app the name of whom the site signed in' : 'gives no name (no USER_COOKIE)'}, `
    + `${dsn ? `reports faults as ${release}` : 'reports nothing (no SENTRY_DSN)'} `
    + `and ${id ? 'counts its visits with Google Analytics' : 'counts no visits (no GA_MEASUREMENT_ID)'}`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = path.resolve(process.argv[2] || 'dist');
  const name = path.relative(process.cwd(), dist) || dist;
  try {
    const env = (key) => process.env[key]?.trim() || '';
    const site = { dsn: env('SENTRY_DSN'), url: env('SITE_URL'), cookie: env('USER_COOKIE'), ga: env('GA_MEASUREMENT_ID') };
    console.log(`${name}: ${await prepare(dist, site)}`);
  } catch (err) {
    console.error(`prepare: ${name}: ${err.message}`);
    process.exit(1);
  }
}
