// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The kernel's own operations on the project as actions (src/kernel/actions.js), registered by
// src/builtin.js and run by the commands (src/ui/commands.js). The model's operations (./ops.js)
// work on the open project, so these refuse another document.
import { deleteElements, pasteToLevels, uniqueName, addLevel } from './ops.js';
import { planView } from './views.js';
import { catOf } from './categories.js';
import { lockedMembers, isPinned } from './groups.js';
import { carryOverrides } from './overrides.js';
import { typeRefs, categories } from '../kernel/api.js';
import { classTrait } from './foreign.js';
                                                                                                                             

const IDS             = { type: 'array', items: { type: 'string' } };
const open = (ctx               ) => { if (ctx.app && ctx.doc !== ctx.app.doc) throw new Error('This works on the open project: run it on that.'); };
const viewOf = (doc                      , id        )             => { const v = doc.view(id); if (!v) throw new Error(`There is no view '${id}'.`); return v; };
const firstPlan = ({ doc }               )                    => [...doc.c.views.values()].find((v) => v.kind === 'plan') || null;

export const DELETE                                                                                        = {
  title: 'Delete',
  description: 'Deletes the given elements and views, with what goes with them (inserts in a deleted wall, tags of a deleted element...). Pinned elements, what a pinned model group holds, and members of a model group given on their own (Edit Group deletes those), stay. The result: how many were deleted, and those that stayed (pinned: the pinned ones and what pinned groups hold; locked: the members given on their own).',
  input: { type: 'object', additionalProperties: false, required: ['ids'], properties: { ids: IDS } },
  example: () => ({ ids: [] }),
  run: ({ ids }, ctx) => {
    open(ctx);
    const { doc } = ctx;
    const real = ids.filter((id) => doc.el(id) || doc.view(id));
    const pinned = real.filter((id) => doc.el(id) && isPinned(id)); // (what a pinned group holds is too)
    const locked = lockedMembers(real);
    const go = real.filter((id) => { return !pinned.includes(id) && !locked.includes(id); });
    let deleted = 0;
    if (go.length) doc.run('Delete', () => { deleted = deleteElements(go).size; });
    return { deleted, pinned, locked };
  },
};

export const COPY_TO_STOREYS                                                                    = {
  title: 'Copy to Storeys',
  description: 'Copies of the given elements on each of the storeys given, at the same place relative to each. The result: the copies.',
  input: { type: 'object', additionalProperties: false, required: ['ids', 'levels'], properties: { ids: IDS, levels: IDS } },
  example: () => ({ ids: [], levels: [] }),
  run: ({ ids, levels }, ctx) => {
    open(ctx);
    const { doc } = ctx;
    const bad = levels.find((l) => !doc.level(l));
    if (bad) throw new Error(`There is no storey '${bad}'.`);
    let made           = [];
    if (ids.length && levels.length) doc.run('Copy to Storeys', () => { made = pasteToLevels(ids.filter((id) => doc.el(id)), levels); });
    return { ids: made };
  },
};

export const SET_PINNED                                                                 = {
  title: 'Pin or Unpin',
  description: 'Pins the given elements (they cannot be moved or deleted until unpinned), or unpins them (pinned: false).',
  input: { type: 'object', additionalProperties: false, required: ['ids', 'pinned'], properties: { ids: IDS, pinned: { type: 'boolean' } } },
  example: () => ({ ids: [], pinned: true }),
  run: ({ ids, pinned }, { doc }) => {
    const list = ids.filter((id) => doc.el(id));
    doc.run(pinned ? 'Pin' : 'Unpin', () => { for (const id of list) doc.setEl(id, { pinned: pinned || undefined }); });
    return { ids: list.length };
  },
};

export const RENAME                                                                                 = {
  title: 'Rename',
  description: 'An element\'s name (rooms, grids, storeys, reference planes) or mark (the rest). A model group is renamed by its type.',
  input: { type: 'object', additionalProperties: false, required: ['id', 'name'], properties: { id: { type: 'string' }, name: { type: 'string' } } },
  example: ({ doc }) => { const l = doc.levels()[0]; return { id: l?.id || '', name: l?.name || 'Ground' }; },
  run: ({ id, name }, { doc }) => {
    const el = doc.el(id);
    if (!el) throw new Error(`There is no element '${id}'.`);
    if (el.cat === 'group') throw new Error('A model group is renamed by its type.');
    const key = ['room', 'grid', 'level', 'refplane'].includes(el.cat) ? 'name' : 'mark';
    doc.run('Rename', () => doc.setEl(id, { [key]: name }));
    return { id, [key]: name };
  },
};

// What Flip changes on an element: what its class says (flip in categories.register), or the boolean field it
// names (flipField), which the project saves so that an element whose plugin is not loaded still flips
const flipOf = (doc                      , e               )                                        => {
  const own = categories.get(e.cat)?.flip;
  if (own) return own;
  const f = classTrait(doc, e.cat, 'flipField');
  return f ? (x) => ({ [f]: !x[f] || undefined }) : null;
};

