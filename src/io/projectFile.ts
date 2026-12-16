// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The project's JSON packed as a file, written and read without ever holding the project as one string.
//
// A project is plain JSON, as it always was (Doc.toJSON). One that holds a lot of imported geometry
// (the triangles of imported meshes: long lists of numbers) is a ZIP of two entries instead:
//   project.json  the same JSON, each long list of numbers replaced by { "$bin": n, "type": "f64", "offset", "length" }
//   geometry.bin  the numbers of those lists, one list after another (little-endian)
// A 200 MB IFC import made a JSON text of 250 MB or more: built in one piece on the page's thread it
// froze the page, and past the browser's longest string (about 512 MB) saving failed outright, and so
// did opening the file again. Here the JSON is made a record at a time, a slice at a time (the page
// keeps answering), the numbers are copied as bytes, and both entries are deflated by the browser's
// own compressor. Reading streams the numbers back into each list. The records stay plain JSON either
// way: what is read back is the same lists of numbers, so change sets, versions and the autosave
// carry them as before.
import { APP_NAME, aApp } from '../ui/brand.js';

export const ZIP_JSON = 'project.json';
export const ZIP_BIN = 'geometry.bin';
const KINDS = { f32: Float32Array, f64: Float64Array, i32: Int32Array, u32: Uint32Array, i16: Int16Array, u16: Uint16Array, u8: Uint8Array, i8: Int8Array };
const kindOf = (a: TypedArray) => (Object.keys(KINDS) as BinType[]).find((k) => a instanceof KINDS[k]) || 'u8';
const isTyped = (v: unknown): v is TypedArray => ArrayBuffer.isView(v) && !(v instanceof DataView);
const yieldNow = () => new Promise<void>((r) => setTimeout(r, 0));
const aborted = (signal: AbortSignal | null | undefined) => { if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError'); };
export const MB = (b: number) => `${(b / 1048576).toFixed(b < 10485760 ? 1 : 0)} MB`;

/** How geometry.bin keeps a list's numbers: 'f64' (plain numbers), or the kind of typed array it was. */
export type BinType = keyof typeof KINDS;
/** A typed array, as a record may hold one (a list of numbers on an ArrayBuffer: not a DataView). */
type TypedArray = ArrayBufferView<ArrayBuffer> & ArrayLike<number | bigint>;
/** A value of the project's JSON as the document gives it: what a record holds (a typed array too, where a document keeps one). */
export type ProjectValue = null | undefined | boolean | number | string | TypedArray | ProjectValue[] | ProjectObject;
/** An object of the project's JSON: the project itself, a collection of records, a record or a value of one. */
export type ProjectObject = { [key: string]: ProjectValue };
/** A value of JSON as a file holds it. */
type Json = null | boolean | number | string | Json[] | JsonObject;
/** An object of JSON as a file holds it. */
type JsonObject = { [key: string]: Json };
/** What a long list becomes in project.json: where its numbers are in geometry.bin. */
export type BinRef = { $bin: number; type: BinType; offset: number; length: number };
/** A long list on its way to geometry.bin: the list, how it is kept, and where. */
interface Bin { v: TypedArray | number[]; type: BinType; offset: number; bytes: number }
/** An entry of a ZIP: its name, its compression (0 stored, 8 deflated), its size unpacked and its bytes as packed. */
export interface ZipEntry { name: string; method: number; size: number; data: Blob }
/** Reports progress: what is being done, in words, and how far it is. */
export type ProgressReport = (step: string, done?: number, total?: number) => void;

/** A list of this many numbers or more goes to geometry.bin (shorter ones stay in the JSON). */
export const LONG_LIST = 3000;
/** The file is a ZIP from this many numbers in long lists (8 MB of geometry); a smaller project stays plain JSON. */
export const ZIP_FROM = 1 << 20;
/** A plain project up to this size is handed back as text (packProject's `text`), larger ones as a Blob. */
const TEXT_MAX = 64 << 20;

// a long list of finite numbers (the triangles of an imported mesh)
function longNumbers(v: unknown): v is number[] {
  if (!Array.isArray(v) || v.length < LONG_LIST) return false;
  for (let i = 0; i < v.length; i++) { const x = v[i]; if (typeof x !== 'number' || !Number.isFinite(x)) return false; }
  return true;
}

// ------------------------------------------------------------------ writing
// A record with its long lists of numbers swapped for references (the record itself when it has none).
function swapLists(v: ProjectValue, bins: Bin[], state: { bytes: number }): ProjectValue {
  if (v === null || typeof v !== 'object') return v;
  if (isTyped(v) || longNumbers(v)) {
    const type = isTyped(v) ? kindOf(v) : 'f64';
    const bytes = isTyped(v) ? v.byteLength : v.length * 8;
    state.bytes += (8 - (state.bytes % 8)) % 8; // every list 8-byte aligned
    const ref: BinRef = { $bin: bins.length, type, offset: state.bytes, length: v.length };
    bins.push({ v, type, offset: state.bytes, bytes });
    state.bytes += bytes;
    return ref;
  }
  let out = v;
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) {
      const x = v[i];
      if (x !== null && typeof x === 'object') { const y = swapLists(x, bins, state); if (y !== x) { if (out === v) out = v.slice(); (out as ProjectValue[])[i] = y; } }
    }
    return out;
  }
  for (const k in v) {
    const x = v[k];
    if (x !== null && typeof x === 'object') { const y = swapLists(x, bins, state); if (y !== x) { if (out === v) out = { ...v }; (out as ProjectObject)[k] = y; } }
  }
  return out;
}

