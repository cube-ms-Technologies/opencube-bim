// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Leaders of tags, text and keynotes: where each runs (arrow end, elbow, the point it meets the
// text), arrowheads, and the 15-degree angle steps that leader grips and placement snap to.
//
// Stored on the annotation (view coordinates; `scale` turns paper mm into them):
//   tag:            leader (on/off), arrow, freeEnd + end ([x, y], where the arrow stays once dragged
//                   off the element), elbow ([dx, dy] from the tag's centre, so it moves with the tag)
//   text, keynote:  leaders: [{ end, elbow }] as [dx, dy] from the note's point p (so Move and Copy
//                   take them along; dragging the note's own grip leaves the arrows where they are),
//                   arrow (one style for all of its leaders)
import * as G from '../../src/core/geom.js';
import { noteContent } from './keynotes.js';
import type { PointLike, Vec2 } from '../../src/core/geom.js';
import type { Param, Placed } from '../../src/plugin/model.js';
import type { Doc, ElementRecord } from '../../src/plugin-api/declared.js';
import { hasPoint } from '../../src/plugin/model.js';

/** A leader of a text note or keynote as it is stored: its arrow end and its elbow (none when straight), [dx, dy] from the note's point. */
export interface StoredLeader { end?: Vec2; elbow?: Vec2 }

/** A leader of a text note or keynote in view coordinates (noteLeaders): which one, its arrow end, its elbow (null when straight) and where it meets the note. */
export interface NoteLeader { i: number; end: Vec2; elbow: Vec2 | null; attach: Vec2 }

/** The head of a text note or keynote (noteFrame): its point and turn, its text size, and its box about the point (x from xa to xb, y from 0 down to -h). */
export interface NoteFrame { p: PointLike; rot: number; size: number; xa: number; xb: number; h: number; midY: number; keyW: number; textW: number }

/** The pointer as a leader point is placed by it: the point snapped (and what it snapped to), the point not snapped, and Shift. */
export interface LeaderEvent { readonly p: PointLike; readonly raw?: PointLike; readonly shift?: boolean; readonly snap?: { readonly [detail: string]: unknown } }

/** What a tag shows (src/views/annotations.js, tagContent): the point on its element, its shape and its lines. */
export interface TagContent { anchor: PointLike; shape?: string; lines: readonly unknown[] }

/** A tag's leader in view coordinates: its arrow end, elbow, where it leaves the tag, and whether the arrow was dragged off the element. */
export interface TagLeader { end: PointLike; elbow: Vec2 | null; attach: PointLike; free: boolean }

/** The fields of a display item an arrowhead takes from its leader: its element's id, class and z. */
export interface ItemBase { id: string; cat: string; z: number }

export const ARROWS: [style: string, label: string][] = [['arrow', 'Filled Arrow'], ['open', 'Open Arrow'], ['dot', 'Dot'], ['tick', 'Slash'], ['none', 'None']];
export const ANGLE_STEP = 15; // degrees: 30, 45, 60 and 90 are all steps

/** The arrowhead an annotation draws: its own, else none for tags (so existing tags keep their look) and a filled arrow for notes. */
export const arrowOf = (el: { arrow?: string; cat?: string } | null | undefined) => el?.arrow || (el?.cat === 'tag' ? 'none' : 'arrow');

/** p turned about ref to the nearest `step` degrees, at the same distance. */
export function snapAngle(ref: PointLike, p: PointLike, step = ANGLE_STEP): Vec2 {
  const v = G.sub(p, ref);
  const L = G.len(v);
  if (L < 1e-9) return [p[0], p[1]];
  const s = (step * Math.PI) / 180;
  const a = Math.round(Math.atan2(v[1], v[0]) / s) * s;
  return [ref[0] + L * Math.cos(a), ref[1] + L * Math.sin(a)];
}

