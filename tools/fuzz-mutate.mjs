// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The changes tools/fuzz.mjs makes to a good file to make a crafted one, each kind of file in the
// way its reader reads it: a project's JSON value by value, a ZIP field by field of its headers, an IFC
// file token by token of its lines, a DXF file pair by pair of its group codes. A case is made from its
// number alone (caseRng), so a case that fails is made again, exactly, from the seed and the number.
// No change here reads the network or the disk.

/** A seeded random source: next() in [0, 1), int(n) in [0, n), pick(list), chance(p). */
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n) => Math.floor(next() * n);
  return { next, int, pick: (xs) => xs[int(xs.length)], chance: (p) => next() < p };
}

/** The random source of case `i` of a run started from `seed`. */
export const caseRng = (seed, i) => rng((Math.imul(seed >>> 0, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca77)) >>> 0);

// how many changes a case makes: mostly one or two, now and then more
const howMany = (r) => 1 + (r.chance(0.5) ? 0 : r.chance(0.6) ? 1 : 2 + r.int(3));

// numbers that make readers go wrong: signs, the edges of integers and floats, a turn, what JSON reads
// 1e400 as (Infinity)
export const NUMBERS = [0, -0, 1, -1, 0.5, 1e-300, -1e-300, 1e300, -1e300, 1.7976931348623157e308, 2 ** 31 - 1, 2 ** 31, 2 ** 32,
  2 ** 53, -(2 ** 53), 1e9, 1e12, 1e16, Math.PI, 2 * Math.PI, 1e6, 65535, 65536, Infinity, -Infinity];
const BIG_COUNTS = [1e3, 1e4, 1e5, 1e6, 2 ** 31 - 1];

// ------------------------------------------------------------------ a project's JSON
// (Infinity and -Infinity are written as 1e400 and -1e400, as a file can say them)
const INF = '@@fuzz-infinity@@';
export function jsonText(value) {
  return JSON.stringify(value, (_k, v) => (v === Infinity ? INF : v === -Infinity ? `-${INF}` : v))
    .replaceAll(`"-${INF}"`, '-1e400').replaceAll(`"${INF}"`, '1e400');
}

/** Every place in a JSON value a change can go: [{ parent, key }] (the top itself is not one). */
function places(root, most = 200000) {
  const out = [], stack = [root];
  while (stack.length && out.length < most) {
    const v = stack.pop();
    if (!v || typeof v !== 'object') continue;
    for (const key of Array.isArray(v) ? v.keys() : Object.keys(v)) { out.push({ parent: v, key }); stack.push(v[key]); }
  }
  return out;
}
const deep = (n, leaf = 0) => { let v = leaf; for (let i = 0; i < n; i++) v = [v]; return v; };

