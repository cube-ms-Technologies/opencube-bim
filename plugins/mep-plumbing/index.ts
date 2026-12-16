// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Plumbing: pipes, sanitary fixtures and sprinklers.
import { mepClass, mepTool } from '../mep-core/public.js';
import { mepContent } from '../mep-core/catalog.js';
import { runTag, markTag } from '../mep-core/tags.js';
import { MEPRunTool, MEPComponentTool } from '../mep-core/tools.js';
import type { Plugin, PluginApi } from '../../src/plugin-api/index.js';
import { PLUMBING_TYPES, PLUMBING_DEFAULTS, PIPE_SIZES, pipeOD } from './catalog.js';
import { samplePlumbing } from './sample.js';

export default {
  id: 'mep-plumbing',
  version: '1.0.0',
  schemaVersion: 1,
  requires: ['mep-core'],
  optional: [],
  activate(api: PluginApi) {
    // what each class is (mepClass in plugins/mep-core/classes.js says what each part means)
    mepClass(api, 'pipe', {
      tag: runTag, order: 490, typed: 180, label: 'Pipes', one: 'Pipe', ifc: 'IfcPipeSegment', mep: 'plumbing', systems: true,
      run: {
        domain: 'pipe', fitting: 'Pipe Fitting', belowSlab: 250, slope: true,
        section: { shape: 'round', sizes: PIPE_SIZES, d: 50, od: pipeOD, showOD: true },
        ifc: {
          pre: 'RIGIDSEGMENT', port: 'PIPE', fitting: 'IfcPipeFitting', qto: ['Qto_PipeSegmentBaseQuantities', 'GrossCrossSectionArea'],
          type: (text) => (/pvc|dwv/.test(text) ? 'pt-pvc' : /copper/.test(text) ? 'pt-copper' : 'pt-steel'),
          size: (text) => { const m = /\bdn\s*(\d+)/.exec(text); return m ? Number(m[1]) : null; },
        },
      },
      schedule: ['systemType', 'systemName', 'type', 'size', 'length', 'level', 'count'],
    });
    // (Walk's map draws a sanitary fixture as it draws furniture)
    mepClass(api, 'plumbFixture', {
      tag: markTag, order: 500, typed: 230, label: 'Sanitary Fixtures', one: 'Sanitary Fixture', ifc: 'IfcSanitaryTerminal', mep: 'plumbing', systems: true, flow: true, walkMap: 'fitting',
      ifcRead: {
        IfcSanitaryTerminal: (pre, text) => (/^(TOILETPAN|WCSEAT|URINAL|BIDET|CISTERN)$/.test(pre) || /\bwc\b|toilet|closet|urinal/.test(text) ? 'pf-wc'
          : pre === 'SINK' || /sink/.test(text) ? 'pf-sink' : 'pf-basin'),
        IfcWasteTerminal: () => 'pf-fd',
      },
      schedule: ['mark', 'family', 'type', 'level', 'count'],
    });
    mepClass(api, 'sprinkler', {
      order: 510, typed: 240, label: 'Sprinklers', one: 'Sprinkler', ifc: 'IfcFireSuppressionTerminal', ifcPre: 'SPRINKLER', mep: 'plumbing', ceiling: true, systems: true, flow: true,
      ifcRead: { IfcFireSuppressionTerminal: () => 'sp-pendent' },
      schedule: ['family', 'type', 'systemName', 'level', 'count'],
    });
    api.onDeactivate(mepContent.add({ types: PLUMBING_TYPES, defaults: PLUMBING_DEFAULTS }));
    api.sample.contribute(samplePlumbing, { order: 204 });

    api.commands.register('pipe', { label: 'Pipe', icon: 'pipe', keys: ['PI'], path: 'MEP > Piping', run: mepTool(MEPRunTool, 'pipe') });
    api.commands.register('plumbFixture', { label: 'Sanitary Fixture', icon: 'plumbfixture', keys: ['PX'], path: 'MEP > Piping', run: mepTool(MEPComponentTool, 'plumbFixture', 'Sanitary Fixture') });
    api.commands.register('sprinkler', { label: 'Sprinkler', icon: 'sprinkler', keys: ['SK'], path: 'MEP > Piping', run: mepTool(MEPComponentTool, 'sprinkler', 'Sprinkler') });
  },
} satisfies Plugin;
