// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Properties: the selection's identity card (its class and type, a click away from changing the
// type), its key sizes as figures, then its properties as a property sheet (src/ui/propsheet.js:
// a card per group, a find box and chips to jump between groups); or the active tool's type, or
// the active view's properties when nothing is selected.
import { app, shell } from '../ctx.js';
import { keyTip } from './controls.js';
import { viewing } from './device.js';
import { fieldReason } from '../kernel/permissions.js';
import { propertySections, nested, categories, selectedKind, objectRuntime, viewKinds } from '../kernel/api.js';
import { propSheet, catIcon, idCard } from './propsheet.js';
import * as G from '../core/geom.js';
import { INSTANCE, viewParams } from '../model/params.js';
import { catLabel, TYPE_CATS } from '../model/categories.js';
import { paramInput } from './dialogs.js';
import { icon } from './icons.js';
import { viewTitle, viewIcon } from './shell.js';
import { esc } from './widgets.js';
import { wallOffsets } from '../geometry/regen.js';
import { fmtLen, fmtArea, fmtVolume } from '../core/units.js';
import { parseSubRef } from '../model/nested.js';
import { topUnits, lockedMembers, unitOf, setInstanceType } from '../model/groups.js';
import { viewLinkParams } from '../model/viewLinks.js'; // View Standard, Clip Zone, part, Temporary Settings rows
import { isForeign, requiresLabel, plainValues } from '../model/foreign.js';
import type { Param, ParamCtx } from '../model/params.js';
import type { Rec, ViewRec } from '../model/doc.js';
import type { ElementRecord, NestedDef } from '../plugin-api/declared.js';
import type { SheetRow } from './propsheet.js';
import type { WallLocation } from '../geometry/regen.js';
import { hasEnds } from '../model/fields.js';

/**
 * A row of Properties (Param, src/model/params.js) with what Properties reads besides: read-only for
 * some of the elements (readonlyIf), and relocate, a wall's Location Line, which keeps the wall where it is.
 */
type PropParam<R extends Rec = ElementRecord> = Param<R> & { readonlyIf?(x: R): boolean; relocate?: boolean };
/** An element inside another, picked with Tab: its holder and which of its elements (parseSubRef). */
type SubRef = NonNullable<ReturnType<typeof parseSubRef>>;
/** An element inside another as its class describes it (nested.register, inner): its label, type, name, materials, other rows and mark. */
interface NestedInner { label: string; type?: string; name?: string; materials?: string[]; rows?: [string, string][]; mark?: string }

export class Props {
  declare closed: Set<string>;
  declare el: HTMLElement;
  declare filterCat: string | null;
  declare findFor: string;
  declare findQ: string;
  declare frame: number;
  declare lockAll: boolean;
  constructor(el: HTMLElement) {
    this.el = el;
    this.closed = new Set<string>(app.prefs?.closedGroups || []);
    this.filterCat = null;
    this.frame = 0;
    this.findQ = ''; // what the find box holds, kept while the same things are shown
    this.findFor = '';
  }

