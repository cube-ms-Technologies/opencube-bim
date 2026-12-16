// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Slabs, ceilings and shafts: flat or shaped slabs in layers, ceilings with a grid, and the shafts
// that cut through them; and edge profiles, a section swept along the edges of a slab (upstands,
// downstands, fascias, recesses that cut into it). Regen keeps the layers of a type and the top or
// underside of a slab at a point (walls connect to it).
import { app, actions } from '../../src/plugin.js';
import { SketchTool } from '../../src/plugin/tools.js';
import { raiseField } from '../../src/plugin/model.js';
import { slabGeo, shaftGeo } from './geom.js';
import { slabParts } from './parts.js';
import { planFloor, planCeiling, planShaft, planSlabEdges } from './plan.js';
import { ifcSlabs, ifcSlabEdges } from './ifc.js';
import { edgeProfileGeo, edgeProfileParts, cutSlabParts, recessAt, edgeOutline3d } from './edgeProfile.js';
import { EDGE_INSTANCE, edgeTypeParams, EDGE_FIELDS } from './edgeParams.js';
import { startEdgeProfile, editEdgeProfile } from './edgeTool.js';
import { SKETCH_KINDS } from './sketch.js';
import { startSlabShape } from './shape.js';
import { RESET_SHAPE } from './actions.js';
import { FLOOR_INSTANCE, CEILING_INSTANCE, SHAFT_INSTANCE, slabTypeParams, ceilingTypeParams } from './params.js';
import { SLAB_TYPES, CEILING_TYPES, SLAB_DEFAULT, CEILING_DEFAULT } from './types.js';
import { ensureEnvelopeKit, profileContent } from '../profiles/profiles.js';
import { EDGE_SECTIONS, EDGE_TYPES } from './edgeKit.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { readSlab } from './ifcRead.js';
import * as C from '../../src/core/clip.js';
import { shell } from '../../src/plugin/ui.js';
import type { Plugin } from '../../src/plugin-api/index.js';
import type { Doc, ElementRecord, Regen, TypeRecord } from '../../src/plugin-api/declared.js';
import type { PointLike } from '../../src/core/geom.js';
import type { EdgeProfileGeo } from './edgeProfile.js';
import type { SlabGeo } from './geom.js';
import type { EdgeRef } from './edgeProfile.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface ElementFields {
    /** A slab edge's edges. */
    edges?: EdgeRef[];
    at?: string;
    hOff?: number;
    vOff?: number;
  }
  interface TypeFields {
    at?: string;
    cut?: boolean;
    profile?: string;
    grid?: number;
  }
}

const sel = () => [...app.selection].filter((id: string) => app.doc.el(id));
const sketch = (kind: string) => () => shell().setTool(new SketchTool(kind));
// Structural Slab: a slab marked structural, of a structural type where the project has one
const structuralSlab = () => {
  const t: SketchTool & { structural?: boolean } = new SketchTool('floor');
  t.structural = true;
  const st = app.doc.typesOf('floor').find((x: TypeRecord) => x.structural);
  if (st && !app.doc.type(app.toolTypes.floor)?.structural) app.toolTypes.floor = st.id;
  shell().setTool(t);
};

// (recesses that edge profiles cut along a slab's edges are cut from its parts)
const parts = (_el: ElementRecord, g: SlabGeo, detail: string) => (g.cuts ? cutSlabParts(slabParts(g, detail), g.cuts) : slabParts(g, detail));

