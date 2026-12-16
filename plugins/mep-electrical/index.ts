// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Electrical: cable trays, conduits, light fixtures, outlets and electrical equipment.
import { mepClass, mepTool } from '../mep-core/public.js';
import { mepContent } from '../mep-core/catalog.js';
import { runTag, markTag } from '../mep-core/tags.js';
import { MEPRunTool, MEPComponentTool } from '../mep-core/tools.js';
import type { Plugin, PluginApi } from '../../src/plugin-api/index.js';
import type { MEPRunIfc } from '../mep-core/classes.js';
import { ELECTRICAL_TYPES, ELECTRICAL_DEFAULTS, CONDUIT_SIZES } from './catalog.js';
import { sampleElectrical } from './sample.js';

// cable trays and conduits are cable carriers in IFC
const CARRIER: Pick<MEPRunIfc, 'port' | 'fitting' | 'qto' | 'carrier'> = { port: 'CABLECARRIER', fitting: 'IfcCableCarrierFitting', qto: ['Qto_CableCarrierSegmentBaseQuantities', 'CrossSectionArea'], carrier: true };

export default {
  id: 'mep-electrical',
  version: '1.0.0',
  schemaVersion: 1,
  requires: ['mep-core'],
  optional: [],
  activate(api: PluginApi) {
    // what each class is (mepClass in plugins/mep-core/classes.js says what each part means)
    mepClass(api, 'cableTray', {
      tag: runTag, order: 520, typed: 190, label: 'Cable Trays', one: 'Cable Tray', ifc: 'IfcCableCarrierSegment', mep: 'electrical',
      run: {
        domain: 'tray', fitting: 'Cable Tray Fitting', belowSlab: 200,
        section: { shape: 'channel', w: 300, h: 100 },
        ifc: { ...CARRIER, pre: 'CABLETRAYSEGMENT', type: (text) => (/solid/.test(text) ? 'tt-solid' : 'tt-ladder') },
      },
      schedule: ['type', 'size', 'length', 'level', 'count'],
    });
    mepClass(api, 'conduit', {
      tag: runTag, order: 530, typed: 200, label: 'Conduits', one: 'Conduit', ifc: 'IfcCableCarrierSegment', mep: 'electrical',
      run: {
        domain: 'conduit', fitting: 'Conduit Fitting', belowSlab: 200,
        section: { shape: 'round', sizes: CONDUIT_SIZES, d: 25, od: (dn) => dn + 4 },
        ifc: { ...CARRIER, pre: 'CONDUITSEGMENT', type: (text) => (/pvc/.test(text) ? 'cdt-pvc' : 'cdt-emt') },
      },
      schedule: ['type', 'size', 'length', 'level', 'count'],
    });
    mepClass(api, 'lightFixture', {
      tag: (_el, g, { type }) => ({ anchor: g?.p, lines: [type?.typeMark || type?.family?.split(' ')[0] || 'L'], shape: 'hex' }),
      order: 540, typed: 250, label: 'Light Fixtures', one: 'Light Fixture', ifc: 'IfcLightFixture', mep: 'electrical', ceiling: true, load: true,
      ifcRead: { IfcLightFixture: (pre, text) => (/linear|pendant|strip|batten/.test(text) ? 'lf-linear' : pre === 'POINTSOURCE' || /down|spot/.test(text) ? 'lf-down' : 'lf-troffer') },
      schedule: ['family', 'type', 'load', 'level', 'count'],
    });
    mepClass(api, 'elecFixture', {
      order: 550, typed: 260, label: 'Electrical Outlets', one: 'Electrical Outlet', ifc: 'IfcOutlet', mep: 'electrical', load: true, onWall: true,
      ifcRead: {
        IfcOutlet: (pre, text) => (/^(DATAOUTLET|COMMUNICATIONSOUTLET|TELEPHONEOUTLET|AUDIOVISUALOUTLET)$/.test(pre) || /data|network|telephone|\btv\b/.test(text) ? 'ef-data' : 'ef-socket'),
        IfcSwitchingDevice: () => 'ef-switch',
      },
      schedule: ['family', 'type', 'load', 'level', 'count'],
    });
    mepClass(api, 'elecEquip', {
      tag: markTag, order: 560, typed: 270, label: 'Electrical Equipment', one: 'Electrical Equipment', ifc: 'IfcElectricDistributionBoard', mep: 'electrical', onWall: true,
      ifcRead: { IfcElectricDistributionBoard: () => 'ee-panel', IfcElectricDistributionPoint: () => 'ee-panel' },
      schedule: ['mark', 'family', 'type', 'level', 'count'],
    });
    api.onDeactivate(mepContent.add({ types: ELECTRICAL_TYPES, defaults: ELECTRICAL_DEFAULTS }));
    api.sample.contribute(sampleElectrical, { order: 206 });

    api.commands.register('cableTray', { label: 'Cable Tray', icon: 'cabletray', keys: ['CT'], path: 'MEP > Electrical', run: mepTool(MEPRunTool, 'cableTray') });
    api.commands.register('conduit', { label: 'Conduit', icon: 'conduit', keys: ['CN'], path: 'MEP > Electrical', run: mepTool(MEPRunTool, 'conduit') });
    api.commands.register('lightFixture', { label: 'Light Fixture', icon: 'lightfixture', keys: ['LF'], path: 'MEP > Electrical', run: mepTool(MEPComponentTool, 'lightFixture', 'Light Fixture') });
    api.commands.register('elecFixture', { label: 'Electrical Outlet', icon: 'elecfixture', keys: ['EF'], path: 'MEP > Electrical', run: mepTool(MEPComponentTool, 'elecFixture', 'Electrical Outlet') });
    api.commands.register('elecEquip', { label: 'Electrical Equipment', icon: 'elecequip', keys: ['EE'], path: 'MEP > Electrical', run: mepTool(MEPComponentTool, 'elecEquip', 'Electrical Equipment') });
  },
} satisfies Plugin;
