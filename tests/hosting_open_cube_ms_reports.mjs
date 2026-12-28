// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What open.cube.ms reports of an error (hosting/open.cube.ms/reports.mjs): node tests/hosting_open_cube_ms_reports.mjs
//
// The errors are real ones: the app's own, from actions and files that cannot be done or read, and the browser's, as this
// JavaScript engine (Chrome's) words them; Firefox's and Safari's words are written out.
//   words     the browser's words are kept where they hold nothing but code; those that hold what they found are not
//   a report  holds the kind of error, its place in the app, the version, the browser, the site and app, and the email of
//             the person; nothing of the app's words, nor of anything else gathered with it
//   which     faults, each as an issue of its own, a worker's and the app's own mistakes among them; what the app told the
//             person (an answer), all as one, without the email, and two at most, which leaves room for the faults after them;
//             a part of the app that did not arrive, as one, and none of it offline; not what someone cancelled, nor an
//             error with none of the app's scripts in it; each once, and ten at most
import './harness.mjs';
import fs from 'node:fs';
import { browserOf, MOST, MOST_ANSWERS, PRINTED, reporter, wordsOf } from '../hosting/open.cube.ms/reports.mjs';

const { app } = await import('../src/ctx.js');
const { actions } = await import('../src/kernel/actions.js');
const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { importIFC } = await import('../plugins/io-ifc-import/ifcImport.js');
const { PluginError } = await import('../src/kernel/plugins.js');
const { evaluate } = await import('../plugins/families-runtime/expr.js');
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
/** The error running `f` ends in. */
const failure = async (f) => { try { await f(); } catch (e) { return e; } throw new Error('it did not fail'); };

// ---------------------------------------------------------------- the browser's words
const mine = 'Tower A Rev 3', one = 'Johnson', nothing = undefined, rec = { pos: 1 };
const kept = [
  [() => nothing.pos, "Cannot read properties of undefined (reading 'pos')"], [() => { nothing.pos = 1; }, "Cannot set properties of undefined (setting 'pos')"],
  [() => rec.draw(), 'rec.draw is not a function'], [() => rec.pos.at(0).x(), 'rec.pos.at is not a function'], [() => { for (const x of nothing) x(); }, 'nothing is not iterable'],
  [() => new Array(-1), 'Invalid array length'], [() => new DataView(new ArrayBuffer(2)).getFloat64(0), 'Offset is outside the bounds of the DataView'],
  [() => { const f = () => f(); f(); }, 'Maximum call stack size exceeded'], [() => Object.keys(null), 'Cannot convert undefined or null to object'],
  [() => new Uint8Array(new ArrayBuffer(8), 12500), 'Start offset … is outside the bounds of the buffer'], [() => new Uint8Array(-12500), 'Invalid typed array length: …'],
];
const got = await Promise.all(kept.map(async ([f, want]) => [wordsOf((await failure(f)).message), want]));
ok(got.every(([a, b]) => a === b), `the browser's words are kept where they are about code${got.filter(([a, b]) => a !== b).map(([a, b]) => `; "${a}", not "${b}"`).join('')}`);
const other = [`can't access property "pos", doc.view is undefined`, 'too much recursion', "undefined is not an object (evaluating 'doc.view.pos')", "doc.view is not a function. (In 'doc.view()', 'doc.view' is undefined)", "Can't find variable: doc"];
ok(other.every((said) => wordsOf(said) === said), "and so are Firefox's and Safari's");
const built = ['Xe.map is not a function', 'Xe is not a function', 'e.Block is not a constructor', '(intermediate value).pos is not iterable', 'Promise.withResolvers is not a function', 'OffscreenCanvas is not defined'];
ok(built.every((said) => wordsOf(said) === said), 'and those with the short names of the built app, and with what the browser has itself');
const quoting = [
  () => 'pos' in mine, () => new Map([mine]), () => BigInt(mine), () => new RegExp(`${mine}(`), () => { mine.pos = 1; }, () => { one.pos = 1; }, () => { Object.freeze({})[mine] = 1; }, () => { Object.freeze({ [mine]: 1 })[mine] = 2; },
  () => nothing[mine], () => nothing[one], () => { nothing[one] = 1; }, () => { Object.freeze({ [one]: 1 })[one] = 2; }, () => JSON.parse(mine), () => JSON.parse(`{"name":"${mine}",x`), () => [1].map(mine), () => Reflect.construct(mine), () => (1).toLocaleString('en', { timeZone: mine, currency: mine, style: 'currency' }),
  () => new Intl.DateTimeFormat('en', { timeZone: mine }), () => { const a = {}; a[mine] = a; JSON.stringify(a); }, () => structuredClone({ f() { return mine; } }), () => new URL(mine),
  () => Reflect.construct(one), () => Object.groupBy([1], one), () => new Uint8Array(1).map(one), () => new Uint8Array(1).map('A.Wall'), () => new Uint8Array(1).map(`Mr.${one}`),
];
const said = await Promise.all(quoting.map(async (f) => (await failure(f)).message));
const leaks = [...said, `URL constructor: ${mine} is not a valid URL.`, `JSON Parse error: Unexpected identifier "${one}"`, `The object store '${mine}' was not found.`, `${one} is not iterable`, `${one} is undefined`, `can't access property "pos", ${one} is null`].map((m) => [m, wordsOf(m)]).filter(([, w]) => w);
ok(said.filter((m) => m.includes(mine) || m.includes(one)).length >= 11 && !leaks.length, `and none that hold what they found, in quotes or not (${said.length} tried, as "${said[0]}")${leaks.map(([m, w]) => `; "${m}" gives "${w}"`).join('')}`);
ok(wordsOf(`Failed to execute 'setItem' on 'Storage': Setting the value of 'opencube.layout.${one}' exceeded the quota.`) === "Failed to execute 'setItem' on 'Storage'" && wordsOf(`Failed to construct 'Worker': ${mine}`) === "Failed to construct 'Worker'",
  'of a refusal, the part before what was refused is kept');