// How many numbers the project's long lists hold (whether it is to be a ZIP).
function longListNumbers(json: ProjectObject) {
  let n = 0;
  const walk = (v: ProjectValue) => {
    if (v === null || typeof v !== 'object') return;
    if (isTyped(v)) { n += v.length; return; }
    if (Array.isArray(v)) {
      if (v.length >= LONG_LIST && typeof v[0] === 'number') { n += v.length; return; }
      for (const x of v) if (x !== null && typeof x === 'object') walk(x);
      return;
    }
    for (const k in v) { const x = v[k]; if (x !== null && typeof x === 'object') walk(x); }
  };
  for (const key of Object.keys(json)) if (json[key] && typeof json[key] === 'object') walk(json[key]);
  return n;
}

const isPlainObject = (v: ProjectValue): v is ProjectObject => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * The project's JSON (what Doc.toJSON gives) as Blob parts (strings of a few MB), made a record at a time
 * with pauses for the page, and, when `binary`, its long lists of numbers apart.
 * -> { parts, bins, binBytes, records }
 */
export async function projectParts(json: ProjectObject, { onProgress, signal, sliceMs = 25, binary = false }: { onProgress?: (done: number, total: number) => void, signal?: AbortSignal, sliceMs?: number, binary?: boolean } = {}) {
  const bins: Bin[] = [], state = { bytes: 0 };
  const parts: string[] = [];
  let chunk: string[] = [], chunkLen = 0;
  const flush = () => { if (chunk.length) { parts.push(chunk.join('')); chunk = []; chunkLen = 0; } };
  const put = (s: string) => { chunk.push(s); chunkLen += s.length; if (chunkLen > 4 << 20) flush(); };
  // the records as they are now (an edit made while the file is written replaces a record, never changes one)
  const keys = Object.keys(json);
  const total = keys.reduce((s, k) => s + (isPlainObject(json[k]) ? Object.keys(json[k]).length : 1), 0);
  let done = 0, t = performance.now();
  const tick = async () => {
    done++;
    if (performance.now() - t > sliceMs) {
      onProgress?.(done, total);
      await yieldNow();
      aborted(signal);
      t = performance.now();
    }
  };
  put('{');
  let firstKey = true;
  for (const key of keys) {
    const value = json[key];
    if (!isPlainObject(value)) {
      const text = JSON.stringify(value);
      if (text === undefined) continue;
      put(`${firstKey ? '' : ','}${JSON.stringify(key)}:${text}`);
      firstKey = false;
      await tick();
      continue;
    }
    // a collection of records (or the shapes and blobs a file carries): one entry at a time
    put(`${firstKey ? '' : ','}${JSON.stringify(key)}:{`);
    firstKey = false;
    let first = true;
    for (const id of Object.keys(value)) {
      const text = JSON.stringify(binary ? swapLists(value[id], bins, state) : value[id]);
      if (text === undefined) continue;
      put(`${first ? '' : ','}${JSON.stringify(id)}:${text}`);
      first = false;
      await tick();
    }
    put('}');
  }
  if (bins.length) put(`,"geometry":{"entry":"${ZIP_BIN}","bytes":${state.bytes},"lists":${bins.length}}`);
  put('}');
  flush();
  return { parts, bins, binBytes: state.bytes, records: total };
}

