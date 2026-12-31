// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Quick properties: resting the pointer on an element for a moment shows a small card beside it
// with its class, object and type, materials and a few key properties, without selecting it.
import { nested } from '../kernel/api.js';
import { isForeign, requiresLabel } from '../model/foreign.js';
import { app } from '../ctx.js';
import { INSTANCE } from '../model/params.js';
import { catLabel, CATS } from '../model/categories.js';
import { fmtLen, fmtArea, fmtVolume } from '../core/units.js';
import { esc } from './widgets.js';
import type { Doc, ElementRec, TypeRec } from '../model/doc.js';
import type { Param, ParamCtx } from '../model/params.js';
import type { Layer, Regen } from '../geometry/regen.js';

const DELAY = 600; // ms the pointer rests on an element before the card shows
const MAX_PARAMS = 5;

// The materials an element is made of: its own, then its type's (layers first, then any other
// material the type names: frame, glass, panels...), by name. (The viewer's details show them too: src/ui/mobile/facts.js.)
export function materialsOf(el: ElementRec, t: TypeRec | undefined, doc: Doc) {
  const named = (o: object | null | undefined) => Object.entries(o || {}).filter(([k, v]) => typeof v === 'string' && /(^m|M)at$/.test(k)).map(([, v]) => v);
  const ids = [el.mat, el.material, t?.mat, ...(t?.layers || []).filter((l: Layer) => l.fn !== 'membrane').map((l: Layer) => l.mat), ...named(t), ...named(t?.curtain)];
  const names: string[] = [];
  for (const id of ids) { const n = id && doc.mat(id)?.name; if (n && !names.includes(n)) names.push(n); }
  return names;
}

// A parameter's value as Properties would show it, or null when there is nothing worth showing.
function shown(p: Param, el: ElementRec, ctx: ParamCtx): string | null {
  let v: unknown;
  try { v = p.get?.(el, ctx); } catch { return null; }
  if (v == null || v === '' || p.kind === 'bool' || p.kind === 'button' || p.kind === 'text') return null;
  if (p.kind === 'len') return Number.isFinite(v) && v !== 0 ? fmtLen(v as number) : null;
  if (p.kind === 'area') return v ? fmtArea(v as number) : null;
  if (p.kind === 'vol') return v ? fmtVolume(v as number) : null;
  if (p.kind === 'level') return ctx.doc.level(v as string)?.name || null;
  if (p.kind === 'enum') { try { return p.options?.(ctx).find((o) => o[0] === v)?.[1] ?? String(v); } catch { return String(v); } }
  if (p.kind === 'num') return Number.isFinite(v) ? String(Math.round((v as number) * 100) / 100) : null;
  if (p.kind === 'ro') return typeof v === 'number' ? (Number.isFinite(v) && v ? fmtLen(v) : null) : typeof v === 'string' && v ? v : null;
  return null;
}

/** What the card shows of an element: its class, its object and type, its materials, and a few properties as [label, value]. */
export interface Card { category: string | undefined; type: string; materials: string[]; rows: [label: string, value: string][] }

/** The card's content for an element (or null when there is nothing to show); `sub` picks an
 *  element inside it (a linked model's). */
export function cardFor(id: string, sub: number | null = null): Card | null {
  const el = app.doc?.el(id);
  const kind = nested.get(el?.cat); // an element that holds others (a linked model) says what its card shows
  if (el && kind?.card) return kind.card(el, sub as number, MAX_PARAMS); // (sub null: the element itself, not one inside it)
  return describe(app.doc, app.regen, el);
}

/** What an element is, for the card: class, object and type, materials and a few properties.
 *  Model elements only: tags, dimensions and text say what they are on their face. */