export const FLIP                                                    = {
  title: 'Flip Orientation',
  description: 'Each given wall turned to face the other way (its layers inside out), each door and window to face the other side, '
    + 'and each element whose class says what Flip changes. Other elements are left as they are.',
  input: { type: 'object', additionalProperties: false, required: ['ids'], properties: { ids: IDS } },
  example: () => ({ ids: [] }),
  run: ({ ids }, { doc }) => {
    let n = 0;
    doc.run('Flip', () => {
      for (const id of ids) {
        const e = doc.el(id);
        const how = e && flipOf(doc, e);
        if (!how) continue;
        doc.setEl(id, how(e));
        n++;
      }
    });
    return { flipped: n };
  },
};

// the types nothing uses (keeping one of each class, and the defaults) and the imported files no PDF uses
function unused(doc                      )                                                   {
  const used = new Set        ();
  for (const e of doc.elements()) if (e.typeId) used.add(e.typeId);
  for (const t of doc.c.types.values()) for (const refs of typeRefs.all()) for (const id of refs(t) || []) used.add(id);
  const defaults = new Set(Object.values(doc.settings.defaults || {}));
  const notUsed = [...doc.c.types.values()].filter((t) => !used.has(t.id) && !defaults.has(t.id));
  // a class none of whose types is used or a default keeps them all, so every class keeps one
  const types = notUsed.filter((t) => doc.typesOf(t.cat).filter((x) => used.has(x.id) || defaults.has(x.id)).length > 0);
  const usedFiles = new Set([...doc.elements()].map((e) => e.fileId).filter(Boolean));
  const files = [...(doc.c.files?.values() || [])].filter((f) => !usedFiles.has(f.id));
  return { types, files };
}

export const REMOVE_UNUSED                                                                                         = {
  title: 'Remove Unused',
  description: 'Removes the types nothing uses (keeping the defaults, and at least one of each class) and the imported files no PDF uses; with check: true it only says what would go. The result: the ids of the types and files.',
  input: { type: 'object', additionalProperties: false, properties: { check: { type: 'boolean' } } },
  example: () => ({ check: true }),
  run: ({ check }, { doc }) => {
    const { types, files } = unused(doc);
    if (!check && (types.length || files.length)) doc.run('Remove Unused', () => { for (const t of types) doc.remove('types', t.id); for (const f of files) doc.remove('files', f.id); });
    return { types: types.map((t) => t.id), files: files.map((f) => f.id), removed: !check };
  },
};

export const ADD_STOREY                                                                                                    = {
  title: 'Add Storey',
  description: 'A storey above the top one, at the top one\'s height above the one below it (else 3 m), or at the elevation given (mm), with its plans. The result: the storey.',
  input: { type: 'object', additionalProperties: false, properties: { elevation: { type: 'number' }, name: { type: 'string' } } },
  example: () => ({}),
  run: ({ elevation, name }, ctx) => {
    open(ctx);
    const { doc } = ctx;
    if (elevation === undefined) {
      const top = doc.levels().pop();
      const below = top && doc.levelBelow(top.id);
      const te = top?.elevation ?? 0;
      elevation = (top ? te + (below ? te - below.elevation : 3000) : 0)          ;
    }
    let lv                               ;
    doc.run('Add Storey', () => { lv = addLevel(elevation, name || undefined); });
    return { id: lv.id, name: lv.name, elevation };
  },
};

export const NEW_PLAN                                                                                              = {
  title: 'New Plan View',
  description: 'A plan view of a kind (floor, structural or ceiling): of the first storey that has none of that kind, else of the storey given (level, else the first), then named as a copy. The result: its view\'s id.',
  input: { type: 'object', additionalProperties: false, required: ['kind'], properties: { kind: { enum: ['floor', 'structural', 'ceiling'] }, level: { type: 'string' } } },
  example: () => ({ kind: 'ceiling' }),
  run: ({ kind, level }, { doc }) => {
    const have = new Set([...doc.c.views.values()].filter((v) => v.kind === 'plan' && v.sub === kind).map((v) => v.levelId));
    const missing = doc.levels().filter((l) => !have.has(l.id));
    const target = missing[0] || doc.level(level) || doc.levels()[0];
    if (!target) throw new Error('The project has no storeys.');
    const used = new Set([...doc.c.views.values()].map((x) => x.name));
    let v                 ;
    doc.run('New Plan View', () => { v = doc.add('views', planView(doc, target.id, kind, missing.length ? target.name : uniqueName(`${target.name} - Copy`, used))); });
    return { viewId: v.id };
  },
};