// CRC-32 (ZIP), a table at a time.
let CRC_TABLE: Int32Array | null = null;
function crcTable() {
  if (CRC_TABLE) return CRC_TABLE;
  CRC_TABLE = new Int32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC_TABLE[n] = c; }
  return CRC_TABLE;
}
function crcUpdate(crc: number, bytes: ArrayLike<number>) {
  const T = crcTable();
  let c = crc ^ -1;
  for (let i = 0; i < bytes.length; i++) c = T[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return c ^ -1;
}
export function crc32(bytes: ArrayLike<number>) { return crcUpdate(0, bytes) >>> 0; }

// The CRC of a Blob, read in slices with pauses between them.
async function blobCRC(blob: Blob, signal: AbortSignal | undefined) {
  let crc = 0;
  for (let o = 0; o < blob.size; o += 8 << 20) {
    crc = crcUpdate(crc, new Uint8Array(await blob.slice(o, o + (8 << 20)).arrayBuffer()));
    aborted(signal);
    await yieldNow();
  }
  return crc >>> 0;
}

async function deflate(blob: Blob) {
  if (typeof CompressionStream !== 'function') return null;
  try { return await new Response(blob.stream().pipeThrough(new CompressionStream('deflate-raw'))).blob(); } catch { return null; }
}

/**
 * A ZIP (no ZIP64: entries and file under 4 GB) of { name, blob } entries.
 */
export async function zip(entries: readonly { name: string, blob: Blob }[], { signal, compress = true, onProgress }: { signal?: AbortSignal, compress?: boolean, onProgress?: (done: number, total: number) => void } = {}) {
  const enc = new TextEncoder();
  const out: BlobPart[] = [], central: (DataView<ArrayBuffer> | Uint8Array<ArrayBuffer>)[] = [];
  let offset = 0;
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (let i = 0; i < entries.length; i++) {
    const { name, blob } = entries[i];
    onProgress?.(i, entries.length);
    const crc = await blobCRC(blob, signal);
    // large entries are compressed when a sample shows it is worth the time (noisy numbers are not)
    let worth = compress;
    if (worth && blob.size > (8 << 20)) {
      const probe = await deflate(blob.slice(0, 4 << 20));
      worth = !!probe && probe.size < 0.8 * (4 << 20);
    }
    const packed = worth ? await deflate(blob) : null;
    aborted(signal);
    const method = packed && packed.size < blob.size ? 8 : 0;
    const data = packed && method === 8 ? packed : blob;
    if (blob.size >= 0xffffffff || data.size >= 0xffffffff || offset >= 0xffffffff) throw new Error('The project is too large for one file (over 4 GB).');
    const nm = enc.encode(name);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true); local.setUint16(8, method, true);
    local.setUint16(10, dosTime, true); local.setUint16(12, dosDate, true); local.setUint32(14, crc, true);
    local.setUint32(18, data.size, true); local.setUint32(22, blob.size, true); local.setUint16(26, nm.length, true); local.setUint16(28, 0, true);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true); cd.setUint16(10, method, true);
    cd.setUint16(12, dosTime, true); cd.setUint16(14, dosDate, true); cd.setUint32(16, crc, true); cd.setUint32(20, data.size, true); cd.setUint32(24, blob.size, true);
    cd.setUint16(28, nm.length, true); cd.setUint32(42, offset, true);
    central.push(cd, nm);
    out.push(local, nm, data);
    offset += 30 + nm.length + data.size;
  }
  const cdSize = central.reduce((s, x) => s + x.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  return new Blob([...out, ...central, end], { type: 'application/zip' });
}

// The bytes of a list as the file keeps it (little-endian, as typed arrays are on every platform the app runs on).
function binBytes({ v, type }: Bin) {
  if (isTyped(v)) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  const a = new KINDS[type](v.length);
  a.set(v);
  return new Uint8Array(a.buffer);
}

/**
 * The project (what Doc.toJSON gives) as a file: plain JSON, or a ZIP when it holds a lot of imported
 * geometry. A Blob; with `text: true`, a plain project small enough is handed back as its text.
 * opts: { onProgress(text, done, total), signal, compress, text }
 */
