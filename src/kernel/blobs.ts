// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Blob store: bulky data (linked drawings, imported geometry, object files, images on sheets)
// kept outside the document's records and named by the hash of its content.
//
// The document holds one small record per blob in its `assets` collection, { id: <hash>, size,
// type, name }, and other records refer to the blob by that hash. A change set therefore carries
// the hash and never the data. Where the data lives is the store's business:
//
//   put(data, meta?)   -> hash        data: a string or a Uint8Array
//   has(hash)          -> boolean     is the data here already?
//   get(hash)          -> data | undefined   (what is here now)
//   load(hash)         -> Promise<data | undefined>   (fetches it when it is somewhere else)
//   delete(hash)
//   entries()          -> iterable of [hash, data]
//
// MemoryBlobStore keeps everything in this page; a project file carries its blobs with it (see
// Doc.toJSON and Doc.load). A store that keeps them on a server only has to offer the same calls.

/** A blob's data: text, or bytes. */
export type BlobData = string | Uint8Array;
/** A blob as a project file holds it: text as it is, bytes as base64. */
export interface PackedBlob { text?: string; base64?: string }
/** Where blobs are kept, by the hash of their content (the calls this file's header lists). */
export interface BlobStore {
  put(data: BlobData, meta?: object): string;
  has(hash: string): boolean;
  get(hash: string): BlobData | undefined;
  load(hash: string): Promise<BlobData | undefined>;
  delete(hash: string): void;
  entries(): Iterable<[string, BlobData]>;
}

// ---------------------------------------------------------------- SHA-256 (synchronous, any context)
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const utf8 = new TextEncoder();
export const bytesOf = (data: BlobData | ArrayBuffer) => (typeof data === 'string' ? utf8.encode(data) : data instanceof Uint8Array ? data : new Uint8Array(data));

/** SHA-256 of a string (as UTF-8) or of bytes, in hex. */
export function sha256(data: BlobData | ArrayBuffer) {
  const msg = bytesOf(data);
  const n = msg.length;
  const total = ((n + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(total);
  buf.set(msg);
  buf[n] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, Math.floor(n / 0x20000000));
  dv.setUint32(total - 4, (n << 3) >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (hh + S1 + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  return [...h].map((x) => x.toString(16).padStart(8, '0')).join('');
}

// ---------------------------------------------------------------- base64 for bytes in a project file
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function toBase64(bytes: Uint8Array) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2];
    out += B64[a >> 2] + B64[((a & 3) << 4) | ((b ?? 0) >> 4)] + (b === undefined ? '=' : B64[((b & 15) << 2) | ((c ?? 0) >> 6)]) + (c === undefined ? '=' : B64[c & 63]);
  }
  return out;
}
export function fromBase64(text: string) {
  const clean = text.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = B64.indexOf(clean[i]), b = B64.indexOf(clean[i + 1]), c = B64.indexOf(clean[i + 2] ?? 'A'), d = B64.indexOf(clean[i + 3] ?? 'A');
    out[o++] = (a << 2) | (b >> 4);
    if (i + 2 < clean.length) out[o++] = ((b & 15) << 4) | (c >> 2);
    if (i + 3 < clean.length) out[o++] = ((c & 3) << 6) | d;
  }
  return out;
}

/** A blob as a project file holds it: text as it is, bytes as base64. */
export const packBlob = (data: BlobData): PackedBlob => (typeof data === 'string' ? { text: data } : { base64: toBase64(bytesOf(data)) });
export const unpackBlob = (packed: PackedBlob): BlobData => (packed.text !== undefined ? packed.text : fromBase64(packed.base64 || ''));
export const blobSize = (data: BlobData | ArrayBuffer) => (typeof data === 'string' ? utf8.encode(data).length : bytesOf(data).length);

// ---------------------------------------------------------------- the store that ships with the app
export class MemoryBlobStore implements BlobStore {
  declare data: Map<string, BlobData>;
  constructor() { this.data = new Map(); }
  put(data: BlobData) {
    const hash = sha256(data);
    if (!this.data.has(hash)) this.data.set(hash, data);
    return hash;
  }
  has(hash: string) { return this.data.has(hash); }
  get(hash: string) { return this.data.get(hash); }
  async load(hash: string) { return this.data.get(hash); }
  delete(hash: string) { this.data.delete(hash); }
  entries() { return this.data.entries(); }
}