  refresh() {
    if (this.frame || viewing()) return; // (the viewer on phones and tablets has no Properties: src/ui/mobile/details.js)
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.render(); });
  }

  ctx(): ParamCtx { return { doc: app.doc, regen: app.regen, defaultSectionBox: () => defaultSectionBox() }; }

  render() {
    const el = this.el;
    if (!app.doc) return;
    const keepScroll = el.querySelector('.dock-body')?.scrollTop || 0;
    // the find box empties when something else is shown
    const showing = `${[...app.selection].join()}|${app.tool?.name || ''}|${app.selection.size ? '' : app.ui?.activeView?.id || ''}`;
    if (showing !== this.findFor) { this.findFor = showing; this.findQ = ''; }
    const refocus = el.querySelector('.ps-find') === document.activeElement;
    el.innerHTML = '';
    el.append(head('Properties'));
    const body = document.createElement('div');
    body.className = 'dock-body';
    this.lockAll = false;
    const sel: ElementRecord[] = topUnits([...app.selection]).map((id) => app.doc.el(id)).filter(Boolean) as ElementRecord[]; // a model group shows as itself
    const tool = app.tool;
    const typeCat = tool?.typeCat;
    if (!sel.length && typeCat) {
      body.append(this.typeSelector(typeCat, shell().toolType(typeCat), (id) => shell().setToolType(typeCat, id)));
      body.append(note(`New ${catLabel(typeCat, false)} will use this type.`));
      const tId = shell().toolType(typeCat);
      if (tId) body.append(this.editTypeRow(tId));
    } else if (!sel.length && tool?.propsPanel) {
      // the running tool's own properties (Custom Object: the selected form, or the object)
      tool.propsPanel(body, this);
    } else if (sel.length) {
      this.renderSelection(body, sel);
    } else if ([...app.selection].some((id) => selectedKind(id)?.properties)) {
      // something selected that is neither an element nor a view (selection.register in src/kernel/api.js)
      const id = [...app.selection].find((x) => selectedKind(x)?.properties);
      if (id) selectedKind(id)?.properties?.(id, body, this);
    } else if ([...app.selection].some((id) => parseSubRef(id, app.doc))) {
      this.renderNested(body, [...app.selection].map((id) => parseSubRef(id, app.doc)).filter(Boolean) as SubRef[]);
    } else {
      const viewSel = [...app.selection].map((id) => app.doc.view(id)).filter(Boolean);
      const v = viewSel[0] || shell().activeView?.view;
      if (v) this.renderView(body, v);
      else body.append(note('Nothing selected.'));
    }
    compactHead(body);
    el.append(body);
    body.scrollTop = keepScroll;
    if (refocus) { const f = body.querySelector<HTMLInputElement>('.ps-find'); f?.focus(); f?.setSelectionRange?.(f.value.length, f.value.length); }
  }

  // ---------------------------------------------------------------- selection
  renderSelection(body: HTMLElement, sel: ElementRecord[]) {
    // elements of a plugin that is not loaded: their own values, plain and read-only
    if (sel.every(isForeign)) { this.renderForeign(body, sel); return; }
    const cats = [...new Set(sel.map((e) => e.cat))];
    if (this.filterCat && !cats.includes(this.filterCat)) this.filterCat = null;
    const cat = cats.length === 1 ? cats[0] : this.filterCat;
    const els = cat ? sel.filter((e) => e.cat === cat) : sel;
    // members of a model group picked on their own (Tab) are shown read-only
    this.lockAll = lockedMembers(els.map((e) => e.id)).length > 0;
    const typed = !this.lockAll && cat && TYPE_CATS.includes(cat) && els.every((e) => e.typeId);
    if (cat === 'group') {
      const tids = [...new Set(els.map((e) => e.typeId))];
      body.append(this.typeSelector('group', tids.length === 1 ? tids[0] : null, (id) => {
        app.doc.run('Change Group Type', () => { for (const e of els) setInstanceType(e.id, id); });
      }, els));
    } else if (cat === 'inplace') {
      // Custom Object: the class it was made in, and its object (one type, no type picker)
      const cs = [...new Set(els.map((e) => e.category))];
      const t = els.length === 1 ? app.doc.type(els[0].typeId) : null;
      body.append(idCard('inplace', cs.length === 1 && cs[0] ? `${catLabel(cs[0], false)} · Custom` : 'Custom Objects', t ? t.family || '' : `${els.length} elements`, els.length));
    } else if (typed) {
      const tids = [...new Set(els.map((e) => e.typeId))];
      body.append(this.typeSelector(cat, tids.length === 1 ? tids[0] : null, (id) => {
        app.doc.run('Change Type', () => { for (const e of els) app.doc.setEl(e.id, { typeId: id }); });
      }, els));
    } else {
      body.append(idCard(cat, cat ? catLabel(cat, false) : 'Several layers', cat ? (els.length === 1 ? (els[0].name || catLabel(cat, false)) : catLabel(cat)) : `${sel.length} elements`, cat ? els.length : sel.length));
    }
    // filter row
    const fr = document.createElement('div');
    fr.className = 'props-filter';
    const s = document.createElement('select');
    s.setAttribute('aria-label', 'Show the properties of');
    if (cats.length > 1) {
      const o = document.createElement('option'); o.value = ''; o.textContent = `Common (${sel.length})`; s.append(o);
    }
    for (const c of cats) {
      const o = document.createElement('option'); o.value = c; o.textContent = `${catLabel(c, sel.filter((e) => e.cat === c).length !== 1)} (${sel.filter((e) => e.cat === c).length})`; s.append(o);
    }
    s.value = cat || '';
    s.onchange = () => { this.filterCat = s.value || null; this.render(); };
    fr.append(s);
    if (cats.length > 1) {
      // keep only some of the layers in the selection (Filter Selection, SF)
      const f = document.createElement('button');
      f.textContent = 'Filter';
      f.dataset.icon = 'filter';
      f.onclick = () => app.commands.run('filterSelection');
      fr.append(f);
    }
    if (typed) {
      const b = document.createElement('button');
      b.textContent = 'Type Settings';
      const typeId = els[0].typeId;
      b.onclick = () => { if (typeId) app.dialogs.typeProperties(typeId, { assignTo: els.map((e) => e.id) }); };
      fr.append(b);
    }
    if (cat === 'inplace' && els.length === 1 && !this.lockAll) {
      const t = document.createElement('button');
      t.textContent = 'Type Settings';
      const typeId = els[0].typeId;
      t.onclick = () => { if (typeId) app.dialogs.typeProperties(typeId); };
      const b = document.createElement('button');
      b.dataset.icon = 'editinplace';
      b.textContent = 'Edit Custom Object';
      b.onclick = () => app.commands.run('editInPlace');
      fr.append(t, b);
    }
    body.append(fr);
    let params: PropParam[];
    if (cat) {
      params = INSTANCE[cat] || [];
      // library objects add their occurrence properties
      const fams = new Set(els.map((e) => app.doc.type(e.typeId)?.familyId));
      if (fams.size === 1 && [...fams][0]) params = [...params, ...(objectRuntime()?.instanceParams?.(els[0], app.doc) || []) as PropParam[]];
    }
    else {
      // common parameters: present in every selected category
      const lists = cats.map((c) => INSTANCE[c] || []);
      params = (lists[0] || []).filter((p) => lists.every((l) => l.some((q) => q.key === p.key && q.label === p.label)));
    }
    // some parameters only apply to some elements of a category (e.g. a round duct's diameter)
    params = params.filter((p) => !p.when || els.every((e) => p.when?.(e, this.ctx())));
    if (els.length === 1) { const m = this.metrics(els[0]); if (m) body.append(m); }
    body.append(this.grid(params, els, (p, v) => {
      app.doc.run('Change Property', () => {
        for (const e of els) {
          const cur = app.doc.el(e.id);
          if (!cur) continue;
          if (p.readonlyIf?.(cur)) continue;
          if (p.relocate) { relocateWall(cur, v as WallLocation); continue; }
          if (p.apply) { p.apply(v, cur, this.ctx()); continue; }
          const patch = p.set?.(v, cur, this.ctx());
          if (patch) app.doc.setEl(e.id, patch);
        }
      });
    }));
    // what plugins add under a class's properties: properties.addSection(cat, { id, render(els, ctx) })
    for (const c of new Set(els.map((e) => e.cat))) for (const sec of propertySections.of(c)) { const node = sec.render(els.filter((e) => e.cat === c), this.ctx()); if (node) body.append(node); }
    if (els.some((e) => e.pinned)) body.append(note(`Pinned elements cannot be moved. Unpin${keyTip('UP')} to edit their position.`));
    if (this.lockAll) body.append(note(`Part of the group "${app.doc.type(app.doc.el(unitOf(els[0].id))?.typeId)?.name || ''}", so read-only here: Edit Group${keyTip('EG')} changes it in every copy.`));
    if (els.length === 1 && els[0].id) body.append(this.foot(els[0]));
  }

  // Elements of a plugin that is not loaded (src/model/foreign.js): what they need, and for one of
  // them the values of its record as they are. Nothing here can be changed.
  renderForeign(body: HTMLElement, els: ElementRecord[]) {
    const el = els[0];
    const needs = [...new Set(els.map((e) => requiresLabel(app.doc, e)))];
    body.append(idCard(el.cat, needs.length === 1 ? needs[0] : 'Require plugins that are not loaded', els.length === 1 ? (el.name || el.mark || el.cat) : `${els.length} elements`, els.length));
    if (els.length !== 1) return;
    const table = document.createElement('table');
    table.className = 'pgrid';
    for (const [k, v] of plainValues(app.doc, el)) { const tr = table.insertRow(); tr.insertCell().textContent = k; const td = tr.insertCell(); td.textContent = v; td.title = v; }
    body.append(table);
  }

  // Elements inside other elements (a linked model's), selected with Tab: read-only. The class that
  // holds them says what they are (nested.register in src/kernel/api.js).
  renderNested(body: HTMLElement, refs: SubRef[]) {
    const r = refs[0];
    const host = app.doc.el(r.id);
    const kind = host && nested.get(host.cat);
    if (!host || !kind) return;
    const e: NestedInner | null = kind.inner(host, r.sub);
    body.append(idCard(host.cat, `${kind.prefix ?? kind.noun} ${e?.label || 'element'}`, kind.source(host), refs.length, kind.icon));
    if (e) body.append(this.nestedTable(e, kind));
    const why = kind.readOnly(host); // why it cannot be changed, or true
    if (why) body.append(note(typeof why === 'string' ? why : 'Read-only: it cannot be changed.'));
  }

  nestedTable(e: NestedInner, kind: NestedDef) {
    const box = document.createElement('div');
    const table = document.createElement('table');
    table.className = 'pgrid';
    const row = (k: string, v: string) => { const tr = table.insertRow(); tr.insertCell().textContent = k; const td = tr.insertCell(); td.textContent = v; td.title = v; };
    const head = table.insertRow();
    head.className = 'pgroup';
    const th = head.insertCell();
    th.colSpan = 2;
    th.textContent = `${kind.prefix ?? kind.noun} element: ${e.label}`;
    if (e.type) row('Type', e.type);
    if (e.name && e.name !== e.type) row('Name', e.name);
    if (e.materials?.length) row('Material', e.materials.join(', '));
    for (const [k, v] of e.rows || []) row(k, v);
    if (e.mark) row('Mark', e.mark);
    box.append(table);
    return box;
  }

  // A single element's key sizes as figures over its properties: a wall's length, thickness and
  // openings, what its class says (a room's area and volume, a stair's risers, a ramp's rise and slope:
  // metrics in categories.register, src/kernel/api.js), else its area.
  metrics(el: ElementRecord): HTMLDivElement | null {
    const g = app.regen.get(el.id);
    if (!g) return null;
    const tiles: [label: string, value: string][] = [];
    let warn = '', warnOn = '';
    const own = categories.get(el.cat)?.metrics;
    if (el.cat === 'wall') tiles.push(['Length', fmtLen(g.L)], ['Thickness', fmtLen(g.T)], ['Openings', String(g.openings?.length || 0)]);
    else if (own) { const m = own(el, g); if (m?.note) return note(m.note); tiles.push(...(Array.isArray(m) ? m : m?.tiles || [])); warn = m?.warn || ''; warnOn = m?.warnOn || ''; }
    else if (g.area) tiles.push(['Area', fmtArea(g.area)]);
    if (!tiles.length) return null;
    const d = document.createElement('div');
    d.className = 'pp-metrics';
    for (const [k, v] of tiles) {
      const t = document.createElement('div');
      t.className = `pp-metric${warn && k === warnOn ? ' warn' : ''}`;
      t.title = warn && k === warnOn ? warn : `${k}: ${v}`;
      t.innerHTML = `<span class="pp-mv">${esc(v)}</span><span class="pp-ml">${esc(k)}</span>`;
      d.append(t);
    }
    return d;
  }

  // under the properties: the element's ID, copied with a click
  foot(el: ElementRecord) {
    const d = document.createElement('div');
    d.className = 'pp-foot';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pp-id';
    b.title = 'Copy the element ID';
    b.innerHTML = `<span>Element ID</span><code>${esc(el.id)}</code>`;
    b.onclick = () => { navigator.clipboard?.writeText(el.id).then(() => shell().toast('Element ID copied.'), () => {}); };
    d.append(b);
    return d;
  }

  // The properties as a property sheet (src/ui/propsheet.js): a card per group, a find box, chips.
  grid<R extends Rec>(params: PropParam<R>[], els: R[], onChange: (p: PropParam<R>, v: unknown) => void) {
    const rows: SheetRow[] = [];
    const ctx = this.ctx();
    for (const p of params) {
      const vals = els.map((e) => { try { return p.get?.(e, ctx); } catch { return undefined; } });
      const same = vals.every((x) => JSON.stringify(x) === JSON.stringify(vals[0]));
      const ro = p.readonly || this.lockAll || els.some((e) => p.readonlyIf?.(e)) || !!fieldReason(app.doc, els, p.key);
      const isLenLike = p.kind === 'len' || (p.kind === 'ro' && false);
      const pp = ro ? { ...p, readonly: true } : p;
      let input: HTMLElement;
      if (p.kind === 'area') input = span(same && vals[0] != null ? fmtArea(vals[0] as number) : '');
      else if (p.kind === 'vol') input = span(same && vals[0] != null ? fmtVolume(vals[0] as number) : '');
      else if (p.kind === 'len' && ro) input = span(same && vals[0] != null ? fmtLen(vals[0] as number) : '');
      else if (p.kind === 'ro') input = span(same ? fmt(vals[0]) : '');
      else input = paramInput(pp, vals[0], (v) => onChange(p, v), { mixed: !same, ctx, lenLike: isLenLike, onAction: (a) => { if (a) this.action(a); } });
      rows.push({ group: p.group, label: p.label, input, ro: ro || ['area', 'vol', 'ro'].includes(p.kind) });
    }
    return propSheet(rows, {
      closed: this.closed,
      onToggle: () => { if (app.prefs) app.prefs.closedGroups = [...this.closed]; },
      find: this.findQ,
      onFind: (q) => { this.findQ = q; },
    });
  }

  action(a: string) {
    const v = shell().activeView?.view;
    const viewSel = [...app.selection].map((id) => app.doc.view(id)).filter(Boolean)[0];
    const target = viewSel || v;
    // the commands of a sheet's Properties act on the sheet shown (a view that views are placed on)
    if (a.startsWith('cmd:')) { app.commands.run(a.slice(4), target && viewKinds.get(target.kind)?.holds ? target.id : undefined); return; }
    if (!target) return;
    if (a === 'vg') app.dialogs.visibilityGraphics(target.id);
    else if (a === 'viewRange') app.dialogs.viewRange(target.id);
  }

  // ---------------------------------------------------------------- view
  renderView(body: HTMLElement, v: ViewRec) {
    body.append(idCard(null, viewKindLabel(v), v.name, 1, viewIcon(v)));
    const fr = document.createElement('div');
    fr.className = 'props-filter';
    fr.innerHTML = `<span style="flex:1;color:var(--muted)">${esc(viewTitle(v))}</span>`;
    body.append(fr);
    body.append(this.grid(viewLinkParams(v, viewParams(v), this.ctx()), [v], (p, val) => this.setViewParam(p, val, v)));
  }

  // A view property: most patch the view; the Opening View applies itself to the project's settings.
  setViewParam(p: PropParam<ViewRec>, val: unknown, v: ViewRec) {
    if (p.apply) { app.doc.run(p.label, () => p.apply?.(val, v, this.ctx())); return; }
    const patch = p.set?.(val, v, this.ctx());
    if (patch) app.doc.run('View Properties', () => app.doc.patch('views', v.id, patch));
  }

  // ---------------------------------------------------------------- type selector
  typeSelector(cat: string, typeId: string | null | undefined, onPick: (id: string) => void, els: ElementRecord[] = []): HTMLDivElement {
    const t = typeId ? app.doc.type(typeId) : null;
    const wrap = document.createElement('div');
    wrap.className = 'type-selector picker';
    wrap.title = 'Click to change the type';
    const n = els.length;
    const cl = catLabel(cat, false);
    wrap.innerHTML = `<div class="type-thumb">${icon(catIcon(cat), 36)}</div><div class="type-names"><div class="type-fam">${esc(cl)}${t && t.family !== cl ? ` · ${esc(t.family)}` : ''}</div><div class="type-name">${esc(t ? t.name : 'Mixed types')}</div></div>${n > 1 ? `<span class="pp-count" title="${n} selected">${n}</span>` : ''}<span class="type-caret"></span>`;
    wrap.onclick = (e) => {
      if ((e.target as HTMLElement).closest('.type-list')) return;
      const open = wrap.querySelector('.type-list');
      if (open) { open.remove(); return; }
      const list = document.createElement('div');
      list.className = 'type-list';
      const search = document.createElement('input');
      search.className = 'tl-search';
      search.placeholder = 'Find a type';
      list.append(search);
      const items = document.createElement('div');
      list.append(items);
      // how many elements use each type, shown beside it
      const uses = new Map<string, number>();
      for (const x of app.doc.elements()) if (x.typeId) uses.set(x.typeId, (uses.get(x.typeId) || 0) + 1);
      const draw = () => {
        items.innerHTML = '';
        const q = search.value.toLowerCase();
        let fam: string | null | undefined = null;
        for (const x of app.doc.typesOf(cat)) {
          if (q && !(`${x.family} ${x.name}`.toLowerCase().includes(q))) continue;
          if (x.family !== fam) { fam = x.family; const f = document.createElement('div'); f.className = 'tl-fam'; f.textContent = fam ?? ''; items.append(f); }
          const it = document.createElement('div');
          it.className = `tl-item${x.id === typeId ? ' cur' : ''}`;
          it.innerHTML = `<span class="tl-name">${esc(x.name)}</span><span class="tl-uses" title="Elements of this type">${uses.get(x.id) || 0}</span>`;
          it.onclick = (ev) => { ev.stopPropagation(); list.remove(); onPick(x.id); };
          items.append(it);
        }
      };
      search.oninput = draw;
      search.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Escape') list.remove(); };
      draw();
      wrap.append(list);
      search.focus();
      const off = (ev: PointerEvent) => { if (!wrap.contains(ev.target as Node)) { list.remove(); document.removeEventListener('pointerdown', off, true); } };
      document.addEventListener('pointerdown', off, true);
    };
    return wrap;
  }

  editTypeRow(typeId: string): HTMLDivElement {
    const fr = document.createElement('div');
    fr.className = 'props-filter';
    const b = document.createElement('button');
    b.textContent = 'Type Settings';
    b.onclick = () => app.dialogs.typeProperties(typeId);
    fr.append(document.createElement('span'), b);
    (fr.firstChild as HTMLElement).style.flex = '1';
    return fr;
  }
}

