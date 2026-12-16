// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// How 2D lines, hatch areas, text and 2D symbols draw (registered with annotations.register,
// src/kernel/api.js). `kind` is 'plan', 'section', or 'plain' for 2D views, legends and sheets;
// `pt` and `seg` collect what the pointer snaps to.
import * as G from '../../src/core/geom.js';
import { lineGraphics } from '../../src/model/lines.js';
import { PAT_COLOR, BLACK } from '../../src/views/display.js';
import { PAT_GREY } from '../../src/views/annoDraw.js';
import { drawSymbol } from './symbols.js';
import { drawLeaders, drawKeynote, drawRiserNumbers } from './notes.js';
import { noteContent } from './keynotes.js';
import { planRiserMarks } from './riserNumbers.js';
import type { PointLike } from '../../src/core/geom.js';
import type { Doc as ModelDoc } from '../../src/plugin/model.js';
import type { Doc, ElementRecord, Regen, ViewRecord } from '../../src/plugin-api/declared.js';
import type { PlanCut } from './riserNumbers.js';
import { hasEnds } from '../../src/plugin/model.js';

/** An item a drafting annotation or a legend draws (src/views/display.js): what it draws (t), its element (none for a legend's own), and its kind's own fields. */
export interface DraftItem { id: string | null; cat: string; t: string; z: number; [field: string]: unknown }

/** Where an annotation's items go. */
export type Push = (it: DraftItem) => void;

/** Paper millimetres in the view's millimetres. */
export type Paper = (mm: number) => number;

/** A section's line in plan as the riser numbers read it (src/views/display.js, sectionGeometry). */
export interface SectionLine { a: PointLike; d: PointLike; look: PointLike; L: number; depth?: number }

/**
 * What an annotation's drawing is given besides the element (annotations.register in
 * src/kernel/api.js; src/views/display.js, sectionPasses.js and annoDraw.js give it).
 */
export interface AnnotationArgs {
  regen: Regen;
  view: ViewRecord;
  /** 'plan', 'section', or 'plain' for 2D views, legends and sheets. */
  kind: string;
  scale?: number;
  /** In a plan: its view range (its storey's elevation, its cut height). */
  range?: PlanCut;
  /** In a section: its line. */
  geo?: SectionLine;
  /** Whether the view shows an element. */
  shown?(el: ElementRecord): boolean;
  /** Something the pointer snaps to: a point of a kind ('end', 'mid', 'center'), of an element. */
  pt(p: PointLike, kind: string, id: string): void;
  /** A segment the pointer snaps to, of an element. */
  seg(a: PointLike, b: PointLike, id: string): void;
}

/** A 2D line: its ends snap in every view; its middle in plans and 2D views. */
export function drawLine2d(doc: Doc, el: ElementRecord, push: Push, _paper: Paper, { kind, scale, pt, seg }: AnnotationArgs) {
  if (!hasEnds(el)) return;
  push({ id: el.id, cat: 'dline', t: 'line', a: el.a, b: el.b, ...lineGraphics(doc as ModelDoc, el, scale), z: 85, pick: 'edge' });
  pt(el.a, 'end', el.id); pt(el.b, 'end', el.id);
  if (kind === 'plan') { pt(G.mid(el.a, el.b), 'mid', el.id); seg(el.a, el.b, el.id); }
  else { seg(el.a, el.b, el.id); if (kind === 'plain') pt(G.mid(el.a, el.b), 'mid', el.id); }
}

/** A hatch area: its pattern in its colour; in 2D views it has holes, and its corners and edges snap. */
export function drawHatch(_doc: Doc, el: ElementRecord, push: Push, _paper: Paper, { kind, pt, seg }: AnnotationArgs) {
  if (kind === 'plan') push({ id: el.id, cat: 'region', t: 'shapes', shapes: [{ outer: el.boundary, holes: [] }], fill: el.pattern === 'solid' ? (el.color || '#999') : { pat: el.pattern || 'diag', color: el.color || PAT_COLOR }, stroke: BLACK, w: 'thin', z: 8, pick: 'area' });
  else if (kind === 'section') push({ id: el.id, cat: 'region', t: 'shapes', shapes: [{ outer: el.boundary, holes: [] }], fill: el.pattern === 'solid' ? (el.color || '#999') : { pat: el.pattern || 'diag', color: PAT_COLOR }, stroke: BLACK, w: 'thin', z: 8, pick: 'area' });
  else {
    push({ id: el.id, cat: 'region', t: 'shapes', shapes: [{ outer: el.boundary, holes: el.holes || [] }], fill: el.pattern === 'solid' ? (el.color || '#999') : { pat: el.pattern || 'diag', color: el.color || PAT_GREY }, stroke: BLACK, w: 'thin', z: 8, pick: 'area' });
    const bd = el.boundary ?? [];
    bd.forEach((p: PointLike, i: number) => { pt(p, 'end', el.id); seg(p, bd[(i + 1) % bd.length], el.id); });
  }
}

/** A text note: its leaders, then the text. */
export function drawText(doc: Doc, el: ElementRecord, push: Push, paper: Paper) {
  drawLeaders(doc, el, push, paper, 95);
  push({ id: el.id, cat: 'text', t: 'text', p: el.p, text: el.text, size: paper(el.size || 2.5), rot: el.rot || 0, align: el.align || 'left', base: 'top', color: BLACK, z: 95, pick: 'area', box: !!el.box, bold: !!el.bold });
}

/** A 2D symbol: in plans its ends, or its point, snap; in 2D views too. */
export function drawSymbol2d(_doc: Doc, el: ElementRecord, push: Push, paper: Paper, { kind, pt, seg }: AnnotationArgs) {
  drawSymbol(el, push, paper);
  if (kind === 'section') return;
  if (hasEnds(el)) { pt(el.a, 'end', el.id); pt(el.b, 'end', el.id); seg(el.a, el.b, el.id); }
  else if (el.p) pt(el.p, kind === 'plan' ? 'center' : 'end', el.id);
}

/** A keynote: its key in a box, with or without its text, and its leaders. */
export function drawKeynoteNote(doc: Doc, el: ElementRecord, push: Push, paper: Paper) {
  drawKeynote(doc, el, push, paper);
}

/** The riser numbers of a stair, in a plan or a section; not over a stair the view hides. */
export function drawRisers(doc: Doc, el: ElementRecord, push: Push, paper: Paper, { regen, view, kind, range, geo, shown }: AnnotationArgs) {
  const stair = el.hostId ? doc.el(el.hostId as string) : null;
  if (stair && (!shown || shown(stair))) drawRiserNumbers(regen, el, view, push, paper, kind === 'plan' ? { cut: range } : kind === 'section' ? { geo } : {});
}

// What each one's drawing in a plan reads besides itself (annotations.register(cat, draw, { reads })).
/** Text, 2D lines, hatch areas and 2D symbols: nothing else (line styles are the project's settings). */
export const readsNothing = () => null;
/** A keynote: its key and text (from its element, the element's type or material, and the Keynote List). */
export const keynoteReads = (doc: Doc, el: ElementRecord) => noteContent(doc, el);
/** Riser numbers: where each number goes on their stair, where the view shows the stair. */
export function riserReads(doc: Doc, el: ElementRecord, { regen, range, shown }: AnnotationArgs) {
  const stair = el.hostId ? doc.el(el.hostId as string) : null;
  if (!stair || (shown && !shown(stair))) return null;
  const g = regen.get(el.hostId as string);
  return g?.runs ? planRiserMarks(el, g, range || null) : null;
}
