// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Structural framing: columns, pillars, beams and braces, in concrete, steel and timber sections;
// Beam Layouts (parallel beams in a boundary, by a spacing rule: ./beamLayout.js).
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { colVolume, beamVolume } from '../../src/model/params.js';
import { turnOver } from '../../src/model/ops.js';
import { raiseBaseTop, raiseEnds, hasEnds, hasPoint } from '../../src/plugin/model.js';
import { COLUMN_INSTANCE, PILLAR_INSTANCE, BEAM_INSTANCE, framingTypeParams } from './params.js';
import { COLUMN_TYPES, PILLAR_TYPES, BEAM_TYPES, STEEL_COLUMN_TYPES } from './catalog.js';
import { columnGeo, beamGeo, columnParts, beamParts, forgetFramingGrid } from './geom.js';
import { planColumns, planFraming } from './plan.js';
import { ifcFraming } from './ifc.js';
import { ColumnTool } from './columnTool.js';
import { BeamTool } from './beamTool.js';
import { BEAM_LAYOUT_INSTANCE, BEAM_OF_LAYOUT_PS, layoutGeo, layoutXf, planBeamLayouts, settleBeamLayouts, ifcBeamLayouts } from './beamLayout.js';
import { BeamLayoutTool, removeBeamLayoutCommand, selectBeamLayoutCommand } from './beamLayoutTool.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { readColumn, readBeam } from './ifcRead.js';
import { REMOVE_BEAM_LAYOUT } from './actions.js';
import { shell } from '../../src/plugin/ui.js';
import type { Vec2 } from '../../src/core/geom.js';
import type { ParamCtx } from '../../src/plugin/model.js';
import type { ElementRecord, MoveContext, TypeRecord } from '../../src/plugin-api/declared.js';
import type { ElementRecord as SavedElement, Plugin } from '../../src/plugin-api/index.js';
import type { BeamGeo, ColumnGeo } from './geom.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface ElementFields {
    beamType?: string;
    rule?: string;
    spacing?: number;
    count?: number;
    dirEdge?: number;
    slopeEdge?: number;
    noTrim?: boolean;
    just?: string;
    layoutIdx?: number;
    pieceMark?: string;
    yOff?: number;
  }
  interface TypeFields {
    b?: number;
    bf?: number;
    t?: number;
    tf?: number;
    tw?: number;
  }
}

// What follows a move (in the same transaction): beams framing into a moved column follow it.
function beamsFollow(c: ElementRecord | null, { doc, set, delta }: MoveContext) {
  if (!c || !hasPoint(c)) return;
  const old = G.sub(c.p, delta);
  for (const b of doc.byCat('beam')) {
    if (set?.has(b.id) || !hasEnds(b)) continue;
    const patch: { a?: Vec2; b?: Vec2 } = {};
    if (G.eq(b.a, old, 1)) patch.a = G.add(b.a, delta);
    if (G.eq(b.b, old, 1)) patch.b = G.add(b.b, delta);
    if (Object.keys(patch).length) doc.setEl(b.id, patch);
  }
}

const columnVolume = (el: ElementRecord, _g: ColumnGeo, c: ParamCtx) => colVolume(el, c);

// What a tag of a column, pillar or beam reads: its type; a beam's runs along it, beside it.
const typeTag = (_el: ElementRecord, g: ColumnGeo | null | undefined, { type }: { type: TypeRecord | null | undefined }) => ({ anchor: g?.p, lines: [type?.name || ''], shape: 'none', off: () => [600, 600] });
const beamTag = (_el: ElementRecord, g: BeamGeo | null | undefined, { type }: { type: TypeRecord | null | undefined }) => ({ anchor: g ? G.mid(g.a, g.b) : null, lines: [type?.name || ''], shape: 'none', rot: g ? G.angle(g.d) : 0, off: () => (g ? G.mul(g.n, 400) : [0, 0]) });

