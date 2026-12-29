// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What a site that turns on error reports (hosting/README.md) reports of an error, and what it never does.
//
// A report is about the app, never about what someone makes with it. The words of most errors name people's files, views
// and profiles ("There is no profile 'Tower A'"), so they are not sent: a report says the kind of error and its place in
// the app's code. The browser's own words are, where they are of a kind known to hold nothing but code (SAYS); others
// quote what they found, some with no quotes around it ("Cannot use 'in' operator to search for 'pos' in Tower A").
// Each report is made afresh here, so that whatever else is gathered about an error stays out of it.

/** What the start script says in place of something printed that is no error (its words are never sent). */
export const PRINTED = 'console.error';
/** The most reports a page sends, from when it is opened until it is closed; and the most answers among them: they all go
 *  to one issue, and leave room for the faults that come after them. */
export const MOST = 10, MOST_ANSWERS = 2;

// a property as a program names them, with a small letter first: one with a capital can be a name of the person's own that
// the app looked something up by ("Cannot read properties of undefined (reading 'Johnson')")
const KEY = '[a-z_$][\\w$]{0,60}';
// a name as a program has them (pos), and an expression as the browser writes it (doc.byCat(...).pos)
const NAME = '[A-Za-z_$][\\w$]{0,60}';
const REST = `(?:\\.#?${NAME}|\\(\\.\\.\\.\\)|\\(\\)|\\[${NAME}\\])*`;
const CODE = `(?:\\(intermediate value\\)|${NAME})${REST}`;
// what was called, looped over or read from: such an expression, or a text of the person's own, which the browser writes there
// as it is ("Johnson is not a function"). So it starts with a small letter, as a property does; or with a short name of the
// built app or one the browser has itself, and a small letter after the dot (Xe.map, Promise.any, and not A.Wall)
const CALLED = `(?:\\(intermediate value\\)|${KEY}|[A-Z][\\w$]?(?!\\.[A-Z])|(?:Array|Intl|Iterator|Map|Object|Promise|Set|String|URL)(?=\\.[a-z]))${REST}`;
const SAYS = new RegExp(`^(?:${[
  // Chrome and Edge
  `Cannot (?:read|set) properties of (?:undefined|null)(?: \\((?:reading|setting) '${KEY}'\\))?`,
  `Cannot destructure property '${NAME}' of '${CODE}' as it is (?:undefined|null)\\.`,
  `(?:object null|${CALLED}) is not (?:a function|a constructor|iterable)(?: \\(cannot read property Symbol\\(Symbol\\.iterator\\)\\))?`,
  `Cannot assign to read only property '${KEY}' of object '(?:#<${NAME}>|\\[object ${NAME}\\])'`,
  `${NAME} is not defined`, `Cannot access '${NAME}' before initialization`, 'Assignment to constant variable\\.', 'Cannot convert undefined or null to object',
  'Reduce of empty array with no initial value', 'Maximum call stack size exceeded\\.?', 'Invalid time value', 'URI malformed',
  'Invalid (?:array|string|array buffer) length', 'Invalid typed array length: …', 'Array buffer allocation failed',
  'Offset is outside the bounds of the DataView', 'offset is out of bounds', 'Start offset … is outside the bounds of the buffer',
  `(?:start offset|byte length) of ${NAME} should be a multiple of \\d+`,
  // Firefox
  `(?:can't access property "${KEY}", )?${CALLED} is (?:undefined|null)`, `can't access lexical declaration '${NAME}' before initialization`,
  `can't convert (?:undefined|null) to object`, 'too much recursion', 'invalid array length', 'malformed URI sequence', 'allocation size overflow',
  // Safari
  `(?:undefined|null) is not an object(?: \\(evaluating '${CODE}'\\))?`, `Can't find variable: ${NAME}`,
  `${CODE} is not a function\\. \\(In '${CODE}', '${CODE}' is (?:undefined|null)\\)`,
  // WebAssembly
  'unreachable(?: executed)?', '(?:memory access|index|table index is) out of bounds', 'null function or function signature mismatch',
  'indirect call (?:to null|signature mismatch)',
].join('|')})$`);
/** How the browser starts when a part of it refuses something: what follows may quote that. */
const REFUSED = new RegExp(`^Failed to (?:execute '${NAME}' on '${NAME}'|construct '${NAME}'|(?:read|set) the '${NAME}' property (?:from|on) '${NAME}')`);
/** A count of bytes: it tells how large something of the person's is, and would make each size an issue of its own. */
const COUNT = /^(Invalid typed array length:|Start offset) -?[\d.]+/;
/** The browser's own errors, by name (a DOMException has other names: it is told by its class). */
const BROWSERS = new Set(['TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'URIError', 'AggregateError', 'InternalError',
  'RuntimeError', 'CompileError', 'LinkError']);
/** What the app says of a mistake of its own, which is no answer to anyone (src/model/doc.ts). */
const MISTAKE = /^(?:Edit outside a transaction$|adopt: )/;
/** A part of the app that did not arrive: the network, or a page open for longer than its sign-in lasts. */
const NOT_LOADED = /dynamically imported module|^Importing a module script failed|^(?:Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.?)$/;
/** A function as the browser names it in a stack (async Foo.bar, new Foo, Object.run [as run]). */
const FUNCTION = /^(?:(?:async|new|get|set) )?[\w$.<>#]{1,120}(?: \[as [\w$]{1,60}\])?$/;

/** The browser's words for an error, where they are known to hold nothing but code (a count gives way to …); '' for any others. */
export function wordsOf(message) {
  const said = String(message ?? '').split('\n')[0].replace(COUNT, '$1 …');
  return SAYS.test(said) ? said : REFUSED.exec(said)?.[0] ?? '';
}

/** The browser's words around a name they are not sent with ("Cannot read properties of undefined", "… is not a function"); '' for any
 *  others. They say that it is a fault: a worker's is known by its words alone, and what the app reads of an IFC file has names with a
 *  capital (GlobalId). */
const AROUND = /^(Cannot (?:read|set) properties of (?:undefined|null)) \(|^(can't access property) |^[\w$.]{1,60}( is (?:not (?:a function|a constructor|iterable)|undefined|null))$/;
const around = (message) => { const m = AROUND.exec(message.split('\n')[0]); return m ? m[1] ?? m[2] ?? `…${m[3]}` : ''; };

const AGENTS = [['Edge', /Edg\/(\d+)/], ['Opera', /OPR\/(\d+)/], ['Firefox', /Firefox\/(\d+)/], ['Chrome', /Chrome\/(\d+)/], ['Safari', /Version\/(\d+).* Safari\//]];
/** The browser and its main version, from its user agent; null where that names none of these. */
export function browserOf(userAgent) {
  for (const [name, says] of AGENTS) {
    const m = says.exec(userAgent);
    if (m) return { name, version: m[1] };
  }
  return null;
}

const isError = (e) => e instanceof Error;
const byBrowser = (e) => isError(e) && (e instanceof DOMException || BROWSERS.has(e.name));
/** The kind of what was thrown: an error's own name, else its class's. */
const kindOf = (e) => [isError(e) && e.name, e?.constructor?.name].find((n) => n && n !== 'Error' && new RegExp(`^${NAME}$`).test(n)) || 'Error';

/**
 * What becomes of each error Sentry hears of (its beforeSend): the report that is sent, or null for none.
 *   base      the address the app is served under: an error with none of the app's scripts in it is not the app's
 *   self      the address of the script this is in, which is none of the app's
 *   email     the account of the person the site signed in, where it says
 *   browser   the browser (browserOf)
 *   online    whether the browser has a network now
 * An error the app told the person of is an answer and no fault (a name that is taken, a file it cannot read): all
 * answers go to one issue, without the person's email. The app tells them of an error it prints alone (hint.data.told)
 * and of a promise nobody waited for (src/app.ts). The browser's own errors, a mistake of the app's own, a plugin that does
 * not start and what fails as the app starts (src/main.ts, which prints it alone too) are faults all the same. So is an
 * error of a worker's: the worker tells the page of it by its words alone, of which the page makes a plain error
 * (plugins/io-ifc-import/ifcBackground.ts), so it is known by them. No error of the app's own is worded like one.
 */
export function reporter({ base, self = '', email = '', browser = null, online = () => true }) {
  const sent = new Set();
  let answers = 0;
  const file = (frame) => frame.filename.slice(base.length);
  /** The app's own places in a stack, the last the one it was thrown from: no lines of code, and nothing after ? or #. */
  const placesOf = (frames = []) => frames.map(({ filename, function: name, lineno, colno }) => (
    { filename: String(filename).split(/[?#]/)[0], function: FUNCTION.test(name) ? name : '?', lineno, colno, in_app: true }
  )).filter(({ filename }) => filename.startsWith(base) && filename !== self && /\.m?js$/.test(filename));

  return (event, { originalException: err, data } = {}) => {
    const { value, mechanism = {}, stacktrace } = event.exception?.values?.at(-1) ?? {};
    const places = placesOf(stacktrace?.frames), top = places.at(-1);
    const message = isError(err) ? String(err.message) : '';
    const lost = NOT_LOADED.test(message), printed = event.message === PRINTED;
    // (what someone cancelled, and what the browser says when it is only slow)
    if (/^(?:Abort|RenderingCancelled)/.test(kindOf(err)) || String(value).startsWith('ResizeObserver loop')) return null;
    if (lost ? !online() || !(top || message.includes(base) || message.startsWith('Importing')) : !top) return null;

    const type = lost ? 'NotLoaded' : printed ? PRINTED : kindOf(err);
    const words = lost ? 'A part of the app could not be loaded' : wordsOf(message) || around(message);
    const told = data?.told || /onunhandledrejection$/.test(mechanism.type);
    const fault = !told || lost || printed || byBrowser(err) || !!words || MISTAKE.test(message) || type === 'PluginError'
      || places.some((f) => file(f) === 'src/main.js');
    // (each of a worker's errors is made in one place, so they are told apart by their words)
    const key = lost ? type : `${type} ${file(top)}:${top.lineno}:${top.colno} ${byBrowser(err) ? '' : words}`;
    if (sent.has(key) || sent.size >= MOST || (!fault && answers >= MOST_ANSWERS)) return null;
    sent.add(key);
    if (!fault) answers++;
    // (one issue for one fault from deploy to deploy: by the functions it went through, less the hash in a file's name)
    const through = places.slice(-3).map((f) => `${file(f).replace(/-[A-Z0-9]{8}(?=\.js$)/, '')} ${f.function}`);
    return {
      event_id: event.event_id, timestamp: event.timestamp, platform: 'javascript', level: fault ? 'error' : 'info',
      release: event.release, environment: event.environment, tags: { site: 'open', app: 'bim' }, request: { url: base },
      ...(browser && { contexts: { browser } }), ...(email && fault && { user: { email } }),
      fingerprint: ['open-bim', ...(lost ? ['not loaded'] : fault ? [type, words, ...through] : ['answers'])],
      exception: {
        values: [{
          type, value: words || `${type} at ${file(top)}:${top.lineno}`,
          mechanism: { type: mechanism.type ?? 'generic', handled: mechanism.handled ?? true }, ...(top && { stacktrace: { frames: places } }),
        }],
      },
    };
  };
}
