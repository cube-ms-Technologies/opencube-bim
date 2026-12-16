// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Tags: the label of an element in a plan (a door's mark, a room's name, number and area, a duct's
// size), placed with the Tag tool or for every door, window and room at once, with or without a
// leader. What a tag reads is its element's class to say (`tag` in the class's definition).
import { app } from '../../src/plugin.js';
import * as G from '../../src/core/geom.js';
import { boolP } from '../../src/plugin/model.js';
import { TAG_LEADER_PROPS } from '../annotate-drafting/public.js';
import { tagContent } from '../../src/plugin/views.js';
import { drawTagIn, tagReads } from './draw.js';
import { TagTool } from './tool.js';
import { noteGrips } from '../annotate-drafting/public.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { TAG_ALL } from './actions.js';
import { actions } from '../../src/plugin.js';
import { shell } from '../../src/plugin/ui.js';
import type { PointLike, Vec2 } from '../../src/core/geom.js';
import type { ElementRecord } from '../../src/plugin-api/declared.js';
import type { Doc as ModelDoc } from '../../src/plugin/model.js';
import type { Plugin } from '../../src/plugin-api/index.js';
import type { Grip, ViewController } from '../../src/plugin/tools.js';
import type { PlanController } from './tool.js';

// A double-click on a tag edits what its class says it edits: a room's name, a door's mark.
function editThroughTag(tag: ElementRecord, { event }: { event: { sx: number; sy: number } }) {
  const doc = app.doc;
  const target = doc.el(tag.hostId as string);
  const edit = target && tagContent(doc, app.regen, tag)?.edit;
  // (the double-click is taken either way: a tag with nothing to edit does nothing)
  if (target && edit) {
    const now = (target[edit.field] as string | undefined) || '';
    shell().inlineEdit(event.sx, event.sy, now, (t) => doc.run(edit.name, () => doc.setEl(target.id, { [edit.field]: t })));
  }
  return true;
}

// A tag's grip in a plan: its head (its text, or its box), which drags its offset from its element.
function headGrip(el: ElementRecord, v: ViewController): Grip[] {
  const it = v.displayList?.()?.byId?.get(el.id)?.find((x) => x.t === 'text' || x.t === 'poly');
  const p = it ? (it.p || (it.pts ? G.polyCentroid(it.pts) : null)) : null;
  if (!p) return [];
  const drop = (cur: Vec2) => app.doc.run('Move Tag', () => app.doc.setEl(el.id, { off: G.add(el.off || [0, 0], G.sub(cur, p)) }));
  return [{ id: el.id, p, drag: () => {}, overlay: (g, cur) => { if (cur) g.circle(cur, 0, { px: 5 }); }, drop }];
}

export default {
  id: 'tags',
  version: '1.0.0',
  // 2: a tag says the element it is of in hostId (was target)
  schemaVersion: 2,
  migrate(json, from) {
    if (from >= 2) return;
    const els = json.elements;
    if (!els) return;
    for (const [id, el] of Object.entries(els)) {
      if (el.cat !== 'tag' || el.target === undefined) continue;
      const { target, ...rest } = el;
      els[id] = target ? { ...rest, hostId: target as string } : rest;
    }
  },
  requires: ['annotate-drafting'],
  optional: [],
  activate(api) {
    // its icons, its own and not the core's (the tags in the accent, a tint inside)
    api.icons.register('roomtag', '<rect style="stroke:var(--icon-accent,#3d8dbb);fill:var(--icon-accent,#3d8dbb);fill-opacity:.2"'
      + ' x="5" y="9" width="22" height="14" rx="3"/><path d="M10 14h12M12 18h8"/>');
    api.icons.register('tagall', '<rect x="11" y="12" width="10" height="8"/><path d="M8.5 10l3 2M23.5 22l-3-2"/>'
      + '<rect style="stroke:var(--icon-accent,#3d8dbb);fill:var(--icon-accent,#3d8dbb);fill-opacity:.2" x="3" y="3" width="11" height="7" rx="2"/>'
      + '<rect style="stroke:var(--icon-accent,#3d8dbb);fill:var(--icon-accent,#3d8dbb);fill-opacity:.2" x="18" y="22" width="11" height="7" rx="2"/>');
    api.whatsNew.notes(WHATS_NEW_NOTES); // (what is new of it: ./whatsnew.js)
    // placed by its element at an offset of its own (moved on its own, the offset moves; copied only with its element), with the
    // grips of its leader (annotate-drafting) and, in a plan, of its head; a discipline's plan draws it as it is
    api.categories.register('tag', {
      order: 620, label: 'Tags', one: 'Tag', group: 'annotation', viewSpecific: true, byHost: true, hostOffset: 'off',
      viewGrips: noteGrips, grips: headGrip, icon: 'tag', pickPriority: 0, groupable: false, undimmed: true, partShared: true,
    });
    api.params.register('tag', { instance: [boolP('leader', 'Leader Line', 'Graphics'), ...TAG_LEADER_PROPS] });
    api.annotations.register('tag', drawTagIn, { reads: tagReads });
    api.ops.onEdit('tag', editThroughTag);
    // the sample's tags: made by the sample's drawings where they made them, through this
    api.sample.contribute(({ doc, made }) => {
      (made as Record<string, unknown>).tag = (viewId: string, hostId: string, off: PointLike) => (doc as ModelDoc).addEl({ cat: 'tag', viewId, hostId, off });
    }, { order: 290 });

    const path = 'Document > Tags';
    api.actions.register('tags.tagAll', TAG_ALL);
    api.commands.register('tag', { label: 'Tag by Layer', icon: 'tag', keys: ['TG'], path, creates: 'tag', run: () => shell().setTool(new TagTool()) });
    api.commands.register('tagAll', {
      label: 'Tag All', icon: 'tagall', keys: ['TA'], path,
      run: async () => {
        const v = (shell().activeView?.kind === 'plan' ? shell().activeView : null) as PlanController | null;
        if (!v) { shell().toast('Open a plan view first.', 'warn'); return; }
        // what the plan on screen shows on its own storey (the action tags those: ./actions.js)
        const dl = v.displayList();
        const hosts = [...dl.byId.keys()].filter((id) => dl.byId.get(id)?.some((it) => !it.under));
        const { ids } = (await actions.run('tags.tagAll', { view: v.id, cats: ['door', 'window', 'room'], hosts })) as { ids: string[] };
        shell().toast(ids.length ? `${ids.length} tags added (doors, windows, rooms).` : 'Everything visible is already tagged.');
      },
    });
    api.commands.register('roomTag', {
      label: 'Tag Room', icon: 'roomtag', keys: ['RT'], path: 'Architecture > Rooms', run: () => shell().setTool(new TagTool('room')),
    });
    // its places on the ribbon, among the kernel's and other plugins': a panel's place on its tab (or among the
    // panels of a selection), then each item's in the panel and in its stack, from 0; null leaves a place to another
    api.ribbon.addPanel('architecture', ['Rooms', [null, [null, 'roomTag', 'tagAll']]], { at: 4 });
    api.ribbon.addPanel('annotate', ['Tags', ['tag', 'tagAll', 'roomTag']], { at: 3 });
    api.ribbon.addQuick('tag', { at: 5 }); // (on the quick access bar, between Dimension and Text)
  },
} satisfies Plugin;