// Changing the wall axis keeps the wall where it is.
function relocateWall(w: ElementRecord, loc: WallLocation) {
  const t = app.doc.type(w.typeId);
  const o0 = wallOffsets(t, w.loc || 'center', w.flip), o1 = wallOffsets(t, loc, w.flip);
  const c0 = (o0.left + o0.right) / 2, c1 = (o1.left + o1.right) / 2;
  if (!hasEnds(w)) { app.doc.setEl(w.id, { loc }); return; }
  const n = G.perp(G.norm(G.sub(w.b, w.a)));
  const sh = G.mul(n, c0 - c1);
  app.doc.setEl(w.id, { loc, a: G.add(w.a, sh), b: G.add(w.b, sh) });
}

export function defaultSectionBox() {
  const bb = app.regen.modelBBox();
  const m = 500;
  return { min: [bb.minX - m, bb.minY - m, bb.minZ - m], max: [bb.maxX + m, bb.maxY + m, bb.maxZ + m] };
}

export function viewKindLabel(v: ViewRec): string {
  if (v.callout) return 'Detail View';
  if (v.kind === 'plan') return ({ structural: 'Structural Plan', ceiling: 'Ceiling Plan', mechanical: 'Mechanical Plan', plumbing: 'Plumbing Plan', electrical: 'Electrical Plan', site: 'Site Plan' } as Record<string, string>)[v.sub ?? ''] || 'Floor Plan';
  return ({ '3d': '3D View', section: v.elevation ? 'Elevation' : 'Section', sheet: 'Sheet', schedule: 'Schedule', drafting: '2D View', legend: 'Legend' } as Record<string, string>)[v.kind] || 'View';
}

