// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Elements of a plugin that is not loaded. Their class is not registered, so their records stay as
// they are and are saved back unchanged. As with imported geometry, they are drawn from the shape
// saved for them (./shapes.js) in 3D, plans and sections; they can be picked, hidden, isolated,
// printed and deleted; Properties shows their own values read-only; IFC writes them as proxies.
// They cannot be made here, and their own properties cannot be changed.
//
// A move, rotation, mirror, rise or copy cannot change their own fields, which only the plugin can
// read, so it is kept on the record as `pendingTransform`: a 4x4 matrix, sixteen numbers row by row
// (a turn about the vertical or a mirror, and a move in plan and height), composed with any earlier
// one; the shape is drawn through it. `needsRegen: true` marks one whose host changed shape without
// carrying it. Where the plugin is loaded, the class's own rules apply both as the project opens,
// and the fields are taken off (settlePending in ./ops.js).
import { categories } from '../kernel/api.js';
import { unpackShape } from './shapes.js';
import type { Doc, ElementRec, Rec, ViewRec } from './doc.js';
import type { CategoryDef as Category } from '../plugin-api/declared.js';

/** A transform in plan: a point [x, y] to where it goes. */
export type PlanFn = (p: [x: number, y: number]) => ArrayLike<number>;

/** Is this element of a class that is not registered: its plugin is not loaded? */
export const isForeign = (el: ElementRec | null | undefined): boolean => !!el?.cat && !categories.has(el.cat);

/** The plugin a class belongs to: the one that registered it, else the one the project recorded (null when neither). */
export const ownerOf = (doc: Doc | null | undefined, cat: string): string | null => categories.get(cat)?.plugin || doc?.fileClasses?.[cat] || null;

/**
 * What a class's definition says that an edition without its plugin needs to treat its elements as the plugin
 * would: saved with the project for the classes of its elements (meta.plugins.traits), and read back where the
 * plugin is not loaded. Plain values only: whether they can go into a group and the switch that stops a click
 * selecting them, a tag's offset from its host, whether the parts of a plan share them, the field Flip turns,
 * how Walk treats them and draws them on its map, whether they go with their host when it is copied, are drawn
 * without edges in 3D, and show through their host (where the class says so in every view).
 */
export const TRAITS = ['groupable', 'selectSwitch', 'hostOffset', 'partShared', 'flipField', 'walk', 'walkMap', 'copiesWithHost', 'edges3d', 'xrayHost'] as const;
export type Trait = typeof TRAITS[number];
const isPlain = (v: unknown): v is { [field: string]: unknown } => !!v && typeof v === 'object' && !Array.isArray(v);
// What a file says of its classes' traits, as a file gives it (anyone's): for each class, the known traits whose
// values are plain (a string, a number, true or false, or an object of those, Walk's map layer)
export function readTraits(v: unknown): { [cat: string]: { [key: string]: unknown } } {
  const out: { [cat: string]: { [key: string]: unknown } } = Object.create(null);
  if (!isPlain(v)) return out;
  const plain = (x: unknown): boolean => ['string', 'number', 'boolean'].includes(typeof x)
    || (Array.isArray(x) ? x.every((y) => y === null || plain(y)) : isPlain(x) && Object.values(x).every(plain));
  for (const [cat, t] of Object.entries(v)) {
    if (cat === '__proto__' || !isPlain(t)) continue;
    const keep: { [key: string]: unknown } = {};
    for (const k of TRAITS) if (Object.hasOwn(t, k) && plain(t[k])) keep[k] = t[k];
    if (Object.keys(keep).length) out[cat] = keep;
  }
  return out;
}
/** What a class says of `key`: its definition where its plugin is loaded, else what the project saved of it (doc: a Doc, or the one a plugin is handed). */
export const classTrait = <K extends Trait>(doc: object | null | undefined, cat: string | null | undefined, key: K): Category[K] | undefined => {
  if (!cat) return undefined;
  const def = categories.get(cat);
  if (def) return def[key];
  return (doc as Pick<Doc, 'fileTraits'> | null | undefined)?.fileTraits?.[cat]?.[key] as Category[K] | undefined;
};
/** Does an element of this class show through its host in this view (CategoryDef.xrayHost)? */
export const showsThrough = (doc: object | null | undefined, cat: string | null | undefined, view: ViewRec): boolean => {
  const x = classTrait(doc, cat, 'xrayHost');
  return x === true || (typeof x === 'function' && !!x(view));
};
/** The classes that say `key`: those registered here, and those the project saved it of. */
export function classesWith(doc: object | null | undefined, key: Trait): string[] {
  const out = categories.keys().filter((c) => categories.get(c)?.[key] !== undefined);
  const file = (doc as Pick<Doc, 'fileTraits'> | null | undefined)?.fileTraits || {};
  for (const c in file) if (!categories.has(c) && file[c][key] !== undefined) out.push(c);
  return out;
}
/** The traits of a registered class worth saving: the ones its definition says, not those it leaves to the core. */
export function traitsOf(cat: string): { [key: string]: unknown } | null {
  const def = categories.get(cat);
  if (!def) return null;
  const out: { [key: string]: unknown } = {};
  for (const k of TRAITS) if (def[k] !== undefined && typeof def[k] !== 'function') out[k] = def[k];
  return Object.keys(out).length ? out : null;
}

