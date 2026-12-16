// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Annotation as actions (src/kernel/actions.js): leaders, riser numbers, new 2D views and legends,
// the Keynote List. The commands and dialogs run them.
import { uniqueName } from '../../src/plugin/model.js';
import { draftingView, legendView } from './views.js';
import { legendKinds } from './legend.js';
import { setKeynoteList, renameKeynoteRefs } from './keynotes.js';
import { ACROSS, ALONG } from './riserNumbers.js';
import type { ActionDef, Doc, ElementRecord, JsonSchema, ViewRecord } from '../../src/plugin-api/declared.js';

const IDS: JsonSchema = { type: 'array', items: { type: 'string' } };
const LEADER_CATS = new Set(['tag', 'text', 'keynote']);
const notesOf = (doc: Doc, ids: readonly string[], cats = LEADER_CATS) => ids.map((id) => doc.el(id)).filter((e) => e && cats.has(e.cat)) as ElementRecord[];
const ONE = (key: string): JsonSchema => ({ type: 'object', additionalProperties: false, required: [key], properties: { [key]: IDS } });

export const ADD_TAG_LEADERS: ActionDef<{ tags: string[] }, { tags: number }> = {
  title: 'Add Tag Leaders',
  description: 'The given tags that have no leader get theirs back (with an arrow). Other elements are left as they are.',
  input: ONE('tags'), example: () => ({ tags: [] }),
  run: ({ tags }, { doc }) => {
    const list = notesOf(doc, tags, new Set(['tag'])).filter((t) => !t.leader);
    if (list.length) doc.run('Add Leader', () => { for (const t of list) doc.setEl(t.id, { leader: true, arrow: t.arrow || 'arrow' }); });
    return { tags: list.length };
  },
};

export const REMOVE_LEADERS: ActionDef<{ notes: string[] }, { notes: number }> = {
  title: 'Remove Leaders',
  description: 'The leaders of the given tags, text notes and keynotes taken off.',
  input: ONE('notes'), example: () => ({ notes: [] }),
  run: ({ notes }, { doc }) => {
    const list = notesOf(doc, notes);
    doc.run('Remove Leaders', () => { for (const e of list) doc.setEl(e.id, e.cat === 'tag' ? { leader: false, freeEnd: undefined, end: undefined, elbow: undefined } : { leaders: undefined }); });
    return { notes: list.length };
  },
};

export const STRAIGHTEN_LEADERS: ActionDef<{ notes: string[] }, { notes: number }> = {
  title: 'Straighten Leaders',
  description: 'The leaders of the given tags, text notes and keynotes made straight (their elbows taken out).',
  input: ONE('notes'), example: () => ({ notes: [] }),
  run: ({ notes }, { doc }) => {
    const list = notesOf(doc, notes);
    doc.run('Straighten Leader', () => { for (const e of list) doc.setEl(e.id, e.cat === 'tag' ? { elbow: undefined } : { leaders: e.leaders?.map((l: { end?: number[] }) => ({ end: l.end })) }); });
    return { notes: list.length };
  },
};

export const REATTACH_ARROWS: ActionDef<{ tags: string[] }, { tags: number }> = {
  title: 'Re-attach Arrows',
  description: 'The given tags whose arrow was dragged off their element point at it again. The result: how many.',
  input: ONE('tags'), example: () => ({ tags: [] }),
  run: ({ tags }, { doc }) => {
    const list = notesOf(doc, tags, new Set(['tag'])).filter((t) => t.freeEnd);
    if (list.length) doc.run('Re-attach Arrow', () => { for (const t of list) doc.setEl(t.id, { freeEnd: undefined, end: undefined }); });
    return { tags: list.length };
  },
};