export async function packProject(json: ProjectObject, opts: { onProgress?: (text: string, done: number, total: number) => void, signal?: AbortSignal, compress?: boolean, text?: boolean } = {}): Promise<Blob | string> {
  const { onProgress, signal, compress = true } = opts;
  const binary = longListNumbers(json) >= ZIP_FROM;
  const { parts, bins, binBytes: size } = await projectParts(json, { signal, binary, onProgress: (d, t) => onProgress?.('Writing the project', d, t) });
  if (!bins.length) {
    if (opts.text && parts.reduce((s, p) => s + p.length, 0) <= TEXT_MAX) return parts.join('');
    return new Blob(parts, { type: 'application/json' });
  }
  const jsonBlob = new Blob(parts, { type: 'application/json' });
  // geometry: the lists' bytes, at the offsets their references say
  const binParts: Uint8Array<ArrayBuffer>[] = [];
  let at = 0, last = performance.now();
  for (const b of bins) {
    if (b.offset > at) { binParts.push(new Uint8Array(b.offset - at)); at = b.offset; }
    binParts.push(binBytes(b));
    at += b.bytes;
    if (performance.now() - last > 25) { await yieldNow(); aborted(signal); last = performance.now(); }
  }
  if (at !== size) throw new Error('geometry size mismatch');
  const bin = new Blob(binParts, { type: 'application/octet-stream' });
  return zip([{ name: ZIP_JSON, blob: jsonBlob }, { name: ZIP_BIN, blob: bin }], { signal, compress, onProgress: (i, n) => onProgress?.('Compressing', i, n) });
}

// ------------------------------------------------------------------ reading
export async function isZipFile(blob: Blob) {
  const b = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
  return b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
}

const damaged = (what: string) => new Error(`the file is damaged (${what})`);

/**
 * The entries of a ZIP Blob, read from its central directory: { name -> { name, method, size, data (Blob
 * slice) } }, in the directory's order. Entries whose data overlap, or lie past the end of the file or
 * in the directory, make it a damaged file: each entry is its own bytes, read once.
 */
export async function zipEntries(blob: Blob) {
  const tailLen = Math.min(blob.size, 65557);
  const tail = new Uint8Array(await blob.slice(blob.size - tailLen).arrayBuffer());
  const dv = new DataView(tail.buffer);
  let end = -1;
  for (let i = tail.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw damaged('no ZIP directory');
  const count = dv.getUint16(end + 10, true), cdSize = dv.getUint32(end + 12, true), cdOff = dv.getUint32(end + 16, true);
  if (cdOff + cdSize > blob.size) throw damaged('its ZIP directory is past its end');
  const cd = new DataView(await blob.slice(cdOff, cdOff + cdSize).arrayBuffer());
  const dec = new TextDecoder();
  const out = new Map<string, ZipEntry>(), spans: [number, number][] = [];
  let p = 0;
  for (let n = 0; n < count && p + 46 <= cd.byteLength && cd.getUint32(p, true) === 0x02014b50; n++) {
    const method = cd.getUint16(p + 10, true), csize = cd.getUint32(p + 20, true), size = cd.getUint32(p + 24, true);
    const nl = cd.getUint16(p + 28, true), xl = cd.getUint16(p + 30, true), cl = cd.getUint16(p + 32, true), local = cd.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, Math.min(nl, cd.byteLength - p - 46)));
    p += 46 + nl + xl + cl;
    const lh = new DataView(await blob.slice(local, local + 30).arrayBuffer());
    if (lh.byteLength < 30 || lh.getUint32(0, true) !== 0x04034b50) throw damaged('bad ZIP entry');
    const start = local + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
    if (start + csize > cdOff) throw damaged('a ZIP entry runs past its data');
    spans.push([local, start + csize]);
    out.set(name, { name, method, size, data: blob.slice(start, start + csize) });
  }
  spans.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < spans.length; i++) if (spans[i][0] < spans[i - 1][1]) throw damaged('its ZIP entries overlap');
  return out;
}

// The bytes of an entry, counted as they are inflated: past the size the ZIP's directory gives it (the
// size the memory needed was worked out from; at most 4 GB, the most its 32-bit field holds), the file is
// damaged and reading stops.
function capped(stream: ReadableStream<Uint8Array>, max: number) {
  let n = 0;
  return stream.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, ctl) {
      n += chunk.byteLength;
      if (n > max) ctl.error(damaged('a ZIP entry is larger than it says'));
      else ctl.enqueue(chunk);
    },
  }));
}

