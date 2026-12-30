// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A wall's properties and its type's settings.
import * as G from '../../src/core/geom.js';
import { LOCATION_LINES } from '../../src/model/catalog.js';
import { arcFromBulge, bulgeFromCenter, WALL_SECTIONS } from '../../src/geometry/regen.js';
import { facade } from './facade.js';
import { lenP, boolP, ro, levelP, angleP, IDENT, wallLen, TYPE_IDENT, wallArea } from '../../src/model/params.js';
import type { Layer } from '../../src/plugin/geometry.js';
import type { Param } from '../../src/plugin/model.js';
import type { ElementRecord, TypeRecord } from '../../src/plugin-api/declared.js';
import { hasEnds } from '../../src/plugin/model.js';

/** Which finish layers of a wall type turn in (its Wrap Layers at Openings, and at Ends). */
const WRAPS: [string, string][] = [['none', 'None'], ['exterior', 'Exterior'], ['interior', 'Interior'], ['both', 'Both']];

// Radius of a curved wall's location line; editing it keeps the ends and the side it bows to.
const radiusP: Param = {
  key: 'radius', label: 'Radius', group: 'Dimensions', kind: 'len',
  get: (e) => (hasEnds(e) ? arcFromBulge(e.a, e.b, e.bulge)?.R ?? 0 : 0),
  set: (v, e) => {
    if (!hasEnds(e) || !e.bulge) return null;
    const half = G.dist(e.a, e.b) / 2;
    const A = arcFromBulge(e.a, e.b, e.bulge);
    if (!A || !(v > half + 1)) return null;
    const major = Math.abs(A.sweep) > Math.PI;
    const n = G.perp(G.norm(G.sub(e.b, e.a)));
    const h = Math.sqrt(v * v - half * half) * (major ? -1 : 1);
    const c = G.add(G.mid(e.a, e.b), G.mul(n, Math.sign(e.bulge) * h));
    return { bulge: bulgeFromCenter(c, e.a, e.b, e.bulge > 0) };
  },
  readonlyIf: (e: ElementRecord) => !e.bulge,
};

// A wall's properties, in the order Properties shows them.
export const WALL_INSTANCE: Param[] = [
  { key: 'loc', label: 'Wall Axis', group: 'Placement', kind: 'enum', options: () => LOCATION_LINES, get: (e) => e.loc || 'center', set: (v) => ({ loc: v }), relocate: true },
  levelP('baseLevel', 'Base Storey', 'Placement'),
  lenP('baseOffset', 'Base Offset', 'Placement'),
  ro('attachBase', 'Base is Connected', 'Placement', (e) => !!e.attachBase, 'bool'),
  levelP('topLevel', 'Top Storey', 'Placement', { none: 'None' }),
  { key: 'height', label: 'Height', group: 'Placement', kind: 'len', get: (e, c) => (e.topLevel ? c.regen.get(e.id)?.z1 - c.regen.get(e.id)?.z0 : e.height ?? 3000), set: (v, e) => (e.topLevel ? null : { height: v }), readonlyIf: (e: ElementRecord) => !!e.topLevel },
  lenP('topOffset', 'Top Offset', 'Placement'),
  ro('attachTop', 'Top is Connected', 'Placement', (e) => !!e.attachTop, 'bool'),
  boolP('roomBounding', 'Bounds Rooms', 'Placement', true),
  // tapered and slanted walls (retaining walls, battered faces, leaning walls)
  { key: 'xsec', label: 'Cross-Section', group: 'Placement', kind: 'enum', options: () => WALL_SECTIONS, get: (e) => e.xsec || 'vertical', set: (v) => ({ xsec: v }) },
  { ...angleP('slant', 'Angle From Vertical', 'Placement'), when: (e) => e.xsec === 'slanted' },
  { ...angleP('taperExt', 'Exterior Taper Angle', 'Placement'), when: (e) => e.xsec === 'tapered' },
  { ...angleP('taperInt', 'Interior Taper Angle', 'Placement'), when: (e) => e.xsec === 'tapered' },
  { key: 'widthAt', label: 'Width Measured At', group: 'Placement', kind: 'enum', options: () => [['bottom', 'Bottom'], ['top', 'Top']], get: (e) => e.widthAt || 'bottom', set: (v) => ({ widthAt: v }), when: (e) => e.xsec === 'tapered' },
  boolP('structural', 'Structural', 'Structural'),
  { key: 'usage', label: 'Structural Usage', group: 'Structural', kind: 'enum', options: () => [['nonbearing', 'Non-bearing'], ['bearing', 'Bearing'], ['shear', 'Shear']], get: (e) => e.usage || (e.structural ? 'bearing' : 'nonbearing'), set: (v) => ({ usage: v }) },
  ro('length', 'Length', 'Dimensions', (e, c) => wallLen(e, c), 'len'),
  radiusP,
  ro('area', 'Area', 'Dimensions', (e, c) => wallArea(e, c), 'area'),
  { ...ro('widthBottom', 'Width at Bottom', 'Dimensions', (e, c) => c.regen.get(e.id)?.Tbot || 0, 'len'), when: (e) => e.xsec === 'tapered' },
  { ...ro('widthTop', 'Width at Top', 'Dimensions', (e, c) => c.regen.get(e.id)?.Ttop || 0, 'len'), when: (e) => e.xsec === 'tapered' },
  ro('volume', 'Volume', 'Dimensions', (e, c) => wallArea(e, c) * (c.regen.get(e.id)?.Tmean ?? c.regen.get(e.id)?.T ?? 0), 'vol'),
  ...IDENT,
];

/** What a wall type can be for (its Function). */
export const WALL_FUNCTIONS = ['Exterior', 'Interior', 'Retaining', 'Foundation', 'Soffit', 'Core-shaft'];
/** A wall type's function: Exterior where it has none, as Properties shows it. */
export const wallFunction = (t: { name: string; function?: string } | null | undefined) => t?.function || 'Exterior';

// A wall type's settings: its build-up and what it is for. A curtain wall type's are its grid,
// profile bars and panels (facade.js).
const structure: Param<TypeRecord> = { key: 'structure', label: 'Structure', group: 'Build-up', kind: 'button', button: 'Edit...', action: 'editStructure' };
const width: Param<TypeRecord> = { key: 'thk', label: 'Width', group: 'Build-up', kind: 'len', readonly: true, get: (tt) => (tt.layers || []).reduce((s: number, l: Layer) => s + l.thk, 0) };
const wrapP = (key: 'wrapOpenings' | 'wrapEnds', label: string): Param<TypeRecord> => (
  { key, label, group: 'Build-up', kind: 'enum', options: () => WRAPS, get: (t) => t[key] || 'none', set: (v) => ({ [key]: v === 'none' ? undefined : v }) });

export function wallTypeParams(t: TypeRecord): Param<TypeRecord>[] {
  if (t.curtain) return facade.typeParams ? facade.typeParams(t, { TYPE_IDENT }) : TYPE_IDENT; // its grid, bars and panels, where facades are loaded
  return [structure, width,
    { key: 'function', label: 'Function', group: 'Build-up', kind: 'enum', options: () => WALL_FUNCTIONS.map((x) => [x, x]), get: (tt) => wallFunction(tt), set: (v) => ({ function: v }) },
    wrapP('wrapOpenings', 'Wrap Layers at Openings'), wrapP('wrapEnds', 'Wrap Layers at Ends'),
    ...TYPE_IDENT];
}
