// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Railings: along a sketched path, or up the sides of a stair or a ramp; rails and balusters, square
// or swept from the type's profiles; or handrails on a wall.
import { app } from '../../src/plugin.js';
import { SketchTool } from '../../src/plugin/tools.js';
import { raiseField } from '../../src/plugin/model.js';
import { regenPaths } from '../../src/kernel/api.js';
import { ensureProfiles, profileContent } from '../profiles/public.js';
import { RAILING_INSTANCE, railingTypeParams } from './params.js';
import { RAILING_TYPES, PROFILE_RAILING_TYPES } from './catalog.js';
import { railingGeo, railingParts } from './geom.js';
import { planRailings } from './plan.js';
import { ifcRailing } from './ifc.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { shell } from '../../src/plugin/ui.js';
import type { Plugin } from '../../src/plugin-api/index.js';
import type { RailDef } from './geom.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface TypeFields {
    /** A railing type's rails, from the top; its round rail's and balusters' sizes, and the balusters' spacing. */
    rails?: RailDef[];
    railDia?: number;
    balSize?: number;
    balSpacing?: number;
    glass?: boolean;
    balProfile?: string;
    /** A railing on a wall: brackets in place of balusters, and how far the wall's face is from the rail's middle. */
    onWall?: boolean;
    reach?: number;
  }
}

export default {
  id: 'arch-railings',
  version: '1.0.0',
  schemaVersion: 1,
  requires: ['profiles'],
  optional: [],
  activate(api) {
    api.whatsNew.notes(WHATS_NEW_NOTES); // (what is new of it: ./whatsnew.js)
    api.categories.register('railing', { order: 150, typed: 100, label: 'Railings', one: 'Railing', group: 'model', byHost: true, ifc: 'IfcRailing', icon: 'railing', pickPriority: 3, ifcType: ['IFCRAILINGTYPE', 'HANDRAIL'], typeProfiles: ['topRailProfile', 'rails.profile', 'balProfile'], beforeTypeSettings: (_t, doc) => ensureProfiles(doc) }); // its types pick profiles (these fields), so load the built-in ones first
    api.params.register('railing', { instance: RAILING_INSTANCE, type: railingTypeParams });
    api.catalog.register({ order: 140, types: RAILING_TYPES, defaults: { railing: 'rl-1050' } });
    api.onDeactivate(profileContent.add({ kit: 'profiles', order: 20, types: PROFILE_RAILING_TYPES })); // the railings built on profiles, in the kit of profiles
    api.regen.register('railing', { geometry: railingGeo });
    // a railing on a stair or a ramp follows it: whatever class gives railings a path (regen.path)
    api.regen.addRule(({ cats, addCat }) => { if ([...regenPaths.keys()].some((c) => cats.has(c))) addCat('railing'); }, { order: 90 });
    api.solids.register('railing', (_el, g) => railingParts(g), { cut: true, meshPick: true });
    api.planDisplay.register('railings', { order: 116, ...planRailings });
    api.ifc.export.element('railing', ifcRailing);
    api.ops.transform('railing', (e, fn) => (e.path ? { path: e.path.map(fn) } : {}));
    api.ops.raise('railing', raiseField('offset'));
    // its path, sketched as one chain of lines
    api.sketch.registerKind('railing', {
      label: 'Railing', typeCat: 'railing', closed: false, named: true, pick: 'lines', in3d: true, ghost: true,
      prompt: () => 'Sketch the railing path, then click Finish (✓).',
      elements: (tool, r) => {
        const t = app.doc.type(shell().toolType('railing')) || app.doc.defaultType('railing');
        return r.path ? [{ cat: 'railing', typeId: t?.id, path: r.path, levelId: tool.levelId, offset: 0 }] : [];
      },
    });
    api.commands.register('railing', {
      label: 'Railing', icon: 'railing', keys: ['RA'], path: 'Architecture > Stairs & Ramps', creates: 'railing',
      run: () => { ensureProfiles(app.doc); shell().setTool(new SketchTool('railing')); },
    });
    api.ribbon.addContextual({ kind: 'railing', panels: [['Mode', ['editBoundary']]] });
    // Edit (a double-click) on a sketched railing in a plan: its path
    api.ops.onEdit('railing', (el, { view }) => {
      if (el.hostId || view.kind !== 'plan') return false;
      shell().setTool(new SketchTool('railing', el.id));
      return true;
    });
  },
} satisfies Plugin;
