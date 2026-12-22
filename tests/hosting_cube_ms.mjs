// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The editor as www.cube.ms serves it (hosting/cube.ms): node tests/hosting_cube_ms.mjs
//
//   prepare   on a build's folder holding the page as the build copies it: the page's base, the app's folder, comes
//             first in its head, before its Content Security Policy, and the gate's tag before its first script
//             and after that policy, each once, and the rest of the page is as it was (a head or a script named in
//             a comment is not taken for one); _headers lets the base be (base-uri 'self') and is otherwise as it
//             was; the gate and the cube.ms pages' script are beside the page as they are, and webflow.json says
//             the folder is a static app. A folder no build wrote, one made ready already, no policy, a policy that
//             would not run the gate (in _headers or in the page) or that comes after the page's first script, a
//             page with no head before its policy, and a file larger than Webflow Cloud serves are each refused,
//             with nothing written
//   the gate  as the page runs it (node:vm, with a window, a document and a location of the test's own): without
//             the cookie CUBE sets at sign-in, the page stops, then goes to sign in; with it the page stays at the
//             address www.cube.ms serves it at, without a last slash, and goes nowhere
//   MOUNT     prepare.mjs, page.js and .github/workflows/deploy.yml name the same path for the app, and the
//             workflow's addresses of it have no last slash
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const HOSTING = path.join(ROOT, 'hosting', 'cube.ms');
const { prepare, runsOwnScripts, MOUNT, GATE_TAG, BASE_TAG, MAX_BYTES } = await import('../hosting/cube.ms/prepare.mjs');
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const text = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);

// ---------------------------------------------------------------- prepare
// a build's folder, with what prepare.mjs reads of it as tools/build.mjs writes it: the page, _headers from the
// page's policy, and the file every build writes
const PAGE = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const POLICY = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(PAGE)?.[1] || '';
const headersOf = (policy) => `/*\n  Content-Security-Policy: ${policy}; frame-ancestors 'none'\n`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cube-ms-'));
let made = 0;
function build({ page = PAGE, headers = headersOf(POLICY), mark = true } = {}) {
  const dir = path.join(tmp, `dist-${++made}`);
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), page);
  fs.writeFileSync(path.join(dir, '_headers'), headers);
  fs.writeFileSync(path.join(dir, 'src', 'main.js'), 'start();\n');
  if (mark) fs.writeFileSync(path.join(dir, '.opencube-build'), 'Written by tools/build.mjs\n');
  return dir;
}
// what prepare says it did, or why it refused
const run = (dir) => { try { return { said: prepare(dir) }; } catch (e) { return { refused: e.message }; } };
// what a folder holds: its files, the page and _headers
const contents = (dir) => JSON.stringify([fs.readdirSync(dir, { recursive: true }).sort(), text(path.join(dir, 'index.html')), text(path.join(dir, '_headers'))]);

