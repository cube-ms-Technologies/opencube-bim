// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Walls: straight and curved, vertical, slanted and tapered, in layers, joined at their ends,
// with the openings of what they host. The wall maths others work from (a wall's frame, sections,
// arcs) is in src/geometry/regen.js.
import { wallGeo, wallsReading, forgetWallGrid } from './geom.js';
import { wallParts } from './parts.js';
import { planWalls } from './plan.js';
import { ifcWalls } from './ifc.js';
import { app, actions } from '../../src/plugin.js';
import type { Regen as AppRegen } from '../../src/plugin/geometry.js';
import { WallTool, TaperedWallTool } from './tools.js';
import { startConnect } from './connect.js';
import { facade } from './facade.js';
import * as G from '../../src/core/geom.js';
import { WALL_INSTANCE, wallTypeParams } from './params.js';
import { wallArea } from '../../src/model/params.js';
import { raiseBaseTop } from '../../src/plugin/model.js';
import { WALL_TYPES, WALL_DEFAULT } from './types.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { readWall } from './ifcRead.js';
import { RESET_OUTLINE, DISCONNECT, TOGGLE_JOIN } from './actions.js';
import { shell } from '../../src/plugin/ui.js';
import type { ElementRecord, Plugin, PluginTool } from '../../src/plugin-api/index.js';
import type { Regen } from '../../src/plugin-api/declared.js';
import type { Curtain } from './geom.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface ElementFields {
    /** A wall's cross-section: 'vertical', 'slanted' or 'tapered'. */
    xsec?: string;
    slant?: number;
    taperExt?: number;
    taperInt?: number;
    widthAt?: string;
    noJoinA?: boolean;
    noJoinB?: boolean;
  }
  interface TypeFields {
    /** A curtain wall type's grid and panels. */
    curtain?: Curtain | null;
    /** Which of a wall type's finish layers turn in at its openings: 'exterior', 'interior' or 'both'. */
    wrapOpenings?: string;
    /** The same at its ends where no other wall covers them. */
    wrapEnds?: string;
  }
}

const sel = () => [...app.selection].filter((id) => app.doc.el(id));
const walls = () => sel().filter((id) => app.doc.el(id)?.cat === 'wall');
const tool = <A extends unknown[]>(T: new (...args: A) => PluginTool, ...args: A) => () => shell().setTool(new T(...args));
const leans = (el: ElementRecord | undefined) => !!el?.xsec && el.xsec !== 'vertical';

// Edit Wall Outline: the selected wall's elevation outline, edited in a section or in 3D.
async function editProfile(id: string | undefined = walls()[0]) {
  if (!id) { shell().toast('Select a wall to edit its outline.', 'warn'); return; }
  const m = await import('./profile.js');
  await m.startProfileEdit(id);
}
// (the action walls.resetOutline: ./actions.js)
async function resetProfile() {
  const { reset } = await actions.run('walls.resetOutline', { walls: walls() });
  if (!reset.length) shell().toast('None of the selected walls has an edited outline.', 'warn');
}