// ---------------------------------------------------------------- reports
const BASE = 'https://open.cube.ms/bim/', SELF = `${BASE}open-cube-ms.js`;
const EMAIL = 'priya@example.com';
const at = (file, lineno, fn = 'run', colno = 7) => ({ filename: file.includes(':') ? file : `${BASE}${file}`, function: fn, lineno, colno, in_app: true, context_line: `x = '${mine}'`, vars: { mine } });
const APP = [at('chunks/app-ABCD1234.js', 3, 'HTMLButtonElement.onclick'), at('chunks/commands-Q2W3E4R5.js', 9, 'Object.run'), at('plugins/profiles/index.js', 4, 'profileOf')];
/** An event as Sentry makes one of an error, with all it could gather around it. */
const event = (err, { frames = APP, mechanism = { type: 'generic', handled: true }, message } = {}) => ({
  event_id: 'e'.repeat(32), timestamp: 1, platform: 'javascript', level: 'error', release: 'open-bim@1234567', environment: 'open', message,
  exception: { values: [{ type: err?.name, value: message ?? String(err?.message ?? err), mechanism, stacktrace: { frames } }] },
  request: { url: `${BASE}?project=${encodeURIComponent(mine)}#plan`, headers: { Referer: `https://x.example/?q=${mine}`, 'User-Agent': 'x' }, cookies: { a: mine } },
  user: { id: mine, username: 'Priya Raman', ip_address: '10.0.0.1' }, extra: { file: mine }, tags: { layer: mine }, contexts: { trace: { trace_id: 'x' }, project: { name: mine } }, breadcrumbs: [{ message: mine }],
});
const make = (more = {}) => reporter({ base: BASE, self: SELF, email: EMAIL, browser: { name: 'Edge', version: '159' }, ...more });
const send = (err, how, hint = {}, report = make()) => report(event(err, how), { originalException: err, ...hint });
const thrownIn = (r) => r?.exception.values[0];
const ONERROR = { type: 'auto.browser.global_handlers.onerror', handled: false }, REJECTED = { type: 'auto.browser.global_handlers.onunhandledrejection', handled: false };
const TOLD = { data: { told: true } };

{
  const r = send(await failure(() => nothing.pos), { mechanism: ONERROR });
  ok(JSON.stringify(Object.keys(r).sort()) === JSON.stringify(['contexts', 'environment', 'event_id', 'exception', 'fingerprint', 'level', 'platform', 'release', 'request', 'tags', 'timestamp', 'user'])
    && JSON.stringify([r.user, r.tags, r.request, r.contexts, r.release, r.environment, r.level]) === JSON.stringify([{ email: EMAIL }, { site: 'open', app: 'bim' }, { url: BASE }, { browser: { name: 'Edge', version: '159' } }, 'open-bim@1234567', 'open', 'error']),
    "a fault's report holds the person's email alone of them, the site and app, the page without what follows ? or #, the browser, the version and the environment");
  ok(thrownIn(r).type === 'TypeError' && thrownIn(r).value === "Cannot read properties of undefined (reading 'pos')" && thrownIn(r).stacktrace.frames.length === 3 && thrownIn(r).stacktrace.frames.every((f) => Object.keys(f).join() === 'filename,function,lineno,colno,in_app'),
    `its kind, the browser's words and its place in the app, without the lines around it (${thrownIn(r).type}: ${thrownIn(r).value})`);
  ok(!JSON.stringify(r).includes('Tower') && !JSON.stringify(r).includes('Priya') && !JSON.stringify(r).includes('10.0.0.1'), 'and nothing else that was gathered with it');
  ok(r.fingerprint.join(' | ') === "open-bim | TypeError | Cannot read properties of undefined (reading 'pos') | chunks/app.js HTMLButtonElement.onclick | chunks/commands.js Object.run | plugins/profiles/index.js profileOf",
    'it is one issue from deploy to deploy, though the hashes in the names of the files change');
}