function head(t: string) { const d = document.createElement('div'); d.className = 'dock-head'; d.textContent = t; return d; }
export function note(t: string) { const d = document.createElement('div'); d.className = 'props-empty'; d.textContent = t; return d; }
function span(t: string) { const s = document.createElement('span'); s.className = 'ro'; s.textContent = t; return s; }
function fmt(v: unknown): string { if (v == null) return ''; if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(2); if (typeof v === 'boolean') return v ? 'Yes' : 'No'; return String(v); }

// The header: the type picker (naming its class above the type), and under it the class filter
// beside the type buttons, each button with its icon (or the view's title), all in one compact block.
function compactHead(body: HTMLElement) {
  const pick = body.querySelector(':scope > .type-selector');
  if (!pick) return;
  const head = document.createElement('div');
  head.className = 'pp-head';
  pick.replaceWith(head);
  head.append(pick);
  const fr = body.querySelector(':scope > .props-filter');
  if (!fr) return;
  for (const b of fr.querySelectorAll<HTMLElement>(':scope > button')) {
    const label = b.textContent;
    b.className = 'pp-btn';
    b.title = label;
    b.innerHTML = `${icon(b.dataset.icon || 'typeprops', 16)}<span>${esc(label)}</span>`;
  }
  head.append(fr);
}