/** An entry's bytes as a stream (stored or deflated), never more than the size it says it has. */
export function entryStream(e: ZipEntry) {
  const max = e.size;
  if (e.method === 0) return capped(e.data.stream(), max);
  if (e.method === 8) {
    if (typeof DecompressionStream !== 'function') throw new Error('this browser cannot read compressed files (it has no DecompressionStream); use a current Chrome, Edge, Firefox or Safari');
    return capped(e.data.stream().pipeThrough(new DecompressionStream('deflate-raw')), max);
  }
  throw new Error(`the file uses an unsupported compression (method ${e.method})`);
}

// A list read back: plain numbers, as the records keep them. Float32 lists (files written by builds that
// kept imported meshes as Float32Arrays) are rounded to a hundredth of a millimetre, as imports are.
function plainList(a: ArrayLike<number>, type: BinType) {
  const out: number[] = new Array(a.length);
  if (type === 'f32') for (let i = 0; i < a.length; i++) out[i] = Math.round(a[i] * 100) / 100;
  else for (let i = 0; i < a.length; i++) out[i] = a[i];
  return out;
}

// the kind of numbers a reference names (f64 where it names none)
const kindOfRef = (r: BinRef) => (r.type === undefined ? Float64Array : Object.hasOwn(KINDS, r.type) ? KINDS[r.type] : null);

// Put each list's numbers where the JSON references them, streaming geometry.bin (no second copy of it).
// total: geometry.bin's size. Every reference is checked before any list is made: a whole number of
// numbers of a known kind, within geometry.bin and clear of the others.
// The entry of the ZIP a compact file's geometry is in: what its project data names ("geometry": { "entry" }), or geometry.bin.
function entryOf(geometry: Json): string {
  const entry = geometry && typeof geometry === 'object' && !Array.isArray(geometry) ? geometry.entry : null;
  if (!entry) return ZIP_BIN;
  if (typeof entry !== 'string') throw new Error('the file is damaged (the entry its geometry is in has no name)');
  return entry;
}

async function fillGeometry(json: JsonObject, stream: ReadableStream<Uint8Array>, signal: AbortSignal | null | undefined, total: number) {
  const refs: { o: Json[] | JsonObject, k: number | string, r: BinRef }[] = [];
  const walk = (v: Json) => {
    if (v === null || typeof v !== 'object') return;
    if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) { const x = v[i]; if (x && typeof x === 'object' && '$bin' in x) refs.push({ o: v, k: i, r: x as BinRef }); else walk(x); } return; }
    for (const k in v) { const x = v[k]; if (x && typeof x === 'object' && '$bin' in x) refs.push({ o: v, k, r: x as BinRef }); else walk(x); }
  };
  for (const key of Object.keys(json)) if (key !== 'geometry') walk(json[key]);
  refs.sort((a, b) => a.r.offset - b.r.offset);
  let end = 0;
  for (const { r } of refs) {
    const K = kindOfRef(r);
    if (!K || !Number.isSafeInteger(r.offset) || !Number.isSafeInteger(r.length) || r.offset < end || r.length < 0) throw damaged('a list of its geometry is not where it says');
    end = r.offset + r.length * K.BYTES_PER_ELEMENT;
    if (!(end <= total)) throw damaged('a list of its geometry runs past the geometry');
  }
  const reader = stream.getReader();
  let pos = 0, i = 0, cur: InstanceType<(typeof KINDS)[BinType]> | null = null, curBytes = new Uint8Array(0), curStart = 0; // (curBytes: set with cur, before it is read)
  const place = () => {
    if (!cur) throw damaged('a list of its geometry is missing');
    (refs[i].o as JsonObject)[refs[i].k] = plainList(cur, refs[i].r.type); i++;
  };
  const start = () => {
    while (i < refs.length) {
      const { r } = refs[i];
      const K = kindOfRef(r); // (every reference was checked above)
      if (!K) throw damaged('a list of its geometry is not where it says');
      cur = new K(r.length);
      curBytes = new Uint8Array(cur.buffer);
      curStart = r.offset;
      if (curBytes.length) return;
      place(); // an empty list
    }
    cur = null;
  };
  start();
  let last = performance.now();
  while (cur) {
    const { value, done } = await reader.read();
    if (done) break;
    let c = 0;
    while (cur && c < value.length) {
      const at = pos + c;
      if (at < curStart) { c += Math.min(curStart - at, value.length - c); continue; }
      const into = at - curStart, n = Math.min(curBytes.length - into, value.length - c);
      curBytes.set(value.subarray(c, c + n), into);
      c += n;
      if (into + n === curBytes.length) { place(); start(); }
    }
    pos += value.length;
    if (performance.now() - last > 25) { aborted(signal); await yieldNow(); last = performance.now(); }
  }
  try { reader.cancel(); } catch { /* done */ }
  if (cur || i < refs.length) throw new Error('the file is incomplete (its geometry ends early)');
}

