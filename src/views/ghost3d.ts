// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Shaded previews of elements that don't exist yet, for drawing in 3D. A throwaway Regen runs
// over the model plus the ghosts, so a ghost wall joins the walls it starts on, a beam trims to
// its columns, duct segments get their elbows and a door cuts its host wall, as the real
// elements will. The result is cached on the ghosts' signature.
import { Regen } from '../geometry/regen.js';
import { partsFor } from '../geometry/solids.js';
import type { Doc, ElementRec } from '../model/doc.js';
import type { Detail } from '../geometry/solids.js';
import type { Geo } from '../geometry/regen.js';
import type { Part3D } from './scene3d.js';

/** An element a tool would make (its ghosts()): a record without its id yet, or with an id starting "__" that other ghosts refer to; `replaces` names a real element it stands in for. */
export interface GhostDraft { id?: string; cat: string; hostId?: string; replaces?: string; [field: string]: unknown }

/** The preview of the ghosts (ghostParts): its key, its parts (`host`: a real element the ghosts change), and the real elements it stands in for. */
export interface GhostParts { key: string; parts: Part3D[]; hide: Set<string> }

let last: GhostParts | null = null;

// The model with `ghosts` added (and nothing else changed), as a read-only Doc.
export function withGhosts(doc: Doc, ghosts: ElementRec[]): Doc {
  const map = new Map(ghosts.map((e): [string, ElementRec] => [e.id, e]));
  const d = Object.create(doc);
  d.el = (id: string) => map.get(id) || doc.el(id);
  d.elements = function* elements() { yield* doc.elements(); yield* map.values(); };
  d.byCat = (cat: string) => [...doc.byCat(cat), ...ghosts.filter((e) => e.cat === cat)];
  return d;
}

// Triangle parts for the ghosts, plus the hosts they change (a wall with a ghost door, flagged
// `host`) so the view shows those instead of the real ones. A ghost with `replaces: id` stands in
// for that element. Ghosts that refer to each other (one ending on another that is new) use ids
// starting "__". The ground comes from `base` (the model's Regen) since ghosts don't regrade it.
// Returns { key, parts, hide }: hide holds the real elements the preview stands in for.
export function ghostParts(doc: Doc, els: GhostDraft[] | null | undefined, detail: Detail = 'medium', base: Regen | null = null): GhostParts | null {
  if (!els?.length) return null;
  const ghosts = els.map((e, i) => { const own = String(e.id || ''); return { ...e, id: own.startsWith('__') ? own : `__ghost${i}` }; });
  const key = `${doc.epoch}|${detail}|${JSON.stringify(ghosts)}`;
  if (last?.key === key) return last;
  const regen = new Regen(withGhosts(doc, ghosts));
  if (base) { regen.groundZ = (x, y) => base.groundZ(x, y); regen.existingZ = (x, y) => base.existingZ(x, y); }
  const parts: Part3D[] = [];
  const hide = new Set<string>();
  const add = (el: ElementRec, host: boolean) => {
    let g: Geo | null = null;
    try { g = regen.get(el.id); } catch { g = null; }
    if (!g) return;
    try { for (const p of partsFor(el, g, detail) ?? []) if (p.pos?.length) parts.push({ mat: p.mat, pos: p.pos, host }); } catch { /* a half-made shape */ }
  };
  for (const el of ghosts) {
    add(el, false);
    if (el.replaces) hide.add(el.replaces);
    const host = el.hostId ? doc.el(el.hostId) : undefined;
    if (host && !hide.has(host.id)) { hide.add(host.id); add(host, true); }
  }
  last = { key, parts, hide };
  return last;
}