/** A project's JSON text changed: values swapped for others of another kind, ids crossed, records copied, lists made long. */
export function mutateProject(text, r) {
  const json = JSON.parse(text);
  const ids = [];
  for (const k of Object.keys(json)) if (json[k] && typeof json[k] === 'object' && !Array.isArray(json[k])) ids.push(...Object.keys(json[k]));
  for (let n = howMany(r); n > 0; n--) {
    const all = places(json);
    if (!all.length) break;
    const { parent, key } = r.pick(all);
    const v = parent[key];
    const op = r.int(10);
    if (op === 0 || (typeof v === 'number' && op < 4)) parent[key] = r.chance(0.7) ? r.pick(NUMBERS) : (typeof v === 'number' ? v : 1) * r.pick([-1, 2, 1000, 1e-6]);
    else if (op === 1 || (typeof v === 'string' && op < 4)) parent[key] = r.pick([...(ids.length ? [r.pick(ids), r.pick(ids)] : []), '', '__proto__', 'constructor', 'x'.repeat(r.pick([256, 70000])), String(parent.id ?? 'self')]);
    else if (op === 2) parent[key] = r.pick([null, true, false, '', [], {}, 0, deep(r.pick([3, 70, 1000])), { __proto__: null, length: 1e9 }]);
    else if (op === 3) { if (Array.isArray(parent)) parent.splice(key, 1); else delete parent[key]; }
    else if (op === 4 && Array.isArray(v) && v.length) parent[key] = r.chance(0.5) ? Array.from({ length: r.pick([2, 50, 5000, 100000]) }, (_, i) => v[i % v.length]) : r.chance(0.5) ? [...v].reverse() : v.slice(0, r.int(v.length));
    else if (op === 5 && v && typeof v === 'object' && !Array.isArray(v) && v.id && !Array.isArray(parent)) {
      // a record copied under a new id, or pointed at itself or another
      const copy = structuredClone(v);
      copy.id = `${v.id}~${r.int(1e6)}`;
      for (const f of ['hostId', 'groupId', 'parentId', 'typeId', 'levelId', 'baseLevel', 'topLevel', 'roomId', 'viewId']) if (f in copy && r.chance(0.5)) copy[f] = r.pick([v.id, copy.id, r.pick(ids)]);
      parent[copy.id] = copy;
    } else if (op === 6 && v && typeof v === 'object') {
      // a field it does not know, or the one a prototype has
      const f = r.pick(['__proto__', 'constructor', 'prototype', 'hostId', 'groupId', 'gen', 'stack', 'pts', 'bulge', 'n', 'count']);
      if (f === '__proto__') Object.defineProperty(v, '__proto__', { value: { polluted: 1, cat: 'wall' }, enumerable: true, writable: true, configurable: true });
      else v[f] = r.pick([...NUMBERS, r.pick(ids), deep(5), []]);
    } else if (op === 7 && v && typeof v === 'object' && !Array.isArray(v) && ids.length) {
      // two records that name each other (a host, a group, a parent): a loop
      const other = r.pick(Object.values(parent).filter((x) => x && typeof x === 'object' && x.id && x !== v) || []);
      if (other) { const f = r.pick(['hostId', 'groupId', 'parentId']); v[f] = other.id; other[f] = v.id; }
    } else if (Array.isArray(v)) v.push(...Array.from({ length: r.pick([1, 3]) }, () => r.pick([...NUMBERS, null, [], 'x'])));
    else parent[key] = r.pick(NUMBERS);
  }
  return jsonText(json);
}

// ------------------------------------------------------------------ a ZIP's bytes
// the fields of its headers: [offset, bytes] after the signature's position
const LOCAL = [[4, 2], [6, 2], [8, 2], [14, 4], [18, 4], [22, 4], [26, 2], [28, 2]];
const CENTRAL = [[4, 2], [6, 2], [8, 2], [10, 2], [16, 4], [20, 4], [24, 4], [28, 2], [30, 2], [32, 2], [34, 2], [42, 4]];
const END = [[4, 2], [6, 2], [8, 2], [10, 2], [12, 4], [16, 4], [20, 2]];
const ZIP64_END = [[4, 8], [24, 8], [32, 8], [40, 8], [48, 8]];
const SIGS = [[0x04034b50, LOCAL], [0x02014b50, CENTRAL], [0x06054b50, END], [0x06064b50, ZIP64_END]];

function headers(b) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), out = [];
  for (let i = 0; i + 4 <= b.length; i++) {
    const s = dv.getUint32(i, true);
    for (const [sig, fields] of SIGS) if (s === sig) out.push({ at: i, fields });
  }
  return out;
}
const edges = (bytes, r) => {
  const max = 2 ** (8 * Math.min(bytes, 4)) - 1;
  return r.pick([0, 1, 2, max, max - 1, Math.floor(max / 2) + 1, r.int(max + 1), 0x7fffffff, 46, 30, 22]) % (max + 1);
};