export default {
  id: 'struct-framing',
  version: '1.0.0',
  // 2: a Beam Layout is the host of the beams it makes, in hostId rather than layoutId
  schemaVersion: 2,
  migrate(json, from) {
    if (from >= 2) return;
    for (const [id, el] of Object.entries(json.elements || {})) {
      if (el.cat !== 'beam' || el.layoutId === undefined) continue;
      const { layoutId, ...rest } = el;
      (json.elements as unknown as { [id: string]: SavedElement })[id] = layoutId ? { ...rest, hostId: layoutId as string } : rest;
    }
  },
  requires: [],
  optional: [],
  activate(api) {
    api.whatsNew.notes(WHATS_NEW_NOTES); // (what is new of it: ./whatsnew.js)
    api.categories.register('acolumn', { tag: typeTag, order: 160, typed: 110, label: 'Pillars', one: 'Pillar', group: 'model', ifc: 'IfcColumn', volume: columnVolume, icon: 'acolumn', pickPriority: 2, moves: 'point' });
    api.categories.register('column', { tag: typeTag, order: 170, typed: 120, label: 'Columns', one: 'Column', group: 'model', ifc: 'IfcColumn', structural: true, volume: columnVolume, ifcTypes: { column: ['IFCCOLUMNTYPE', 'COLUMN'] }, icon: 'column', pickPriority: 2, moves: 'point' });
    api.categories.register('beam', { tag: beamTag, order: 180, typed: 130, label: 'Beams', one: 'Beam', group: 'model', byHost: true, ifc: 'IfcBeam', structural: true, volume: (el, _g, c) => beamVolume(el, c), ifcTypes: { beam: ['IFCBEAMTYPE', 'BEAM'], member: ['IFCMEMBERTYPE', 'BRACE'] }, icon: 'beam', pickPriority: 3, pickLines: true, moves: 'line' });
    api.categories.register('beamLayout', { order: 190, label: 'Beam Layouts', one: 'Beam Layout', group: 'model', ifc: 'IfcElementAssembly', structural: true, icon: 'beamlayout', moves: 'outline' });
    // columns and pillars stand at a point and rise by their base (and top) offset, a beam runs between its two ends
    // and rises by their heights; a mirrored layout keeps its direction edge
    api.ops.raise('column', raiseBaseTop);
    api.ops.raise('acolumn', raiseBaseTop);
    api.ops.raise('beam', raiseEnds);
    api.ops.transform('beamLayout', layoutXf);
    // a column or a pillar mirrored is turned over (its section, geom.js), so that an angle comes out as its mirror image
    api.ops.transform('column', turnOver);
    api.ops.transform('acolumn', turnOver);
    api.params.register('column', { instance: COLUMN_INSTANCE, type: framingTypeParams });
    api.params.register('acolumn', { instance: PILLAR_INSTANCE, type: framingTypeParams });
    api.params.register('beam', { instance: BEAM_INSTANCE, type: framingTypeParams });
    api.params.register('beamLayout', { instance: BEAM_LAYOUT_INSTANCE });
    // a beam says which Beam Layout made it, and shows and changes that layout's rule, spacing,
    // justification and beam type (after the rows steel gives a beam, before the rows every class has)
    api.params.forAll({ order: -1, instance: (cat) => (cat === 'beam' ? BEAM_OF_LAYOUT_PS : []) });
    // the types, in the places their runs have in a new project
    api.catalog.register({ order: 70, types: COLUMN_TYPES, defaults: { column: 'sc-300x450', acolumn: 'ac-450', beam: 'bm-230x450' }, marks: { column: 1, beam: 1 } });
    api.catalog.register({ order: 80, types: PILLAR_TYPES });
    api.catalog.register({ order: 90, types: BEAM_TYPES });
    api.catalog.register({ order: 100, types: STEEL_COLUMN_TYPES });
    api.schedules.register('column', {
      fields: ['mark', 'type', 'baseLevel', 'topLevel', 'length', 'volume', 'material', 'count'],
      available: ['mark', 'type', 'family', 'baseLevel', 'topLevel', 'length', 'volume', 'material', 'locMark', 'comments', 'count'],
    });
    api.schedules.register('acolumn', { available: ['mark', 'type', 'family', 'baseLevel', 'topLevel', 'length', 'volume', 'comments', 'count'] });
    api.schedules.register('beam', {
      fields: ['mark', 'type', 'level', 'length', 'volume', 'material', 'count'],
      available: ['mark', 'type', 'family', 'level', 'length', 'volume', 'material', 'comments', 'count'],
    });
    api.regen.register('column', { geometry: columnGeo });
    api.regen.register('acolumn', { geometry: columnGeo });
    api.regen.register('beam', { geometry: beamGeo });
    api.regen.register('beamLayout', { geometry: layoutGeo });
    // beams are trimmed at columns and at each other: a change to either works the beams out again
    api.regen.addRule(({ cats, addCat }) => { if (cats.has('column') || cats.has('beam')) addCat('beam'); }, { order: 70 });
    // the grid of the columns and beams near each point (geom.js) is kept on the app's regen: another project open, it goes
    api.onDeactivate(app.bus.on('docattach', () => forgetFramingGrid(app.regen)));
    api.solids.register('column', (_el, g) => columnParts(g), { cut: true, meshPick: true });
    api.solids.register('acolumn', (_el, g) => columnParts(g), { cut: true, meshPick: true });
    api.solids.register('beam', (_el, g) => beamParts(g), { cut: true, meshPick: true });
    api.planDisplay.register('columns', { order: 90, ...planColumns });
    api.planDisplay.register('framing', { order: 100, ...planFraming });
    api.planDisplay.register('beamLayouts', { order: 320, draw: (c) => planBeamLayouts(c.doc, c.view, c.push, c.shown, c.paper, c.pt, c.seg) }); // their outline and direction
    api.ifc.export.register('framing', { order: 40, run: ifcFraming });
    // IFC columns and beams are read in as columns and beams (its reader: ./ifcRead.js)
    api.ifc.import.register('columns', { order: 30, classes: ['IFCCOLUMN'], read: readColumn });
    api.ifc.import.register('beams', { order: 40, classes: ['IFCBEAM'], read: readBeam });
    api.ifc.export.register('beamLayouts', { order: 200, run: ifcBeamLayouts }); // an assembly of its beams, once they are written
    // a layout that changed lays its beams out again, at the end of the edit and inside it (after views follow)
    api.ops.settle(settleBeamLayouts, { order: 60 });
    // Edit on a layout: its outline and direction edge
    api.ops.onEdit('beamLayout', (el, { view }) => { if (view.kind !== 'plan' && view.kind !== '3d') return false; shell().setTool(new BeamLayoutTool(el.id)); return true; });
    api.ops.onMove('column', beamsFollow);
    api.ops.onMove('acolumn', beamsFollow);
    api.commands.register('acolumn', { label: 'Pillar', icon: 'acolumn', path: 'Architecture > Elements', creates: 'acolumn', run: () => shell().setTool(new ColumnTool(false)) });
    api.commands.register('column', { label: 'Column', icon: 'column', keys: ['CL'], path: 'Structure > Elements', creates: 'column', run: () => shell().setTool(new ColumnTool(true)) });
    api.commands.register('beam', { label: 'Beam', icon: 'beam', keys: ['BM'], path: 'Structure > Elements', creates: 'beam', run: () => shell().setTool(new BeamTool(false)) });
    api.commands.register('beamLayout', { label: 'Beam Layout', icon: 'beamlayout', keys: ['BY'], path: 'Structure > Elements', run: () => shell().setTool(new BeamLayoutTool()) });
    api.actions.register('framing.removeBeamLayout', REMOVE_BEAM_LAYOUT);
    api.commands.register('removeBeamLayout', { label: 'Remove Beam Layout', icon: 'delete', path: 'Selected: Beam Layouts > Beam Layout', run: () => removeBeamLayoutCommand() });
    api.commands.register('selectBeamLayout', { label: 'Select Beam Layout', icon: 'beamlayout', path: 'Selected: Beams > Beam Layout', run: () => selectBeamLayoutCommand() });
    // Create Same Type on a brace starts Brace
    api.commands.register('brace', { label: 'Brace', icon: 'brace', keys: ['BR'], path: 'Structure > Elements', creates: 'beam', makes: (el) => el.usage === 'brace', run: () => shell().setTool(new BeamTool(true)) });
  },
} satisfies Plugin;
