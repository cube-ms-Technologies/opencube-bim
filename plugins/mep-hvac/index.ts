// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// HVAC: ducts, air terminals and mechanical equipment.
import { mepClass, mepTool } from '../mep-core/public.js';
import { mepContent } from '../mep-core/catalog.js';
import { runTag, markTag } from '../mep-core/tags.js';
import { MEPRunTool, MEPComponentTool } from '../mep-core/tools.js';
import type { Plugin, PluginApi } from '../../src/plugin-api/index.js';
import { HVAC_TYPES, HVAC_DEFAULTS } from './catalog.js';
import { sampleHVAC } from './sample.js';

export default {
  id: 'mep-hvac',
  version: '1.0.0',
  schemaVersion: 1,
  requires: ['mep-core'],
  optional: [],
  activate(api: PluginApi) {
    // what each class is (mepClass in plugins/mep-core/classes.js says what each part means)
    mepClass(api, 'duct', {
      tag: runTag, order: 460, typed: 170, label: 'Ducts', one: 'Duct', ifc: 'IfcDuctSegment', mep: 'mechanical', systems: true,
      run: {
        domain: 'air', fitting: 'Duct Fitting', belowSlab: 200,
        section: { shape: (t) => (t.shape === 'round' ? 'round' : 'rect'), w: 600, h: 400, d: 300 },
        ifc: { pre: 'RIGIDSEGMENT', port: 'DUCT', fitting: 'IfcDuctFitting', qto: ['Qto_DuctSegmentBaseQuantities', 'GrossCrossSectionArea'], type: (_text, round) => (round ? 'dut-round' : 'dut-rect') },
      },
      schedule: ['systemType', 'systemName', 'type', 'size', 'length', 'flow', 'level', 'count'],
    });
    mepClass(api, 'airTerminal', {
      tag: (el, g, { type }) => ({ anchor: g?.p, lines: [type?.family || '', `${Math.round(Number(el.flow ?? type?.flow ?? 0))} L/s`], shape: 'box' }),
      order: 470, typed: 210, label: 'Air Terminals', one: 'Air Terminal', ifc: 'IfcAirTerminal', mep: 'mechanical', ceiling: true, systems: true, flow: true,
      ifcRead: {
        IfcAirTerminal: (pre, text, sys) => (sys === 'ExhaustAir' || /exhaust/.test(text) ? 'at-eg300'
          : sys === 'ReturnAir' || /return/.test(text) || /^(GRILLE|REGISTER|LOUVRE)$/.test(pre) || /grille|register|louvre/.test(text) ? 'at-rg600' : 'at-sd600'),
      },
      schedule: ['mark', 'family', 'type', 'systemName', 'flow', 'level', 'count'],
    });
    mepClass(api, 'mechEquip', {
      tag: markTag, order: 480, typed: 220, label: 'Mechanical Equipment', one: 'Mechanical Equipment', ifc: 'IfcUnitaryEquipment', mep: 'mechanical', systems: true, source: true, ceilingAbove: 2000,
      ifcRead: { IfcUnitaryEquipment: (pre, text) => (pre === 'AIRHANDLER' || /\bahu\b|air.?handl/.test(text) ? 'me-ahu' : 'me-fcu'), IfcBoiler: () => 'me-wh' },
      schedule: ['mark', 'family', 'type', 'level', 'count'],
    });
    api.onDeactivate(mepContent.add({ types: HVAC_TYPES, defaults: HVAC_DEFAULTS }));
    api.sample.contribute(sampleHVAC, { order: 202 });

    api.commands.register('duct', { label: 'Duct', icon: 'duct', keys: ['DT'], path: 'MEP > HVAC', run: mepTool(MEPRunTool, 'duct') });
    api.commands.register('airTerminal', { label: 'Air Terminal', icon: 'airterminal', keys: ['AT'], path: 'MEP > HVAC', run: mepTool(MEPComponentTool, 'airTerminal', 'Air Terminal') });
    api.commands.register('mechEquip', { label: 'Mechanical Equipment', icon: 'mechequip', keys: ['ME'], path: 'MEP > Mechanical', run: mepTool(MEPComponentTool, 'mechEquip', 'Mechanical Equipment') });
  },
} satisfies Plugin;