/** A ZIP's bytes changed: a field of a header set to an edge (sizes, offsets, counts, methods), or bytes flipped, cut, copied. */
export function mutateZip(bytes, r) {
  let b = Uint8Array.from(bytes);
  for (let n = howMany(r); n > 0; n--) {
    const hs = headers(b);
    const op = r.int(10);
    if (op < 5 && hs.length) {
      const h = r.pick(hs), [off, size] = r.pick(h.fields), at = h.at + off;
      if (at + size > b.length) continue;
      const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
      if (size === 8) dv.setBigUint64(at, BigInt(r.pick([0, 1, 2 ** 32, 2 ** 53, 2 ** 62])), true);
      else if (r.chance(0.3)) {
        // the same field of another header of its kind (an entry's offset that is another's)
        const same = hs.filter((x) => x.fields === h.fields && x !== h && x.at + off + size <= b.length);
        if (same.length) { const o = r.pick(same); b.copyWithin(at, o.at + off, o.at + off + size); }
      } else if (size === 2) dv.setUint16(at, edges(2, r), true);
      else dv.setUint32(at, edges(4, r), true);
    } else if (op === 5) b[r.int(b.length)] ^= 1 << r.int(8);
    else if (op === 6) { const at = r.int(b.length); b = Uint8Array.from([...b.subarray(0, at), ...b.subarray(Math.min(b.length, at + 1 + r.int(64)))]); }
    else if (op === 7) { const at = r.int(b.length), len = 1 + r.int(Math.min(4096, b.length - at)); b = Uint8Array.from([...b.subarray(0, at + len), ...b.subarray(at, at + len), ...b.subarray(at + len)]); }
    else if (op === 8) b = b.subarray(0, r.int(b.length));
    else { for (let k = 0; k < 8; k++) b[r.int(b.length)] = r.int(256); }
  }
  return b;
}

// ------------------------------------------------------------------ an IFC file's text
const IFC_NUMBERS = ['0.', '-0.', '1.', '-1.', '0.5', '1.E-300', '-1.E-300', '1.E300', '-1.E300', '1.E400', '-1.E400', '2147483648.', '6.283185307179586', '1.E16', '123456789012.'];
const ENTITY = /^#(\d+)\s*=\s*([A-Z0-9_]+)\s*\((.*)\);\s*$/;
// the tokens of an entity's arguments: strings, references, enumerations, numbers, and the rest one character at a time
const TOKEN = /'(?:[^']|'')*'|#\d+|\.[A-Z0-9_]+\.|[-+]?(?:\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?)|[A-Z0-9_]+|./g;