export default {
  id: 'arch-walls',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api) {
    api.whatsNew.notes(WHATS_NEW_NOTES);
    api.categories.register('wall', {
      order: 0, label: 'Walls', one: 'Wall', group: 'model', ifc: 'IfcWall', typed: 10, icon: 'wall', pickPriority: 4,
      // it moves by its two ends; Flip Orientation turns its layers inside out; its volume is its area by its thickness
      moves: 'line', flip: (el) => ({ flip: !el.flip }), volume: (el, g, c) => wallArea(el, c) * (g.Tmean ?? g.T),
      // a glazed facade's type picks profile bars (these fields of its curtain): they are brought into the project
      // before it is shown (facade.js)
      typeProfiles: ['curtain.vBar', 'curtain.hBar', 'curtain.edgeBar'],
      beforeTypeSettings: (t, doc) => { if (t.curtain) facade.kit?.(doc); },
      // what a tag of a wall reads: its type's mark, beside it
      tag: (_el, g, { type: t }) => ({ anchor: g ? G.mid(g.center[0], g.center[1]) : null, lines: [t?.typeMark || t?.name || ''], shape: 'box', off: () => G.mul(g.n, g.T / 2 + 500) }),
      // walls of a curtain wall type, selected, have a tab of their own
      contextTab: (els, doc) => (els.every((e) => !!doc.type(e.typeId)?.curtain) ? { kind: 'facade', title: 'Selected: Glazed Facades' } : null),
    });
    api.params.register('wall', { instance: WALL_INSTANCE, type: wallTypeParams });
    api.ops.raise('wall', raiseBaseTop); // (it rises by its base offset, and its top offset where its top is tied to a storey)
    api.catalog.register({ order: 10, types: WALL_TYPES, defaults: { wall: WALL_DEFAULT } });
    api.schedules.register('wall', {
      fields: ['family', 'type', 'baseLevel', 'length', 'height', 'area', 'volume', 'function', 'count'],
      available: ['family', 'type', 'baseLevel', 'topLevel', 'length', 'height', 'area', 'volume', 'thickness', 'function', 'mark', 'comments', 'count'],
      totals: true,
    });
    // what else is worked out again after a change: the walls a changed wall may join or be embedded in (geom.js,
    // wallsReading), and walls whose top or bottom is connected to a roof, slab or ceiling worked out again; with
    // what each of those walls hosts
    const follow = (regen: Regen, ids: Set<string>, id: string) => { ids.add(id); for (const h of regen.hostedOf(id)) if (!h.viewId) ids.add(h.id); };
    api.regen.addRule(({ regen, changes, ids, cats }) => { if (cats.has('wall')) for (const id of wallsReading(regen as AppRegen, changes)) follow(regen, ids, id); }, { order: 10 });
    api.regen.addRule(({ doc, regen, ids }) => {
      for (const w of doc.byCatShared('wall')) if ((w.attachTop && ids.has(w.attachTop)) || (w.attachBase && ids.has(w.attachBase))) follow(regen, ids, w.id);
    }, { order: 50 });
    api.regen.register('wall', { geometry: (regen, el) => wallGeo(regen as AppRegen, el) });
    // the grid of the walls near each point (geom.js) is kept on the app's regen: another project open, it goes
    api.onDeactivate(app.bus.on('docattach', () => forgetWallGrid(app.regen as AppRegen)));
    api.solids.register('wall', (_el, g, detail) => wallParts(g, detail), { in3d: true, cut: true, meshPick: true });
    api.planDisplay.register('walls', { order: 70, ...planWalls });
    api.ifc.export.register('walls', { order: 10, run: ifcWalls });
    api.ifc.import.register('walls', { order: 10, classes: ['IFCWALL', 'IFCWALLSTANDARDCASE', 'IFCWALLELEMENTEDCASE'], read: readWall });

    // the tools: each command says the class it makes, and which walls it is the one for (Create Same Type)
    api.commands.register('wall', { label: 'Wall', icon: 'wall', keys: ['WA'], path: 'Architecture > Elements', creates: 'wall', run: tool(WallTool, false) });
    api.commands.register('wallStructural', { label: 'Load-bearing Wall', icon: 'swall', path: 'Structure > Elements', creates: 'wall', makes: (el) => !!el.structural && !leans(el), run: tool(WallTool, true) });
    api.commands.register('wallTapered', { label: 'Tapered Wall', icon: 'twall', path: 'Structure > Elements', creates: 'wall', makes: leans, run: tool(TaperedWallTool) });
    // a wall's outline in elevation; a double-click on a wall in a section or in 3D edits it
    api.commands.register('editProfile', { label: 'Edit Wall Outline', icon: 'editprofile', path: 'Selected: Walls > Mode', run: () => editProfile() });
    api.commands.register('resetProfile', { label: 'Reset Wall Outline', icon: 'resetprofile', path: 'Selected: Walls > Mode', run: resetProfile });
    api.ops.onEdit('wall', (el, { view }) => {
      if (view?.kind !== 'section' && view?.kind !== '3d') return false;
      // (a curtain wall's facade is edited instead, where facades are loaded)
      if (app.doc.type(el.typeId)?.curtain && facade.edit) facade.edit(el); else editProfile(el.id);
      return true;
    });
    // the selected walls' tops run under, or bottoms stand on, a roof, slab or ceiling picked next (connect.js)
    for (const [id, def] of Object.entries({ resetOutline: RESET_OUTLINE, disconnect: DISCONNECT, toggleJoin: TOGGLE_JOIN })) api.actions.register(`walls.${id}`, def);
    api.commands.register('attachTop', { label: 'Connect Top/Bottom', icon: 'attach', run: () => startConnect(sel()) });
    api.commands.register('detachTop', { label: 'Disconnect Top/Bottom', icon: 'detach', run: () => actions.run('walls.disconnect', { walls: walls() }) });
    api.commands.register('disallowJoin', { label: 'Don\'t Join Ends', icon: 'join', run: () => actions.run('walls.toggleJoin', { walls: walls() }) });
  },
} satisfies Plugin;
