// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// MEP: what the disciplines share. Runs that join into networks with fittings and systems; the
// tools that draw runs and place components; plans, solids and IFC. The classes come from the
// plugins of their disciplines (mep-hvac, mep-plumbing, mep-electrical), each through mepClass
// (classes.js); the system types and which system a run belongs to from mep-system-assignment;
// anything more a plugin adds through the points here (networkSteps in network.js, for one).
import { MEP_CATS, isMEP } from './catalog.js';
import { buildMEP } from './network.js';
import { planMEP } from './plan.js';
import { MEP_FIELDS } from './params.js';
import { ifcMEP } from './ifc.js';
import { readMEP } from './ifcImport.js';
import { sampleMEP } from './sample.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import type { Plugin, PluginApi } from '../../src/plugin-api/index.js';
import type { Doc, RegenRule } from '../../src/plugin-api/declared.js';
import type { TypeConnector } from './catalog.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface ElementFields {
    load?: number;
    service?: string;
  }
  interface TypeFields {
    abbr?: string;
    load?: number;
    /** A run type's bend radius (times its size); a component type's connectors, neck and stand. */
    bend?: number;
    conns?: TypeConnector[];
    neck?: number;
    neckH?: number;
    standH?: number;
  }
}

// After a change: fittings and systems depend on every connected run and component.
const networkFollows: RegenRule = ({ regen, cats, addCat }) => { if ([...cats].some((c) => MEP_CATS.has(c))) { regen.drop('mep'); addCat(...MEP_CATS); } };

export default {
  id: 'mep-core',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api: PluginApi) {
    api.whatsNew.notes(WHATS_NEW_NOTES); // (what is new of it: ./whatsnew.js)
    api.params.register('mep', { fields: MEP_FIELDS }); // the columns every MEP class can show in a schedule
    api.regen.share('mep', (regen) => buildMEP(regen.doc, (el) => regen.get(el.id))); // the network: regen.shared('mep')
    api.regen.addRule(networkFollows, { order: 120 });
    api.planDisplay.register('mep', { order: 130, ...planMEP });
    // IFC: flows are written in m3/s, so the file needs that unit when there is anything of MEP
    api.ifc.import.register('mep', { order: 80, run: readMEP });
    api.ifc.export.register('mep', { order: 130, run: ifcMEP, units: (doc: Doc) => ([...doc.elements()].some((e) => isMEP(e.cat)) ? ['flow'] : []) });

    api.sample.contribute(sampleMEP, { order: 200 }); // the sample office's fit-out, between its building and its drawings: the content here, then each plugin's part
  },
} satisfies Plugin;