// A stream that tells how many of its `total` bytes have gone through (the progress panel).
function counted(stream: ReadableStream<Uint8Array>, total: number, report: ((done: number, total: number) => void) | null) {
  if (!report) return stream;
  let n = 0, last = 0;
  return stream.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, ctl) {
      n += chunk.byteLength;
      const now = performance.now();
      if (now - last > 100) { last = now; report(n, total); }
      ctl.enqueue(chunk);
    },
  }));
}

/**
 * The project JSON of a file packProject wrote. Throws an Error that says what is wrong with the file.
 * opts: { signal, onProgress(step, done, total) (step: what it is doing, in words), inner: which entry of a
 * .zip someone made around such a file is it (a RegExp of its name; default: a .json one) }.
 */
export async function readProject(blob: Blob, opts: ReadOpts = {}): Promise<unknown> { return readProjectIn(blob, opts, 0); }

/** How readProject reads: see there. */
export interface ReadOpts { signal?: AbortSignal | null, onProgress?: ProgressReport, inner?: RegExp }

// depth: how many ZIPs the file was in (a project is read from one ZIP made around it, no deeper)
async function readProjectIn(blob: Blob, opts: ReadOpts, depth: number): Promise<unknown> {
  const say = opts.onProgress || null;
  if (!(await isZipFile(blob))) {
    let text: string;
    try { text = await new Response(counted(blob.stream(), blob.size, say && ((d, t) => say('Reading the file', d, t)))).text(); } catch (e) {
      if (e instanceof RangeError) throw new Error(`it is saved as plain text and is too large for a browser to read in one piece (over about 500 MB); saved again by this version of ${APP_NAME}, a large project is written in a compact form that opens`);
      throw new Error(`it could not be read (${(e as Error).message})`);
    }
    say?.(`Reading the project data (${Math.round(blob.size / 1048576)} MB of text, one step)`);
    await yieldNow(); // let the panel show that before the step
    let json: Json;
    try { json = JSON.parse(text); } catch (e) {
      if (e instanceof RangeError) throw new Error(`it is saved as plain text and is too large for a browser to read in one piece (over about 500 MB); saved again by this version of ${APP_NAME}, a large project is written in a compact form that opens`);
      throw new Error(`it is not ${aApp()} project (not valid JSON)`);
    }
    // the project data of a compact file, taken out of it: its geometry is in the file it came from, not here
    if (isPlainObject(json) && json.geometry) throw new Error(`it is only the project data of a compact ${APP_NAME} file, whose geometry (${entryOf(json.geometry)}) is not with it: open the whole file it came from`);
    return json;
  }
  const entries = await zipEntries(blob);
  const je = entries.get(ZIP_JSON);
  if (!je) {
    // a .zip someone made around a project file: the first project inside
    const inner = [...entries.keys()].find((n) => (opts.inner || /\.json$/i).test(n));
    if (!inner) throw new Error(`it is a ZIP without ${aApp()} project inside`);
    if (depth > 0) throw new Error(`it is a ZIP in a ZIP without ${aApp()} project (a project is read from one ZIP made around it, no deeper)`);
    const ie = entries.get(inner);
    if (!ie) throw new Error(`it is a ZIP without ${aApp()} project inside`);
    return readProjectIn(await new Response(entryStream(ie)).blob(), opts, depth + 1);
  }
  const jtext = await new Response(counted(entryStream(je), je.size, say && ((d, t) => say('Unpacking the project', d, t)))).text();
  say?.('Reading the project data');
  await yieldNow();
  let json: Json;
  try { json = JSON.parse(jtext); } catch { throw new Error('the file is damaged (its project data is not valid JSON)'); }
  if (isPlainObject(json) && json.geometry) {
    const be = entries.get(entryOf(json.geometry));
    if (!be) throw new Error('the file is incomplete (its geometry is missing)');
    await fillGeometry(json, counted(entryStream(be), be.size, say && ((d, t) => say('Reading the geometry', d, t))), opts.signal, be.size);
    delete json.geometry;
  }
  return json;
}