/** The angle of the segment from a to b, in whole degrees (0 to 359). */
export const segAngleDeg = (a: PointLike, b: PointLike) => { const d = Math.round((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI); return ((d % 360) + 360) % 360; };

const POINT_SNAPS = new Set(['end', 'mid', 'int', 'center', 'perp']);
/**
 * Where a dragged leader point goes: onto a snapped point of the drawing (an end, middle,
 * intersection...), else at 15-degree steps around `ref`; holding Shift drags freely.
 */
export function leaderPoint(ref: PointLike | null | undefined, e: LeaderEvent): PointLike {
  if (e?.snap && POINT_SNAPS.has(e.snap.kind as string)) return e.p;
  const raw = e?.raw || e?.p;
  if (!ref || e?.shift) return raw;
  return snapAngle(ref, raw);
}

// ---------------------------------------------------------------- text and keynote heads
const CHAR = 0.6; // average character width as a share of the text size

/**
 * The outline of a text note or keynote head in view coordinates: local box (x from xa to xb, y
 * from 0 down to -h) about the note's point p, turned by rot. `size` is the text height in view units.
 */
export function noteFrame(doc: Doc, el: Placed<ElementRecord>, scale: number): NoteFrame {
  const size = (el.size || 2.5) * scale;
  let xa: number, xb: number, h: number, midY: number, keyW = 0, textW = 0;
  if (el.cat === 'keynote') {
    const c = noteContent(doc, el);
    const kh = size * 1.7;
    keyW = c.show === 'text' ? 0 : Math.max(2 * size, String(c.key).length * size * 0.62 + size * 0.8);
    textW = c.show === 'key' || !c.text ? 0 : c.text.length * size * CHAR;
    const w = keyW + (textW ? (keyW ? size * 0.6 : 0) + textW : 0) || size * 2;
    const right = el.align === 'right';
    xa = right ? -w : 0; xb = right ? 0 : w;
    h = kh; midY = -kh / 2;
  } else {
    const lines = String(el.text ?? '').split('\n');
    const w = Math.max(size, Math.max(...lines.map((l) => l.length)) * size * CHAR);
    const al = el.align || 'left';
    xa = al === 'center' ? -w / 2 : al === 'right' ? -w : 0;
    xb = xa + w;
    h = lines.length * size * 1.25;
    midY = -size * 0.5;
  }
  return { p: el.p, rot: el.rot || 0, size, xa, xb, h, midY, keyW, textW };
}

const toWorld = (f: NoteFrame, q: PointLike) => G.add(f.p, G.rotate(q, f.rot));
const toLocal = (f: NoteFrame, q: PointLike) => G.rotate(G.sub(q, f.p), -f.rot);

/** Where a leader meets the note: the middle of its first line, on the side facing `toward`. */
export function noteAttach(f: NoteFrame, toward: PointLike) {
  const gap = f.size * 0.35;
  const loc = toLocal(f, toward);
  const left = loc[0] < (f.xa + f.xb) / 2;
  return toWorld(f, [left ? f.xa - gap : f.xb + gap, f.midY]);
}

/** The leaders of a text note or keynote, in view coordinates: [{ i, end, elbow (null for straight), attach }]. */
export function noteLeaders(doc: Doc, el: ElementRecord | null | undefined, scale: number): NoteLeader[] {
  if (!el?.leaders?.length || !hasPoint(el)) return [];
  const f = noteFrame(doc, el, scale);
  return el.leaders.map((l: StoredLeader, i: number) => {
    const end = G.add(el.p, l.end || [0, 0]);
    const elbow = l.elbow ? G.add(el.p, l.elbow) : null;
    return { i, end, elbow, attach: noteAttach(f, elbow || end) };
  });
}

/**
 * A new leader for a note whose arrow points at `end` (view coordinates): a short level shoulder
 * from the side of the note facing it, then a straight run to the arrow. As stored (relative to p).
 */
export function newNoteLeader(doc: Doc, el: Placed<ElementRecord>, end: PointLike, scale: number) {
  const f = noteFrame(doc, el, scale);
  const loc = toLocal(f, end);
  const side = loc[0] < (f.xa + f.xb) / 2 ? -1 : 1;
  const elbow = toWorld(f, [side < 0 ? f.xa - f.size * 0.35 - f.size * 1.4 : f.xb + f.size * 0.35 + f.size * 1.4, f.midY]);
  return { end: G.sub(end, el.p), elbow: G.sub(elbow, el.p) };
}

/**
 * Placement of a new note beside an elbow: the note's point and alignment so that its first line
 * starts a shoulder's length past the elbow, on the side away from the arrow.
 */
export function noteBeside(end: PointLike, elbow: PointLike, size: number, mid = size * 0.5): { p: Vec2; align: string } {
  // mid: how far below the note's point its leaders meet it (a text's first line; half a keynote's box)
  const right = elbow[0] >= end[0];
  const shoulder = size * 1.4, gap = size * 0.35;
  return { p: [elbow[0] + (right ? 1 : -1) * (shoulder + gap), elbow[1] + mid], align: right ? 'left' : 'right' };
}

/** How far below a note's point its leaders meet it, in units of its text size. */
export const attachDepth = (cat: string) => (cat === 'keynote' ? 0.85 : 0.5);

// ---------------------------------------------------------------- tags
/** Half the width and height of a tag's head around its centre (as tags draw it). */
export function tagHalfSize(c: TagContent | null | undefined, size: number): Vec2 {
  if (!c) return [size, size];
  if (c.shape === 'none') {
    const n = Math.max(1, c.lines.length);
    return [Math.max(...c.lines.map((l) => String(l).length), 1) * size * 0.3, (n * size * 1.35) / 2];
  }
  const txt = String(c.lines[0] ?? '');
  const wbox = Math.max(size * 2.2, size * 0.75 * txt.length + size), hbox = size * 1.8;
  return [wbox / 2 + (c.shape === 'hex' ? hbox * 0.3 : 0), hbox / 2];
}

/** Where a line from the head's centre toward `toward` leaves the head's box. */
export function boxExit(center: PointLike, half: PointLike, toward: PointLike): PointLike {
  const d = G.sub(toward, center);
  const ax = Math.abs(d[0]), ay = Math.abs(d[1]);
  if (ax < 1e-9 && ay < 1e-9) return center;
  const t = Math.min(ax > 1e-9 ? half[0] / ax : Infinity, ay > 1e-9 ? half[1] / ay : Infinity);
  return t >= 1 ? center : G.add(center, G.mul(d, t));
}

/** A tag's leader in view coordinates, or null when it has none: { end, elbow, attach, free }. */
export function tagLeader(el: ElementRecord | null | undefined, anchor: PointLike | null | undefined, head: PointLike | null | undefined, half: PointLike): TagLeader | null {
  if (!el?.leader || !anchor || !head) return null;
  const end = el.freeEnd && el.end ? el.end : anchor;
  const elbow = el.elbow ? G.add(head, el.elbow) : null;
  return { end, elbow, attach: boxExit(head, half, elbow || end), free: !!(el.freeEnd && el.end) };
}

// ---------------------------------------------------------------- arrowheads
/** Display items of an arrowhead at `tip`, coming from `from`. base: the item fields (id, cat, z). */
export function arrowItems(style: string, tip: PointLike, from: PointLike, scale: number, base: ItemBase) {
  const d0 = G.sub(tip, from);
  if (style === 'none' || G.len(d0) < 1e-9) return [];
  const d = G.norm(d0), n = G.perp(d);
  const L = 2.5 * scale, W = 0.8 * scale;
  switch (style) {
    case 'open': return [{ ...base, t: 'pl', pts: [G.add(G.sub(tip, G.mul(d, L)), G.mul(n, W * 1.1)), tip, G.sub(G.sub(tip, G.mul(d, L)), G.mul(n, W * 1.1))], stroke: '#000000', w: 'thin', pick: 'none' }];
    case 'dot': return [{ ...base, t: 'circle', c: tip, r: 0.65 * scale, fill: '#000000', pick: 'none' }];
    case 'tick': { const k = G.norm(G.add(d, n)); return [{ ...base, t: 'line', a: G.sub(tip, G.mul(k, 1.3 * scale)), b: G.add(tip, G.mul(k, 1.3 * scale)), stroke: '#000000', w: 'medium', pick: 'none' }]; }
    default: return [{ ...base, t: 'poly', pts: [tip, G.add(G.sub(tip, G.mul(d, L)), G.mul(n, W)), G.sub(G.sub(tip, G.mul(d, L)), G.mul(n, W))], fill: '#000000', pick: 'none' }];
  }
}

// ---------------------------------------------------------------- properties
const leaderCount = (e: ElementRecord) => (e.leaders || []).length;
/** Extra properties of tags (after Leader Line). */
export const TAG_LEADER_PROPS: Param[] = [
  { key: 'arrow', label: 'Arrowhead', group: 'Graphics', kind: 'enum', options: () => ARROWS, get: (e) => arrowOf(e), set: (v) => ({ arrow: v }) },
  {
    key: 'attached', label: 'Arrow Follows Element', group: 'Graphics', kind: 'bool', get: (e) => !e.freeEnd,
    set: (v) => (v ? { freeEnd: undefined, end: undefined } : null), readonlyIf: (e: ElementRecord) => !e.leader,
  },
  { key: 'straighten', label: 'Elbow', group: 'Graphics', kind: 'button', button: 'Straighten', action: 'cmd:straightenLeader' },
];
/** Extra properties of text notes and keynotes. */
export const NOTE_LEADER_PROPS: Param[] = [
  { key: 'leaderCount', label: 'Leaders', group: 'Leaders', kind: 'ro', readonly: true, get: (e) => String(leaderCount(e)) },
  { key: 'addLeader', label: 'Add a Leader', group: 'Leaders', kind: 'button', button: 'Add...', action: 'cmd:addLeader' },
  { key: 'removeLeaders', label: 'Remove Leaders', group: 'Leaders', kind: 'button', button: 'Remove All', action: 'cmd:removeLeaders' },
  { key: 'arrow', label: 'Arrowhead', group: 'Leaders', kind: 'enum', options: () => ARROWS, get: (e) => arrowOf(e), set: (v) => ({ arrow: v }) },
  { key: 'straighten', label: 'Elbows', group: 'Leaders', kind: 'button', button: 'Straighten', action: 'cmd:straightenLeader' },
];