export const DUPLICATE_VIEW                                                                         = {
  title: 'Duplicate View',
  description: 'A copy of a view, named "Copy 1" after it; with annotations true its annotations (tags, dimensions, text...) are copied with it, and what is overridden or hidden of them follows. The result: the copy\'s id.',
  input: { type: 'object', additionalProperties: false, required: ['view'], properties: { view: { type: 'string' }, annotations: { type: 'boolean' } } },
  example: (ctx) => ({ view: firstPlan(ctx)?.id || '' }),
  run: ({ view, annotations = false }, { doc }) => {
    const v = viewOf(doc, view);
    const used = new Set([...doc.c.views.values()].map((x) => x.name));
    const copy             = { ...structuredClone(v), id: doc.newId('v'), name: uniqueName(`${v.name} Copy 1`, used) };
    if (copy.cam) delete copy.cam;
    doc.run('Duplicate View', () => {
      doc.add('views', copy);
      if (annotations) {
        const own = [...doc.elements()].filter((e) => e.viewId === v.id);
        const ids = new Map                (own.map((e) => [e.id, doc.newId('e')]));
        // one that refers to another of them (a dimension of a detail line, a tag on one) refers to its copy
        const to = (id        ) => ids.get(id) || id;
        for (const e of own) {
          const c                = { ...structuredClone(e), id: ids.get(e.id) ?? doc.newId('e'), viewId: copy.id };
          if (c.hostId != null) c.hostId = Array.isArray(c.hostId) ? c.hostId.map(to) : to(c.hostId);
          if (c.cat === 'dim' && c.refs) c.refs = c.refs.map((r) => (r.id ? { ...r, id: to(r.id) } : r));
          doc.addEl(c);
        }
        // Graphic Override: Element (and Hide in This View) follow the copied annotations
        if (copy.elOverrides) doc.patch('views', copy.id, { elOverrides: carryOverrides(copy.elOverrides, ids) });
        const hidden = copy.hidden;
        if (hidden?.length) doc.patch('views', copy.id, { hidden: [...hidden, ...[...ids].filter(([a]) => hidden.includes(a)).map(([, b]) => { return b; })] });
      }
    });
    return { viewId: copy.id };
  },
};

export const HIDE                                                                 = {
  title: 'Hide in View',
  description: 'The given elements hidden in a view (Show Hidden Elements brings them back).',
  input: { type: 'object', additionalProperties: false, required: ['view', 'ids'], properties: { view: { type: 'string' }, ids: IDS } },
  example: (ctx) => ({ view: firstPlan(ctx)?.id || '', ids: [] }),
  run: ({ view, ids }, { doc }) => {
    const v = viewOf(doc, view);
    if (ids.length) doc.run('Hide in This View', () => doc.patch('views', v.id, { hidden: [...new Set([...(v.hidden || []), ...ids])] }));
    return { hidden: (doc.view(view)?.hidden || []).length };
  },
};

export const HIDE_LAYERS                                                                                   = {
  title: 'Hide Layers in View',
  description: 'The layers (classes) of the given elements, or the classes given, hidden in a view (its Graphic Settings bring them back).',
  input: { type: 'object', additionalProperties: false, required: ['view'], properties: { view: { type: 'string' }, ids: IDS, cats: IDS } },
  example: (ctx) => ({ view: firstPlan(ctx)?.id || '', cats: [] }),
  run: ({ view, ids = [], cats = [] }, { doc }) => {
    const v = viewOf(doc, view);
    const all = new Set([...cats, ...ids.flatMap((id) => { const e = doc.el(id); return e ? [catOf(e)] : []; })]);
    if (!all.size) return { cats: [] };
    const vg = structuredClone(v.vg || {});
    for (const c of all) vg[c] = { ...(vg[c] || {}), visible: false };
    doc.run('Hide Layer', () => { return doc.patch('views', v.id, { vg }); });
    return { cats: [...all] };
  },
};

export const UNHIDE                                                 = {
  title: 'Show Hidden Elements',
  description: 'The elements hidden in a view shown again. The result: how many were hidden.',
  input: { type: 'object', additionalProperties: false, required: ['view'], properties: { view: { type: 'string' } } },
  example: (ctx) => ({ view: firstPlan(ctx)?.id || '' }),
  run: ({ view }, { doc }) => {
    const v = viewOf(doc, view);
    const n = (v.hidden || []).length;
    if (n) doc.run('Show Hidden Elements', () => doc.patch('views', v.id, { hidden: [] }));
    return { shown: n };
  },
};

export const KERNEL_ACTIONS                            = {
  'model.delete': DELETE, 'model.copyToStoreys': COPY_TO_STOREYS, 'model.setPinned': SET_PINNED, 'model.rename': RENAME,
  'model.flip': FLIP, 'model.removeUnused': REMOVE_UNUSED, 'model.addStorey': ADD_STOREY,
  'views.newPlan': NEW_PLAN, 'views.duplicate': DUPLICATE_VIEW, 'views.hide': HIDE, 'views.hideLayers': HIDE_LAYERS, 'views.unhide': UNHIDE,
};