export const RISER_NUMBERS: ActionDef<{ view: string; stairs: string[]; start?: number; reverse?: boolean; size?: number; across?: string; along?: string }, { ids: string[]; existing: string[] }> = {
  title: 'Riser Numbers',
  description: 'Riser numbers on the given stairs in a plan or section view: the first number (start), counting down (reverse), text size (paper mm), across and along the run. A stair numbered in the view already keeps its numbers (existing). The result: the numbers made and those there already.',
  input: {
    type: 'object', additionalProperties: false, required: ['view', 'stairs'],
    properties: { view: { type: 'string' }, stairs: IDS, start: { type: 'number' }, reverse: { type: 'boolean' }, size: { type: 'number', minimum: 0 }, across: { enum: ACROSS.map((a) => { return a[0] ?? a; }) }, along: { enum: ALONG.map((a) => a[0] ?? a) } },
  },
  example: ({ doc }) => ({ view: [...doc.c.views.values()].find((v) => v.kind === 'plan')?.id || '', stairs: doc.byCat('stair').slice(0, 1).map((s) => s.id) }),
  run: ({ view, stairs, start, reverse, size, across, along }, { doc }) => {
    const v = doc.view(view);
    if (!['plan', 'section'].includes(v?.kind as string)) throw new Error(`There is no plan or section view '${view}'.`);
    const ids: string[] = [], existing: string[] = [];
    const todo = stairs.filter((id) => doc.el(id)?.cat === 'stair');
    for (const s of todo) { const have = doc.byCat('riserNum').find((e) => e.viewId === view && e.hostId === s); if (have) existing.push(have.id); }
    const fresh = todo.filter((s) => !doc.byCat('riserNum').some((e) => e.viewId === view && e.hostId === s));
    if (fresh.length) doc.run('Riser Numbers', () => { for (const s of fresh) ids.push(doc.addEl({ cat: 'riserNum', viewId: view, hostId: s, start: start ?? 1, reverse: reverse || undefined, size: size || 2, across: across || 'center', along: along || 'middle' }).id); });
    return { ids, existing };
  },
};

export const NEW_DRAFTING_VIEW: ActionDef<{ name?: string; scale?: number }, { viewId: string }> = {
  title: 'New 2D View',
  description: 'A blank view for standard details and diagrams drawn in 2D (lines, hatch areas, text, dimensions, revision clouds), with its name (else 2D Detail, numbered) and scale (1 : scale, else 1 : 10). The result: its view\'s id.',
  input: { type: 'object', additionalProperties: false, properties: { name: { type: 'string' }, scale: { type: 'number', minimum: 1 } } },
  example: () => ({ name: 'Eaves detail', scale: 5 }),
  run: ({ name, scale = 10 }, { doc }) => {
    const nm = String(name || '').trim() || uniqueName('2D Detail 1', new Set([...doc.c.views.values()].map((x) => x.name)));
    const v: ViewRecord = doc.run('New 2D View', () => doc.add('views', draftingView(doc, nm, scale)));
    return { viewId: v.id };
  },
};

export const NEW_LEGEND: ActionDef<{ content: string; name?: string }, { viewId: string }> = {
  title: 'New Legend',
  description: 'A legend drawn from the project, which stays up to date: its content (one of the kinds legends are made of, such as symbols or keynotes), and its name (else the content\'s, numbered). The result: its view\'s id.',
  input: { type: 'object', additionalProperties: false, required: ['content'], properties: { content: { type: 'string' }, name: { type: 'string' } } },
  example: () => ({ content: legendKinds()[0]?.[0] || 'symbols' }),
  run: ({ content, name }, { doc }) => {
    const kind = legendKinds().find(([k]) => k === content);
    if (!kind) throw new Error(`There is no legend of '${content}'. There are: ${legendKinds().map(([k]) => k).join(', ')}.`);
    const nm = String(name || '').trim() || uniqueName(kind[1] || 'Legend', new Set([...doc.c.views.values()].map((x) => x.name)));
    const v: ViewRecord = doc.run('New Legend', () => doc.add('views', legendView(doc, nm, content)));
    return { viewId: v.id };
  },
};

export const SET_KEYNOTES: ActionDef<{ keys: { key: string; text?: string; parent?: string }[]; renames?: { [old: string]: string } }, { keys: number; renamed: number }> = {
  title: 'Keynote List',
  description: 'The project\'s keynotes: each key (used once), its text and the key it sits under (parent); renames: { old key: new key }, so elements, types and materials that use a key renamed follow it.',
  input: {
    type: 'object', additionalProperties: false, required: ['keys'],
    properties: { keys: { type: 'array', items: { type: 'object', required: ['key'], properties: { key: { type: 'string' }, text: { type: 'string' }, parent: { type: 'string' } } } }, renames: { type: 'object' } },
  },
  example: () => ({ keys: [{ key: '09 21', text: 'Plasterboard' }] }),
  run: ({ keys, renames = {} }, { doc }) => {
    const ks = keys.map((r) => r.key.trim());
    if (ks.some((k) => !k)) throw new Error('Every keynote needs a key.');
    const dup = ks.filter((k, i) => ks.indexOf(k) !== i);
    if (dup.length) throw new Error(`Each key can be used once: ${[...new Set(dup)].join(', ')}`);
    let renamed = 0;
    doc.run('Keynote List', () => {
      setKeynoteList(doc, keys.map((r) => ({ key: r.key, text: r.text || '', parent: r.parent || '' })));
      renamed = renameKeynoteRefs(doc, renames);
    });
    return { keys: keys.length, renamed };
  },
};