/**
 * What a project saves of the classes of its elements that plugins brought: which plugin each belongs to, so that an
 * edition without the plugin can say which it needs, and the traits of each (above): the classes registered here, and
 * what the file opened said of the others.
 */
export function savedClasses(elements: Iterable<ElementRec>, fileClasses: { [cat: string]: string }, fileTraits: { [cat: string]: { [key: string]: unknown } }) {
  const classes: { [cat: string]: string } = {};
  const traits: { [cat: string]: { [key: string]: unknown } } = {};
  for (const el of elements) {
    if (!el.cat || el.cat in classes) continue;
    const owner = categories.get(el.cat)?.plugin || fileClasses[el.cat];
    if (!owner || owner === 'kernel') continue;
    classes[el.cat] = owner;
    const t = categories.has(el.cat) ? traitsOf(el.cat) : fileTraits[el.cat];
    if (t) traits[el.cat] = t;
  }
  return { classes, traits };
}

/** What stands for the class of such an element in a title: "Requires <the plugin's id>". */
export const requiresLabel = (doc: Doc | null | undefined, el: ElementRec | null | undefined): string => {
  const owner = ownerOf(doc, el?.cat ?? '');
  return owner ? `Requires ${owner}` : 'Requires a plugin that is not loaded';
};

export const IDENTITY = Object.freeze([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
/** The matrix of a transform in plan, fn(point) -> point (a move, a rotation about a point, a mirror about a line), and a rise dz. */
export function planMatrix(fn: PlanFn, dz = 0): number[] {
  const o = fn([0, 0]), x = fn([1, 0]), y = fn([0, 1]);
  return [x[0] - o[0], y[0] - o[0], 0, o[0], x[1] - o[1], y[1] - o[1], 0, o[1], 0, 0, 1, dz, 0, 0, 0, 1];
}
/** A after B, as one matrix. */
export function composeTransforms(A: ArrayLike<number>, B: ArrayLike<number>): number[] {
  const out: number[] = new Array(16);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { let v = 0; for (let k = 0; k < 4; k += 1) v += A[r * 4 + k] * B[4 * k + c]; out[r * 4 + c] = v; }
  // (turns to twelve places, moves to a thousandth of a millimetre: what is added up over many edits stays tidy)
  return out.map((v, i) => (i % 4 === 3 ? Math.round(1000 * v) / 1000 : Math.round(v * 1e12) / 1e12) + 0);
}
/** What a transform in plan and a rise add to the record of an element whose plugin is not loaded. */
export const pendingPatch = (el: Rec, fn: PlanFn, dz = 0): { pendingTransform: number[] } => ({ pendingTransform: composeTransforms(planMatrix(fn, dz), Array.isArray(el.pendingTransform) && el.pendingTransform.length === 16 ? el.pendingTransform : IDENTITY) });
/** A pending transform taken apart: { fn (the transform in plan), rot (radians; 0 for a mirror), mirror (the angle of its axis, or null), dz }. */
export function readTransform(M: ArrayLike<number>): { fn: (q: ArrayLike<number>) => number[]; rot: number; mirror: number | null; dz: number } {
  const fn = (q: ArrayLike<number>) => [M[0] * q[0] + M[1] * q[1] + M[3], M[4] * q[0] + M[5] * q[1] + M[7]];
  const mirrored = M[0] * M[5] - M[1] * M[4] < 0;
  const ang = Math.atan2(M[4], M[0]);
  return { fn, rot: mirrored || Math.abs(ang) < 1e-9 ? 0 : ang, mirror: mirrored ? ang / 2 : null, dz: M[11] || 0 };
}

/**
 * The geometry of an element whose plugin is not loaded, from its saved shape: the same form as
 * imported geometry ({ pos, mat, z0, z1, bbox, sig }) with its parts, or null where no shape was
 * saved for it (it is then not drawn).
 */
export function foreignGeo(doc: Doc, el: Rec) {
  const shape = doc.shapes?.get(el.id);
  if (!shape) return null;
  const parts = unpackShape(shape);
  // (moved, turned, mirrored or copied since: drawn through what is pending on its record)
  const M = Array.isArray(el.pendingTransform) && el.pendingTransform.length === 16 ? el.pendingTransform : null;
  if (M) {
    const flip = M[0] * M[5] - M[1] * M[4] < 0; // a mirror turns every triangle over: its corners are swapped back
    for (const p of parts) {
      const q = p.pos;
      for (let i = 0; i < q.length; i += 3) { const x = q[i], y = q[i + 1]; q[i] = M[0] * x + M[1] * y + M[3]; q[i + 1] = M[4] * x + M[5] * y + M[7]; q[i + 2] += M[11]; }
      if (flip) for (let i = 0; i < q.length; i += 9) for (let k = 0; k < 3; k++) { const t = q[i + 3 + k]; q[i + 3 + k] = q[i + 6 + k]; q[i + 6 + k] = t; }
    }
  }
  const pos = parts.length === 1 ? parts[0].pos : parts.flatMap((p) => p.pos);
  if (!pos.length) return null;
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  return { foreign: true, parts, pos, mat: parts[0].mat, z0: minZ, z1: maxZ, bbox: { minX, minY, maxX, maxY }, sig: `${el.id}|${pos.length}|${shape.b.join()}|${M ? M.join() : ''}` };
}

/** The record's own values as Properties shows them where its plugin is not loaded: [label, text], plain and read-only. */
export function plainValues(doc: Doc, el: Rec): [label: string, text: string][] {
  const skip = new Set(['id', 'cat', 'viewId', 'groupId', 'gk']);
  const text = (v: unknown): string => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
  const rows: [string, string][] = [];
  for (const [k, v] of Object.entries(el)) {
    if (skip.has(k) || v === undefined) continue;
    if (k === 'typeId') { const t = doc.type(v as string); rows.push(['Type', t ? `${t.family ? `${t.family} : ` : ''}${t.name || v}` : text(v)]); continue; }
    if (k === 'levelId' || k === 'baseLevel' || k === 'topLevel') { rows.push([k === 'topLevel' ? 'Top Storey' : 'Storey', doc.level?.(v as string)?.name || text(v)]); continue; }
    if (k === 'hostId') { rows.push(['Host', (Array.isArray(v) ? v : [v]).map((h) => doc.el(h)?.mark || doc.el(h)?.cat || h).join(', ')]); continue; }
    const s = text(v);
    rows.push([k, s.length > 80 ? `${s.slice(0, 77)}...` : s]);
  }
  return rows;
}