// the app's own errors, as it makes them
app.doc = newProject({ clientId: 'rep001', user: 'Priya Raman' }, { name: mine });
app.regen = new Regen(app.doc);
const answers = {
  'a profile that is not there': await failure(() => actions.run('profiles.delete', { profile: mine })),
  'an action that is not': await failure(() => actions.run(`no.such${one}`, {})),
  'an input that is wrong': await failure(() => actions.run('model.rename', { id: mine, extra: mine })),
  'a file that is no IFC file': await failure(() => importIFC(new TextEncoder().encode(mine), app.doc)),
  'a formula with a name it does not know': await failure(() => evaluate(`${one} * 2`, () => undefined, [])),
};
{
  const sent = Object.entries(answers).map(([what, err]) => [what, err, send(err, {}, TOLD)]);
  const wrong = sent.filter(([, err, r]) => r?.level !== 'info' || r.user || r.fingerprint.join() !== 'open-bim,answers' || !/^\w*Error at plugins\/profiles\/index\.js:4$/.test(thrownIn(r).value) || JSON.stringify(r).includes(err.message.slice(0, 12)) || /Tower|Johnson/.test(JSON.stringify(r)));
  ok(!wrong.length, `what the app told the person is one issue, by its kind and place alone, without its words or the email (${sent.map(([what, err, r]) => `${what}: "${err.message.slice(0, 48)}" is ${thrownIn(r)?.value}`).join('; ')})${wrong.length ? `; not: ${wrong.map(([w]) => w)}` : ''}`);
  const err = answers['a profile that is not there'];
  ok(send(err, { mechanism: REJECTED }).level === 'info', 'and so is a promise nobody waited for, which the app says too');
  const unsaid = [send(err, { mechanism: ONERROR }), send(err, {}, { data: { told: false } }), send(err, { frames: [at('src/main.js', 3, '?'), ...APP] }, TOLD), send(new PluginError(`Cannot start: ${mine}`), {}, TOLD)];
  ok(unsaid.every((r) => r.level === 'error' && r.user.email === EMAIL && r.fingerprint.length > 2 && !/Tower|profile '/.test(JSON.stringify(r))), `one nobody was told of, one as the app starts and a plugin that does not start are faults (${thrownIn(unsaid[0]).value}; ${thrownIn(unsaid[3]).value})`);
}
{
  // (as ifcBackground.ts makes an error of the words its worker sends)
  const worker = [(await failure(() => nothing.lines)).message, 'memory access out of bounds'], report = make();
  const sent = [`${mine} has no data in it.`, ...worker].map((said) => send(new Error(said), {}, TOLD, report));
  ok(sent[0].level === 'info' && worker.every((said, i) => sent[i + 1]?.level === 'error' && sent[i + 1].user.email === EMAIL && thrownIn(sent[i + 1]).value === said) && !JSON.stringify(sent).includes('Tower'),
    `an error of a worker's is a fault, told by the browser's words, after an answer from the same place too (${sent.map((r) => thrownIn(r)?.value).join('; ')})`);
  const named = ["Cannot read properties of undefined (reading 'GlobalId')", `${one} is not a function`, 'can\'t access property "Name", e is undefined'].map((said) => send(new Error(said), {}, TOLD));
  ok(named.every((r) => r.level === 'error' && r.user.email === EMAIL) && named.map((r) => thrownIn(r).value).join('; ') === "Cannot read properties of undefined; … is not a function; can't access property",
    `and so is one whose words hold a name, without the name (${named.map((r) => thrownIn(r).value).join('; ')})`);
  const mistake = await failure(() => app.doc.add('views', { kind: 'plan' })), r = send(mistake, {}, TOLD);
  ok(r.level === 'error' && thrownIn(r).value === 'Error at plugins/profiles/index.js:4', `and so is a mistake of the app's own, though it told the person of it ("${mistake.message}" is ${thrownIn(r).value})`);
  const ROOT = new URL('../', import.meta.url);
  const own = fs.readdirSync(ROOT, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => /^(?:src|plugins)\/.*\.ts$/.test(f) && !/\/tests\/|\.d\.ts$/.test(f))
    .flatMap((f) => [...fs.readFileSync(new URL(f, ROOT), 'utf8').matchAll(/\bError\(\s*(?:`([^`]*)`|'([^']*)')/g)].map((m) => (m[1] ?? m[2]).replace(/\$\{[^{}]*\}/g, one)));
  const alike = own.filter((said) => wordsOf(said));
  ok(own.length > 100 && !alike.length, `no error of the app's own is worded like one of the browser's (${own.length} looked at)${alike.map((said) => `; "${said}"`).join('')}`);
}
{
  const r = send(PRINTED, { message: PRINTED, frames: [...APP, at(SELF, 1, 'console.error')] });
  ok(thrownIn(r).value === 'console.error at plugins/profiles/index.js:4' && thrownIn(r).stacktrace.frames.length === 3 && r.level === 'error', `something printed that is no error is told by its place in the app (${thrownIn(r).value})`);
}
{
  const lost = new TypeError(`Failed to fetch dynamically imported module: ${BASE}plugins/walls/index.js`), theirs = new TypeError('Failed to fetch');
  const r = send(lost, { frames: [] }, TOLD);
  ok(r?.fingerprint.join() === 'open-bim,not loaded' && thrownIn(r).value === 'A part of the app could not be loaded' && !thrownIn(r).stacktrace, `a part of the app that did not arrive is one issue (${thrownIn(r)?.value})`);
  ok([lost, theirs].every((e) => send(e, {}, TOLD, make({ online: () => false })) === null) && send(theirs, { frames: [] }) === null && send(theirs, {})?.fingerprint[1] === 'not loaded', 'none offline, nor what a page beside the app could not fetch');
}
const none = [
  ['what someone cancelled', send(new DOMException('Cancelled', 'AbortError'), {}, TOLD)], ['an extension\'s', send(new TypeError('x is not a function'), { frames: [at('chrome-extension://abc/x.js', 1)] })],
  ['one with no place', send(new TypeError('x is not a function'), { frames: [] })], ['one typed into the page', send(new TypeError('x is not a function'), { frames: [at('', 1), at('?project=1', 1)] })],
  ['a warning of the browser\'s', send(undefined, { message: 'ResizeObserver loop completed with undelivered notifications.', mechanism: ONERROR })], ['one of this script\'s own', send(new TypeError('x is not a function'), { frames: [at(SELF, 1)] })],
];
ok(none.every(([, r]) => r === null), `nothing is sent of ${none.map(([w]) => w).join(', ')}${none.filter(([, r]) => r).map(([w]) => `; sent: ${w}`).join('')}`);
{
  const report = make(), err = await failure(() => nothing.pos);
  const twice = [send(err, {}, {}, report), send(err, {}, {}, report), send(await failure(() => new Array(-1)), {}, {}, report)];
  ok(!!twice[0] && !twice[1] && !!twice[2], 'each error is sent once');
  const many = Array.from({ length: 40 }, (_, i) => send(err, { frames: [at('src/x.js', i)] }, {}, report)).filter(Boolean).length;
  ok(many === MOST - 2 && MOST === 10, `and ten at most from one page (${many + 2})`);
  const busy = make(), told = Array.from({ length: 12 }, (_, i) => send(answers['a file that is no IFC file'], { frames: [at('src/x.js', i)] }, TOLD, busy)).filter(Boolean).length;
  ok(told === MOST_ANSWERS && send(err, {}, {}, busy)?.level === 'error', `answers are ${MOST_ANSWERS} of them at most, so a fault after many is still reported (${told} of 12 sent)`);
}
ok(send(await failure(() => nothing.pos), { frames: [at('src/x.js', 1, `Object.${mine}`)] }).exception.values[0].stacktrace.frames[0].function === '?' && !('user' in send(await failure(() => nothing.pos), {}, {}, make({ email: '' }))),
  'a function named after something of theirs has no name in it, and with no person signed in there is none');
const agents = { 'Edge 159': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0', 'Chrome 159': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36',
  'Firefox 146': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0', 'Safari 26': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15' };
ok(Object.entries(agents).every(([want, ua]) => { const b = browserOf(ua); return `${b.name} ${b.version}` === want; }) && browserOf('curl/8') === null, `the browser is told by its name and main version (${Object.keys(agents).join(', ')})`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
