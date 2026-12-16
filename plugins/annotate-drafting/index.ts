// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Drafting: 2D lines, hatch areas, text and 2D symbols; leaders; keynotes, with the project's
// keynote list; riser numbers; 2D views (views drawn without the model) and legends (tables made
// from the project: symbols, materials, line styles, keynotes, and the kinds other plugins bring).
import { SketchTool } from '../../src/plugin/tools.js';
import { listToItems } from '../../src/plugin/model.js';
import { SimpleLineTool } from '../../src/tools/draw.js';
import { drawLine2d, drawHatch, drawText, drawSymbol2d, drawKeynoteNote, drawRisers, readsNothing, keynoteReads, riserReads } from './draw.js';
import { LINE_INSTANCE, TEXT_INSTANCE, SYMBOL_INSTANCE, HATCH_INSTANCE } from './params.js';
import { SymbolTool, TextTool } from './tools.js';
import { HATCH_KIND } from './sketch.js';
import { KEYNOTE_INSTANCE, keynoteOptions, keynoteScopes } from './keynotes.js';
import { keynotesLegend } from './keynoteLegend.js';
import { keynoteListDialog, newKeynoteLegend } from './keynotesUI.js';
import { NOTE_LEADER_PROPS } from './leaders.js';
import { RISER_INSTANCE } from './riserNumbers.js';
import { DraftingView, draftingViewParams, DRAFTING_PAPER } from './draftingView.js';
import { legendViewParams } from './legend.js';
import { newDraftingView, newLegend } from './draftingUI.js';
import { noteGrips, TextLeaderTool, KeynoteTool, addLeader, removeLeaders, straightenLeaders, reattachLeaders, riserNumbersCommand } from './annoTools.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { ADD_TAG_LEADERS, REMOVE_LEADERS, STRAIGHTEN_LEADERS, REATTACH_ARROWS, RISER_NUMBERS, NEW_DRAFTING_VIEW, NEW_LEGEND, SET_KEYNOTES } from './actions.js';
import { shell } from '../../src/plugin/ui.js';
import type { ProjectData } from '../../src/plugin/model.js';
import type { ViewRecord } from '../../src/plugin-api/declared.js';
import type { Plugin, PluginApi } from '../../src/plugin-api/index.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface ElementFields {
    leader?: boolean;
    freeEnd?: boolean;
    end?: number[];
    elbow?: number[];
    start?: number;
    along?: string;
    across?: string;
    arrow?: string;
    show?: string;
    reverse?: boolean;
    /** A text's size. */
    size?: number;
    bold?: boolean;
    box?: boolean;
    mask?: boolean;
    key?: string;
    order?: number;
    /** A filled region's pattern. */
    pattern?: string;
  }
  interface ViewFields {
    /** A keynote legend's scope: 'project' or 'sheet'. */
    keynoteScope?: string;
  }
}