export function describe(doc: Doc, regen: Regen, el: ElementRec | null | undefined): Card | null {
  // an element of a plugin that is not loaded: what it needs, and its mark
  if (el && isForeign(el) && !el.viewId) return { category: requiresLabel(doc, el), type: el.name || '', materials: [], rows: el.mark ? [['Mark', el.mark]] : [] };
  if (!el || (CATS[el.cat]?.group !== 'model' && el.cat !== 'inplace')) return null;
  const t = el.typeId && doc.type(el.typeId);
  const ctx: ParamCtx = { doc, regen };
  // the parameters that say most about it: its sizes, then its levels, then the rest (not identity data)
  const rank = (p: Param) => (p.group === 'Dimensions' ? 0 : p.kind === 'level' ? 1 : 2);
  const rows = (INSTANCE[el.cat] || [])
    .filter((p) => p.group !== 'Identification' && p.group !== 'Phasing' && (!p.when || p.when(el, ctx)))
    .map((p, i) => ({ p, i, v: shown(p, el, ctx) }))
    .filter((x): x is { p: Param; i: number; v: string } => !!x.v)
    .sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i)
    .slice(0, MAX_PARAMS)
    .map((x): [string, string] => [x.p.label, x.v]);
  if (el.cat === 'modeltext' && el.text) rows.unshift(['Text', el.text.replace(/\s+/g, ' ').slice(0, 60)]);
  if (el.mark) rows.push(['Mark', el.mark]);
  return {
    category: el.cat === 'inplace' ? `${catLabel(el.category ?? '', false)} (Custom)`.trim() : catLabel(el.cat, false),
    type: t ? `${t.family} : ${t.name}` : el.name || '',
    materials: materialsOf(el, t as TypeRec | undefined, doc), // (t is '' or undefined where there is no type)
    rows,
  };
}

export class HoverCard {
  declare el: HTMLDivElement | null;
  /** The element under the pointer, and the one inside it (a linked model's), or null. */
  declare id: string | null;
  declare sub: number | null | undefined;
  declare timer: number;
  /** Where the pointer is, in the page. */
  declare x: number;
  declare y: number;
  constructor() {
    this.el = null;
    this.id = null;
    this.timer = 0;
    this.x = 0; this.y = 0;
    document.addEventListener('pointermove', (e) => {
      this.x = e.clientX; this.y = e.clientY;
      if (!(e.target as Element).closest?.('.view-pane')) this.hover(null); // off the views
    }, true);
    // anything else the pointer or keyboard does puts the card away
    for (const ev of ['pointerdown', 'wheel', 'keydown']) document.addEventListener(ev, () => this.hide(), true);
  }

  /** The element under the pointer changed (null: none); `sub`: an element inside a linked model. */
  hover(id: string | null, sub: number | null = null) {
    if (id === this.id && sub === this.sub) return;
    this.id = id;
    this.sub = sub;
    this.hide();
    clearTimeout(this.timer);
    if (!id || !app.doc?.el(id)) return;
    this.timer = setTimeout(() => this.show(), DELAY);
  }

  show() {
    // not when turned off in Settings, while a tool other than Modify runs, a menu is open, or a dialog is up
    if (app.prefs?.hoverCard === false) return;
    if (app.ui?.activeView?.walk) return; // walking names what the cross is on in the status line instead
    const c = this.id && cardFor(this.id, this.sub);
    if (!c || (app.tool && app.tool.name !== 'select') || document.querySelector('#menus .menu, .modal-back')) return;
    if (!this.el) {
      this.el = document.createElement('div');
      this.el.className = 'hc';
      this.el.setAttribute('role', 'tooltip');
      document.body.append(this.el);
    }
    this.el.innerHTML = `<div class="hc-cat">${esc(c.category)}</div>${c.type ? `<div class="hc-type">${esc(c.type)}</div>` : ''}<table>${c.materials.length ? `<tr><td>Material</td><td>${esc(c.materials.slice(0, 3).join(', '))}${c.materials.length > 3 ? ` +${c.materials.length - 3}` : ''}</td></tr>` : ''}${c.rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>`;
    this.el.hidden = false;
    // beside the pointer, kept on screen
    const r = this.el.getBoundingClientRect();
    const x = this.x + 16 + r.width > innerWidth - 8 ? this.x - 16 - r.width : this.x + 16;
    const y = this.y + 20 + r.height > innerHeight - 8 ? this.y - 12 - r.height : this.y + 20;
    Object.assign(this.el.style, { left: `${Math.max(8, x)}px`, top: `${Math.max(8, y)}px` });
  }

  hide() {
    clearTimeout(this.timer);
    if (this.el) this.el.hidden = true;
  }
}