{
  const dir = build();
  const r = run(dir);
  const page = text(path.join(dir, 'index.html')) || '';
  const base = page.indexOf(BASE_TAG), gate = page.indexOf(GATE_TAG), policy = page.indexOf('<meta http-equiv="Content-Security-Policy"');
  ok(!!r.said && BASE_TAG === `<base href="${MOUNT}/">` && page.split(BASE_TAG).length === 2 && base === PAGE.indexOf('<head>\n') + '<head>\n'.length && base < policy
    && page.split(GATE_TAG).length === 2 && gate === PAGE.search(/<script\b/i) + `\n${BASE_TAG}`.length && gate > policy
    && page.replace(`\n${BASE_TAG}`, '').replace(`${GATE_TAG}\n`, '') === PAGE,
    `the page's base, the app's folder, comes first in its head, before its Content Security Policy, and the gate's tag before its first script and after that policy, each once, and the rest of the page is as it was (${r.said || r.refused})`);
  ok(POLICY.includes("base-uri 'none'") && text(path.join(dir, '_headers')) === headersOf(POLICY.replace("base-uri 'none'", "base-uri 'self'")),
    "_headers sends the page's policy with base-uri 'self', which lets the base be, where the page's own has 'none', and the rest of it as it was");
  ok(text(path.join(dir, 'cube-gate.js')) === text(path.join(HOSTING, 'gate.js')) && text(path.join(dir, 'cube-page.js')) === text(path.join(HOSTING, 'page.js'))
    && text(path.join(dir, 'src', 'main.js')) === 'start();\n',
    'the gate and the cube.ms pages\' script are beside the page as they are (cube-gate.js, cube-page.js), and the build\'s own files as they were');
  ok(JSON.stringify(JSON.parse(text(path.join(dir, 'webflow.json')) || 'null')) === '{"cloud":{"framework":"static"}}', 'webflow.json says the folder is a static app');
  const before = contents(dir), again = run(dir);
  ok(!!again.refused && contents(dir) === before, `a folder made ready already is refused, and left as it is (${again.refused || again.said})`);
}
{
  const comment = '<!-- for example: <head><script src="x.js"></script> -->\n';
  const page = PAGE.replace('<head>\n', `${comment}<head>\n`);
  const dir = build({ page });
  const r = run(dir), inHead = PAGE.indexOf('<head>\n') + comment.length + '<head>'.length, at = PAGE.search(/<script\b/i) + comment.length;
  ok(!!r.said && text(path.join(dir, 'index.html')) === `${page.slice(0, inHead)}\n${BASE_TAG}${page.slice(inHead, at)}${GATE_TAG}\n${page.slice(at)}`,
    `a head or a script named in a comment is not taken for the page's (${r.said || r.refused})`);
}
{
  const meta = /<meta http-equiv="Content-Security-Policy"[^>]*>\n/.exec(PAGE)?.[0] || '';
  const notOwn = POLICY.replace("script-src 'self'", "script-src 'none'");
  const big = build();
  fs.writeFileSync(path.join(big, 'src', 'main.js.map'), '');
  fs.truncateSync(path.join(big, 'src', 'main.js.map'), MAX_BYTES + 1);
  const withWebflow = build();
  fs.writeFileSync(path.join(withWebflow, 'webflow.json'), '{}\n');
  const cases = [
    ['a folder no build wrote (no .opencube-build)', build({ mark: false })],
    ['one with a webflow.json already', withWebflow],
    ['_headers with no Content Security Policy', build({ headers: '/*\n  X-Frame-Options: DENY\n' })],
    ['_headers with a policy that does not run the page\'s own scripts', build({ headers: headersOf(notOwn) })],
    ['a page whose policy does not run its own scripts', build({ page: PAGE.replace(POLICY, notOwn) })],
    ['a page whose policy comes after its first script', build({ page: PAGE.replace(meta, '').replace('</head>', `${meta}</head>`) })],
    ['a page with no head before its policy, for the base to go first in', build({ page: PAGE.replace('<head>\n', '') })],
    [`a file over ${MAX_BYTES / 1e6} MB`, big],
  ];
  for (const [what, dir] of cases) {
    const before = contents(dir), r = run(dir);
    ok(!!r.refused && contents(dir) === before, `${what} is refused, with nothing written (${r.refused || r.said})`);
  }
}
ok(runsOwnScripts("default-src 'self'") && runsOwnScripts("script-src 'self' 'wasm-unsafe-eval'") && runsOwnScripts("img-src 'self'") && runsOwnScripts("SCRIPT-SRC 'SELF'")
  && !runsOwnScripts("default-src 'none'") && !runsOwnScripts("default-src 'self'; script-src 'none'") && !runsOwnScripts("script-src 'self'; script-src-elem 'none'"),
  'a policy runs the page\'s own scripts where the directive a <script src> is held to (script-src-elem, else script-src, else default-src) allows \'self\', or there is none');
fs.rmSync(tmp, { recursive: true, force: true });

// ---------------------------------------------------------------- the gate
const GATE = text(path.join(HOSTING, 'gate.js')) || '';
/** What the gate does in a page at `href` whose document has `cookie`: what it calls, in order. */
function visit(href, cookie) {
  const url = new URL(href), calls = [];
  const page = vm.createContext({
    document: { cookie },
    location: { pathname: url.pathname, search: url.search, hash: url.hash, replace: (to) => { calls.push(`replace ${to}`); } },
    stop: () => { calls.push('stop'); },
  });
  page.window = page;
  vm.runInContext(GATE, page);
  return calls.join(', ');
}
const SIGN_IN = 'replace https://www.cube.ms/open/bim#sign-in';
const APP = `https://www.cube.ms${MOUNT}`;
for (const [href, cookie, want, what] of [
  [APP, '', `stop, ${SIGN_IN}`, 'without the cookie, the page stops, then goes to sign in'],
  [`${APP}?a=1`, 'cube_logged_in=0; xcube_logged_in=1; cube_logged_in=10', `stop, ${SIGN_IN}`, 'and so with another cookie, or another value of it'],
  [APP, 'cube_logged_in=1', '', 'with the cookie, the page stays at the address www.cube.ms serves it at, without a last slash, and goes nowhere (one with a last slash comes straight back)'],
  [`${APP}?project=a#plan`, '_ga=GA1.1.2; cube_logged_in=1; theme=dark', '', 'and so among other cookies, with a query and a fragment'],
]) {
  const calls = visit(href, cookie);
  ok(calls === want, `the gate: ${what} (${href}, cookie "${cookie}": ${calls || 'nothing'})`);
}

// ---------------------------------------------------------------- MOUNT
const declared = (f) => /\bMOUNT = (['"])([^'"]*)\1/.exec(text(path.join(HOSTING, f)) || '')?.[2];
const urls = [...(text(path.join(ROOT, '.github', 'workflows', 'deploy.yml')) || '').matchAll(/https:\/\/www\.cube\.ms(\/[^\s'"]*)?/g)].map((m) => m[1]);
ok(!!MOUNT && declared('page.js') === MOUNT && GATE_TAG.includes(`"${MOUNT}/cube-gate.js"`) && urls.length >= 2 && urls.every((u) => u === MOUNT),
  `prepare.mjs, page.js and .github/workflows/deploy.yml name the same path for the app, the workflow's addresses without a last slash (${MOUNT}; page.js ${declared('page.js')}, `
  + `the workflow ${[...new Set(urls)].join(', ') || 'none'})`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
