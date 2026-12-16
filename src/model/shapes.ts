// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The shape saved for an element, so that an edition without its plugin can draw it.
//
// Which plugins have the shapes of their elements saved is for the edition that saves to say: the
// settings of the kernel's own part in its manifest, "kernel": { "shapes": [plugin ids] }.
// A class can ask for its box alone (`shape: 'box'` in categories.register): what is hidden
// inside its host anyway, or too heavy to carry.
//
// A shape is the element's display parts at medium detail:
//   { b: [minX, minY, minZ, maxX, maxY, maxZ], parts: [{ m: material id, d: base64 }] }
// positions in model millimetres as 16-bit steps across the box b (little-endian, three numbers
// a corner, nine a triangle); a box alone has no parts. Shapes are no part of the document
// (they are worked out from it): a project file carries them beside its collections, in
// `shapes`, written by saveShapes when the project is saved to a file. The shapes a file came
// with are kept for the elements whose plugin is not loaded (doc.shapes) and written back.
import { categories } from '../kernel/api.js';
import { partsFor } from '../geometry/solids.js';
import type { Doc } from './doc.js';
import type { Regen } from '../geometry/regen.js';

/** A saved shape: its box b, and its parts, each a material id m and its positions packed as base64 d (none: the box alone). */
export interface Shape {
  b: number[];
  parts?: { m: string; d: string }[];
}

/** Display parts as a shape is packed from: a material, and the corners of its triangles (three numbers a corner, nine a triangle). */
export interface ShapePart {
  mat?: string;
  pos: ArrayLike<number>;
}

let named: Set<string> = new Set();
/** The plugins whose elements get their shapes saved (the edition's setting). */
export function setShapePlugins(ids: unknown): void { named = new Set(Array.isArray(ids) ? ids : []); }
export const shapePlugins = (): string[] => [...named];

// (apply takes the bytes as they are: any array-like will do)
const toBase64 = (bytes: Uint8Array): string => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000) as unknown as number[]); return btoa(s); };
const fromBase64 = (text: string): Uint8Array => { const s = atob(text); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; };

/** Pack display parts ([{ mat, pos }], millimetres) into a shape; boxOnly keeps the box alone. Null when there is nothing. */
export function packShape(parts: readonly ShapePart[], boxOnly = false): Shape | null {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  let n = 0;
  for (const p of parts) {
    for (let i = 0; i < p.pos.length; i++) { const v = p.pos[i], k = i % 3; if (v < b[k]) b[k] = v; if (v > b[k + 3]) b[k + 3] = v; }
    n += p.pos.length;
  }
  if (!n || !b.every(Number.isFinite)) return null;
  const box = b.map((v) => Math.round(v * 100) / 100);
  if (boxOnly) return { b: box };
  const span = [box[3] - box[0], box[4] - box[1], box[5] - box[2]];
  return {
    b: box,
    parts: parts.filter((p) => p.pos.length).map((p) => {
      const bytes = new Uint8Array(p.pos.length * 2);
      for (let i = 0; i < p.pos.length; i++) {
        const k = i % 3;
        const q = span[k] > 0 ? Math.max(0, Math.min(65535, Math.round(((p.pos[i] - box[k]) / span[k]) * 65535))) : 0;
        bytes[i * 2] = q & 255; bytes[i * 2 + 1] = q >> 8;
      }
      return { m: p.mat || 'm-default', d: toBase64(bytes) };
    }),
  };
}

// the twelve triangles of a box
function boxPos(b: number[]): number[] {
  const [x0, y0, z0, x1, y1, z1] = b;
  const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const pos: number[] = [];
  for (const [i, j, k, l] of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) pos.push(...c[i], ...c[j], ...c[k], ...c[i], ...c[k], ...c[l]);
  return pos;
}

/** The display parts of a saved shape: [{ mat, pos }] in millimetres (a box where the shape is its box alone). */
export function unpackShape(shape: Shape | null | undefined): { mat: string; pos: number[] }[] {
  if (!shape || !Array.isArray(shape.b) || shape.b.length !== 6) return [];
  const b = shape.b;
  if (!Array.isArray(shape.parts) || !shape.parts.length) return [{ mat: 'm-default', pos: boxPos(b) }];
  const span = [b[3] - b[0], b[4] - b[1], b[5] - b[2]];
  return shape.parts.map((p) => {
    const bytes = fromBase64(p.d);
    const pos: number[] = new Array(bytes.length / 2);
    for (let i = 0; i < pos.length; i++) { const k = i % 3; pos[i] = b[k] + ((bytes[i * 2] | (bytes[i * 2 + 1] << 8)) / 65535) * span[k]; }
    return { mat: p.m || 'm-default', pos };
  });
}

/**
 * The shapes to save with a project: Map(element id -> shape), for the elements of the plugins
 * the edition names (or of `plugins`), from their geometry as it is now.
 */
export function saveShapes(doc: Doc, regen: Regen | null | undefined, plugins: Iterable<string> | null = named): Map<string, Shape> {
  const want = plugins instanceof Set ? plugins : new Set(plugins || []);
  const out = new Map<string, Shape>();
  if (!want.size || !regen) return out;
  for (const el of doc.elements()) {
    const def = categories.get(el.cat);
    if (!def || el.viewId || !want.has(def.plugin)) continue;
    let parts: ShapePart[] = [];
    try { parts = (partsFor(el, regen.get(el.id), 'medium') || []).filter((p) => p.pos?.length) as ShapePart[]; } catch { parts = []; }
    const shape = parts.length ? packShape(parts, def.shape === 'box') : null;
    if (shape) out.set(el.id, shape);
  }
  return out;
}