export default {
  id: 'annotate-drafting',
  version: '1.0.0',
  // 2: a keynote placed on an element and a stair's riser numbers say that element in hostId (was target)
  // 3: each key of the Keynote List is a meta record of its own (they were a list in the record 'keynotes')
  schemaVersion: 3,
  // (json: the project's records by collection and id, as src/model/doc.js keeps them)
  migrate(json: ProjectData, from: number) {
    if (from < 3 && Array.isArray(json.meta?.keynotes?.list)) {
      json.meta.keynotes = { ...json.meta.keynotes, list: json.meta.keynotes.list.map((k) => ({ ...k, id: k.key })) };
      listToItems(json, 'keynotes', 'keynote');
    }
    if (from >= 2) return;
    const els = json.elements || {};
    for (const [id, el] of Object.entries(els)) {
      if ((el.cat !== 'keynote' && el.cat !== 'riserNum') || el.target === undefined) continue;
      const { target, ...rest } = el;
      els[id] = target ? { ...rest, hostId: target } : rest;
    }
  },
  requires: [],
  optional: [],
  activate(api: PluginApi) {
    api.whatsNew.notes(WHATS_NEW_NOTES);
    api.categories.register('text', { order: 630, label: 'Text Notes', one: 'Text Note', group: 'annotation', viewSpecific: true, viewGrips: noteGrips, viewGripsOnly: true, icon: 'text', pickPriority: 0, groupable: false, partShared: true, undimmed: true });
    api.categories.register('dline', { order: 670, label: '2D Lines', one: '2D Line', group: 'annotation', viewSpecific: true, icon: 'detailline', pickPriority: 3, groupable: false, pickLines: true, partShared: true, moves: 'line', undimmed: true });
    api.categories.register('region', { order: 680, label: 'Hatch Areas', one: 'Hatch Area', group: 'annotation', viewSpecific: true, icon: 'region', pickPriority: 6, groupable: false, partShared: true, moves: 'outline', undimmed: true });
    api.categories.register('symbol', { order: 700, label: '2D Symbols', one: '2D Symbol', group: 'annotation', viewSpecific: true, icon: 'symbol2d', partShared: true });
    api.categories.register('keynote', { order: 640, label: 'Keynotes', one: 'Keynote', group: 'annotation', viewSpecific: true, viewGrips: noteGrips, viewGripsOnly: true, undimmed: true });
    api.categories.register('riserNum', { order: 650, label: 'Riser Numbers', one: 'Riser Numbers', group: 'annotation', viewSpecific: true, byHost: true, undimmed: true }); // (placed by their stair)
    api.params.register('text', { instance: TEXT_INSTANCE });
    api.params.register('keynote', { instance: [...KEYNOTE_INSTANCE, ...NOTE_LEADER_PROPS] });
    api.params.register('riserNum', { instance: RISER_INSTANCE });
    api.params.register('dline', { instance: LINE_INSTANCE });
    api.params.register('region', { instance: HATCH_INSTANCE });
    api.params.register('symbol', { instance: SYMBOL_INSTANCE });
    api.annotations.register('text', drawText, { reads: readsNothing });
    api.annotations.register('dline', drawLine2d, { reads: readsNothing });
    api.annotations.register('region', drawHatch, { reads: readsNothing });
    api.annotations.register('symbol', drawSymbol2d, { reads: readsNothing });
    api.annotations.register('keynote', drawKeynoteNote, { reads: keynoteReads });
    api.annotations.register('riserNum', drawRisers, { reads: riserReads });
    api.sketch.registerKind('region', HATCH_KIND);
    api.views.registerKind('drafting', { controller: (id) => new DraftingView(id), params: draftingViewParams, paper: DRAFTING_PAPER });
    api.views.registerKind('legend', { controller: (id) => new DraftingView(id), params: legendViewParams, paper: DRAFTING_PAPER });
    // the project's keynotes: the choices of the Keynote row every element and type shows, and of a material's
    api.keynotes.list({ options: (doc) => keynoteOptions(doc) });
    // the keynotes legend: the keys used in the project, or on the sheets the legend is placed on (where a plugin brings sheets)
    api.legends.register('keynotes', {
      label: 'Keynotes', order: 60, layout: keynotesLegend,
      params: () => [{ key: 'keynoteScope', label: 'Keynotes Listed', group: 'Other', kind: 'enum', options: keynoteScopes, get: (x: ViewRecord) => x.keynoteScope || 'project', set: (val: string) => ({ keynoteScope: val === 'sheet' ? 'sheet' : undefined }) }],
    });
    api.commands.register('dline', { label: '2D Line', icon: 'detailline', keys: ['DL'], path: 'Document > Drafting', run: () => shell().setTool(new SimpleLineTool('dline', '2D Line', { chain: true, viewSpecific: true, allowSection: true })) });
    api.commands.register('region', { label: 'Hatch Area', icon: 'region', keys: ['FR'], path: 'Document > Drafting', run: () => shell().setTool(new SketchTool('region')) });
    api.commands.register('symbol2d', { label: '2D Symbol', icon: 'symbol2d', keys: ['DS'], path: 'Document > Drafting', run: () => shell().setTool(new SymbolTool()) });
    api.commands.register('breakLine', { label: 'Break Line', icon: 'symbol2d', keys: ['BL'], path: 'Document > Drafting', run: () => shell().setTool(new SymbolTool('break')) });
    // leaders, keynotes placed in views, riser numbers (./annoTools.js)
    api.commands.register('textLeader', { label: 'Text with Leader', icon: 'textleader', keys: ['LT'], path: 'Drafting > Text', run: () => shell().setTool(new TextLeaderTool()) });
    for (const [id, def] of Object.entries({ addTagLeaders: ADD_TAG_LEADERS, removeLeaders: REMOVE_LEADERS, straightenLeaders: STRAIGHTEN_LEADERS, reattachArrows: REATTACH_ARROWS, riserNumbers: RISER_NUMBERS, newDraftingView: NEW_DRAFTING_VIEW, newLegend: NEW_LEGEND, setKeynotes: SET_KEYNOTES })) api.actions.register(`annotate.${id}`, def);
    api.commands.register('addLeader', { label: 'Add Leader', icon: 'addleader', path: 'Drafting > Text', run: () => addLeader() });
    api.commands.register('removeLeaders', { label: 'Remove Leaders', icon: 'removeleader', path: 'Drafting > Text', run: () => removeLeaders() });
    api.commands.register('straightenLeader', { label: 'Straighten Leader', icon: 'straightenleader', path: 'Drafting > Text', run: () => straightenLeaders() });
    api.commands.register('reattachLeader', { label: 'Re-attach Arrow', icon: 'reattach', path: 'Drafting > Tags', run: () => reattachLeaders() });
    api.commands.register('keynoteTag', { label: 'Keynote Tag', icon: 'keynote', keys: ['KN'], path: 'Drafting > Keynotes', run: () => shell().setTool(new KeynoteTool('element')) });
    api.commands.register('freeKeynote', { label: 'Free Keynote', icon: 'keynotefree', keys: ['KU'], path: 'Drafting > Keynotes', run: () => shell().setTool(new KeynoteTool('free')) });
    api.commands.register('keynoteList', { label: 'Keynote List', icon: 'keynotelist', keys: ['KL'], path: 'Drafting > Keynotes', run: () => keynoteListDialog() });
    api.commands.register('keynoteLegend', { label: 'Keynotes Legend', icon: 'keynotelegend', path: 'Drafting > Keynotes', run: () => newKeynoteLegend() });
    api.commands.register('riserNumber', { label: 'Riser Numbers', icon: 'risernum', keys: ['RN'], path: 'Drafting > Tags', run: () => riserNumbersCommand() });
    api.commands.register('draftingView', { label: '2D View', icon: 'draftview', path: 'Views > New Views', run: () => newDraftingView() });
    api.commands.register('legend', { label: 'Legend', icon: 'legend', keys: ['LG'], path: 'Views > New Views', run: () => newLegend() });
    api.commands.register('text', { label: 'Text', icon: 'text', keys: ['TX'], path: 'Document > Text', creates: 'text', run: () => shell().setTool(new TextTool()) });
  },
} satisfies Plugin;