/** An IFC file's text changed: a number, reference, string or list of a line changed, a line taken out, copied or retyped, the file cut short. */
export function mutateIfc(text, r) {
  const lines = text.split('\n');
  const ents = [];
  let maxId = 0;
  lines.forEach((l, i) => { const m = ENTITY.exec(l); if (m) { ents.push(i); maxId = Math.max(maxId, +m[1]); } });
  const types = [...new Set(ents.map((i) => ENTITY.exec(lines[i])[2]))];
  for (let n = howMany(r); n > 0; n--) {
    if (!ents.length) break;
    const li = r.pick(ents), m = ENTITY.exec(lines[li]);
    if (!m) continue;
    const toks = m[3].match(TOKEN) || [];
    const op = r.int(12);
    const at = (pred) => { const xs = toks.map((t, i) => (pred(t) ? i : -1)).filter((i) => i >= 0); return xs.length ? r.pick(xs) : -1; };
    if (op < 4) { const k = at((t) => /^[-+]?[\d.]/.test(t)); if (k >= 0) toks[k] = r.pick(IFC_NUMBERS); }
    else if (op < 6) { const k = at((t) => t[0] === '#'); if (k >= 0) toks[k] = r.pick([`#${m[1]}`, `#${maxId + 1000}`, `#${r.pick(ents.map((i) => ENTITY.exec(lines[i])?.[1] || '1'))}`, '$', '*']); }
    else if (op === 6) { const k = at((t) => t[0] === "'"); if (k >= 0) toks[k] = r.pick(["''", `'${'A'.repeat(70000)}'`, "'\\X2\\D800\\X0\\'", "'\\S\\'", "'''"]); }
    else if (op === 7) { const k = at((t) => t === '(' || t === ')'); if (k >= 0) toks.splice(k, 1); }
    else if (op === 8) {
      // a list made long: its first item repeated
      const k = at((t) => t === '(');
      if (k >= 0) { const end = toks.indexOf(',', k); if (end > k) toks.splice(k + 1, 0, ...Array(r.pick([10, 1000, 20000])).fill(`${toks.slice(k + 1, end).join('')},`)); }
    } else if (op === 9) { lines[li] = r.chance(0.5) ? '' : lines[li]; if (lines[li]) lines.push(lines[li].replace(/^#\d+/, `#${++maxId}`)); continue; }
    else if (op === 10) { lines[li] = `#${m[1]}=${r.pick(types)}(${m[3]});`; continue; }
    else { const k = at((t) => /^\.[A-Z0-9_]+\.$/.test(t)); if (k >= 0) toks[k] = r.pick(['.T.', '.F.', '.U.', '.MILLI.', '.KILO.', '.METRE.', '.RADIAN.', '.NOTDEFINED.', '$']); }
    lines[li] = `#${m[1]}=${m[2]}(${toks.join('')});`;
  }
  let out = lines.join('\n');
  if (r.chance(0.05)) out = out.slice(0, r.int(out.length));
  if (r.chance(0.03)) out = out.replace(/FILE_SCHEMA\(\('[^']*'\)\)/, `FILE_SCHEMA(('${r.pick(['IFC2X3', 'IFC4', 'IFC4X3', 'IFC9', ''])}'))`);
  return out;
}

// ------------------------------------------------------------------ a DXF file's text
const DXF_NUMBERS = ['0', '-0', '1', '-1', '1e-300', '1e300', '-1e300', '1e400', 'nan', 'inf', '2147483647', '-2147483648', '1e16', '6.283185307179586', '1000000'];

/** A DXF file's text changed: a value set to an edge, a count made huge, a pair taken out or copied, an entity copied, a block made to insert itself. */
export function mutateDxf(text, r) {
  const lines = text.split(/\r?\n/);
  const pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([lines[i], lines[i + 1]]);
  for (let n = howMany(r); n > 0; n--) {
    if (!pairs.length) break;
    const k = r.int(pairs.length), [code, value] = pairs[k];
    const c = +code;
    const op = r.int(10);
    if (op < 4 && code.trim() !== '0') pairs[k] = [code, (c >= 70 && c <= 99) || (c >= 270 && c <= 289) ? String(r.pick([...BIG_COUNTS, 0, -1, 65535])) : r.pick(DXF_NUMBERS)];
    else if (op === 4) pairs.splice(k, 1);
    else if (op === 5) pairs.splice(k, 0, ...Array(r.pick([1, 2, 1000])).fill(pairs[k]));
    else if (op === 6 && code.trim() === '0') {
      // an entity copied many times
      let end = k + 1; while (end < pairs.length && pairs[end][0].trim() !== '0') end++;
      const ent = pairs.slice(k, end);
      pairs.splice(end, 0, ...Array.from({ length: r.pick([2, 100, 5000]) }, () => ent).flat());
    } else if (op === 7) {
      // a block that inserts itself, or two that insert each other; an insert repeated in rows and columns
      const blocks = pairs.flatMap((p, i) => (p[0].trim() === '0' && p[1] === 'BLOCK' ? [i] : []));
      if (blocks.length) {
        const bi = r.pick(blocks), name = pairs.slice(bi, bi + 12).find((p) => p[0].trim() === '2')?.[1] || 'B1';
        const other = blocks.length > 1 ? pairs.slice(r.pick(blocks), r.pick(blocks) + 12).find((p) => p[0].trim() === '2')?.[1] : name;
        let end = bi + 1; while (end < pairs.length && pairs[end][0].trim() !== '0') end++;
        pairs.splice(end, 0, ['0', 'INSERT'], ['8', '0'], ['2', r.chance(0.5) ? name : other || name], ['10', '0'], ['20', '0'], ['70', String(r.pick([1, 100, 30000]))], ['71', String(r.pick([1, 100, 30000]))], ['44', '1'], ['45', '1']);
      }
    } else if (op === 8 && value != null) pairs[k] = [code, value + r.pick(['', 'x', '\u0000', '%%c', '\\P'.repeat(1000)])];
    else pairs[k] = [r.pick(['0', '2', '8', '10', '20', '40', '42', '50', '70', '90', '999']), value];
  }
  let out = `${pairs.map((p) => p.join('\n')).join('\n')}\n`;
  if (r.chance(0.05)) out = out.slice(0, r.int(out.length));
  return out;
}