export default {
  id: 'arch-slabs',
  version: '1.0.0',
  schemaVersion: 1,
  requires: ['profiles'],
  optional: [],
  activate(api) {
    api.whatsNew.notes(WHATS_NEW_NOTES);
    // the classes, in their places in the list; what a tag of a slab reads
    // (Model Checks: an outline that crosses itself, or holes that cross it, lie outside it or overlap)
    // Each moves by its outline; a slab's and a ceiling's volume is their area by their thickness
    const volume = (_el: ElementRecord, g: SlabGeo) => (g.area || 0) * g.T;
    api.categories.register('floor', { order: 40, label: 'Slabs', one: 'Slab', group: 'model', ifc: 'IfcSlab', typed: 40, icon: 'floor', moves: 'outline', volume, inside3d: (el: ElementRecord, P: PointLike, { doc, regen }: { doc: Doc; regen: Regen }) => recessAt(doc, regen, el.id, P), tag: (_el, g, { type: t }) => ({ anchor: g ? [(g.bbox.minX + g.bbox.maxX) / 2, (g.bbox.minY + g.bbox.maxY) / 2] : null, lines: [t?.name || ''], shape: 'none' }), warnings: (el) => C.outlineWarnings('Slab', el.boundary, el.holes) });
    api.categories.register('ceiling', { order: 70, label: 'Ceilings', one: 'Ceiling', group: 'model', ifc: 'IfcCovering', typed: 70, icon: 'ceiling', moves: 'outline', volume, warnings: (el) => C.outlineWarnings('Ceiling', el.boundary, el.holes) });
    api.categories.register('shaft', { order: 120, label: 'Shaft Openings', one: 'Shaft Opening', group: 'model', ifc: 'IfcOpeningElement', icon: 'shaft', moves: 'outline' });
    // a slab rises by its offset, a ceiling by its height above its storey
    api.ops.raise('floor', raiseField('offset'));
    api.ops.raise('ceiling', raiseField('offset', 2700));
    api.params.register('floor', { instance: FLOOR_INSTANCE, type: slabTypeParams });
    api.params.register('ceiling', { instance: CEILING_INSTANCE, type: ceilingTypeParams });
    api.params.register('shaft', { instance: SHAFT_INSTANCE });
    // (a schedule of slabs starts with grand totals; a ceiling's columns are on offer, with no schedule to start from)
    api.schedules.register('floor', { fields: ['type', 'level', 'area', 'thickness', 'volume', 'count'], available: ['type', 'family', 'level', 'area', 'perimeter', 'thickness', 'volume', 'mark', 'comments', 'count'], totals: true });
    api.schedules.register('ceiling', { available: ['type', 'family', 'level', 'area', 'mark', 'comments', 'count'] });
    // a new project: the types, and the type a new slab or ceiling starts with
    api.catalog.register({ order: 20, types: SLAB_TYPES, defaults: { floor: SLAB_DEFAULT } });
    api.catalog.register({ order: 40, types: CEILING_TYPES, defaults: { ceiling: CEILING_DEFAULT } });
    for (const cat of ['floor', 'ceiling']) {
      api.regen.register(cat, { geometry: (regen, el) => slabGeo(regen, el, cat) });
      api.solids.register(cat, parts, { in3d: true, cut: true, meshPick: true });
    }
    api.regen.register('shaft', { geometry: (regen, el) => shaftGeo(regen, el) });
    // what a shaft passes through is worked out again when a shaft changes
    api.regen.addRule(({ cats, addCat }) => { if (cats.has('shaft')) addCat('floor', 'roof', 'ceiling', 'footing'); }, { order: 60 });
    api.planDisplay.element('floor', planFloor);
    api.planDisplay.element('ceiling', planCeiling);
    api.planDisplay.element('shaft', planShaft);
    api.ifc.export.register('slabs', { order: 30, run: ifcSlabs });
    api.ifc.import.register('slabs', { order: 20, classes: ['IFCSLAB'], read: readSlab });
    for (const [kind, def] of Object.entries(SKETCH_KINDS)) api.sketch.registerKind(kind, def);
    // edge profiles: the class, what it is made of, where it draws and is written, how it follows its slab
    api.categories.register('slabEdge', { order: 60, label: 'Edge Profiles', one: 'Edge Profile', group: 'model', byHost: true, outline3d: (_el: ElementRecord, g: EdgeProfileGeo | null) => (g ? edgeOutline3d(g) : []), ifc: 'IfcBuildingElementProxy', typed: 50, typeProfiles: ['profile'], volume: (_el, g) => (g.cut ? 0 : g.volume || 0), beforeTypeSettings: (_t, doc) => ensureEnvelopeKit(doc) }); // its types pick an edge section (profile), so load the built-in ones first
    api.params.register('slabEdge', { instance: EDGE_INSTANCE, type: edgeTypeParams, fields: EDGE_FIELDS });
    // what edge profiles add to the kit of profile bars and edge sections, and the Edge Profile a project starts with
    api.onDeactivate(profileContent.add({ kit: 'envelope', order: 20, types: [...EDGE_SECTIONS, ...EDGE_TYPES], defaults: { slabEdge: 'ep-upstand' } }));
    api.schedules.register('slabEdge', { fields: ['mark', 'type', 'level', 'edgeAt', 'edgeSection', 'length', 'volume', 'count'] });
    api.regen.register('slabEdge', { geometry: edgeProfileGeo });
    api.regen.addRule(({ cats, addCat }) => { if (cats.has('floor')) addCat('slabEdge'); }, { order: 30 });
    api.solids.register('slabEdge', (_el, g) => edgeProfileParts(g), { in3d: true, cut: true, meshPick: true });
    api.planDisplay.register('slabEdge', { order: 150, ...planSlabEdges });
    api.ifc.export.register('slabEdges', { order: 90, run: ifcSlabEdges });
    // Edit on an edge profile picks its edges again
    api.ops.onEdit('slabEdge', (el) => { shell().setSelection([el.id]); app.commands.run('editEdgeProfile'); return true; });
    api.commands.register('ceiling', { label: 'Ceiling', icon: 'ceiling', keys: ['CE'], path: 'Architecture > Elements', creates: 'ceiling', run: sketch('ceiling') });
    api.commands.register('floor', { label: 'Slab', icon: 'floor', keys: ['FL'], path: 'Architecture > Elements', creates: 'floor', run: sketch('floor') });
    api.commands.register('shaft', { label: 'Shaft Opening', icon: 'shaft', keys: ['SH'], path: 'Architecture > Openings', run: sketch('shaft') });
    api.commands.register('sfloor', { label: 'Structural Slab', icon: 'sfloor', keys: ['SB'], path: 'Structure > Elements', run: structuralSlab });
    // a slab's top raised or lowered at points, for falls to drains (./shape.js)
    api.actions.register('slabs.resetShape', RESET_SHAPE);
    api.commands.register('slabShape', { label: 'Edit Shape', icon: 'slabshape', keys: ['ES'], path: 'Edit > Shape', run: () => startSlabShape(sel()) });
    api.commands.register('slabShapeReset', { label: 'Reset Shape', icon: 'slabshape', path: 'Edit > Shape', run: async () => { const { reset } = await actions.run('slabs.resetShape', { slabs: sel() }); if (!reset.length) shell().toast('The slab\'s top is already flat.', 'info'); } });
    // a profile swept along picked slab edges (./edgeTool.js)
    api.commands.register('edgeProfile', { label: 'Edge Profile', icon: 'edgeprofile', keys: ['EP'], path: 'Architecture > Elements', run: () => startEdgeProfile() });
    api.commands.register('editEdgeProfile', { label: 'Pick Edges Again', icon: 'editboundary', path: 'Selected: Edge Profiles > Mode', run: () => editEdgeProfile() });
  },
} satisfies Plugin;
