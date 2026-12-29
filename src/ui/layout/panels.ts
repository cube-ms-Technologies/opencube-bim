// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The panels the window layout shows, with where each opens by default: Properties and the
// Project Explorer (built by props.js and browser.js), and the Model Tree, Classes, Types,
// Settings panels. (A plugin can bring a panel of its own beside the project window.)
import { settingsSections } from '../../kernel/api.js';
import { app, shell } from '../../ctx.js';
import { icon } from '../icons.js';
import { catLabel } from '../../model/categories.js';
import { isCatVisible } from '../../views/display.js';
import { PREFS_KEY, applyTheme } from '../theme.js';
import { keyTip } from '../controls.js';
import { SEL_TOGGLES, selOn, setSel } from '../selectable.js';
import { esc } from '../widgets.js';
import type { Doc, ElementRec } from '../../model/doc.js';
import type { SnapSettings } from '../../ctx.js';
import type { PanelDefinition } from '../../plugin-api/panels.js';
import { entryIn } from '../../core/lists.js';
import { part } from '../dom.js';
const div = (cls: string, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };

/** A panel that redraws on model, selection and view changes, only while it can be seen. */
abstract class LivePanel {
  /** Whether it has changed since it was last drawn. */
  declare dirty: boolean;
  declare el: HTMLDivElement;
  /** The frame it is drawn again in, or 0 when none is asked for. */
  declare frame: number;
  /** Draws the panel. */
  abstract render(): void;
  constructor(cls: string) {
    this.el = div(`dock-panel ${cls}`);
    this.dirty = true;
    const later = () => this.refresh();
    for (const ev of ['docattach', 'docchange', 'selection', 'viewactivate']) app.bus.on(ev, later);
  }
  refresh() {
    this.dirty = true;
    if (this.frame) return;
    const w = this.el.ownerDocument.defaultView || window;
    this.frame = w.requestAnimationFrame(() => { this.frame = 0; if (app.doc && this.el.isConnected && this.el.getClientRects().length) { this.dirty = false; this.render(); } });
  }
  shown() { if (this.dirty) this.refresh(); }
}

// ------------------------------------------------------------------ Model Tree
const elName = (el: ElementRec) => {
  const t = el.typeId ? app.doc.type(el.typeId) : null;
  return el.name || el.mark || (t ? `${t.family}: ${t.name}` : catLabel(el.cat, false));
};

class ModelTree extends LivePanel {
  /** How many elements of a class a storey lists. */
  declare limit: number;
  /** The nodes open (storeys: those closed, as 'c' and their key). */
  declare open: Set<string>;
  declare query: string;
  constructor() { super('lp-tree'); this.open = new Set(); this.query = ''; this.limit = 400; }
  render() {
    const doc: Doc = app.doc;
    const scroll = this.el.querySelector('.dock-body')?.scrollTop || 0;
    const levels = doc.levels();
    const groups = new Map<string, Map<string, ElementRec[]>>([...levels.map((l): [string, Map<string, ElementRec[]>] => [l.id, new Map()]), ['', new Map()]]);
    const q = this.query.toLowerCase();
    for (const el of doc.elements()) {
      if (el.cat === 'level' || (q && !`${elName(el)} ${catLabel(el.cat, false)}`.toLowerCase().includes(q))) continue;
      const g = (el.levelId && groups.get(el.levelId)) || groups.get('');
      if (!g) continue;
      entryIn(g, el.cat, () => []).push(el);
    }
    this.el.innerHTML = '<div class="dock-head">Model Tree</div>';
    const body = div('dock-body');
    const search = Object.assign(document.createElement('input'), { className: 'browser-search', placeholder: 'Search elements', value: this.query });
    search.setAttribute('aria-label', 'Search elements');
    search.oninput = () => { this.query = search.value; this.render(); this.el.querySelector<HTMLInputElement>('.browser-search')?.focus(); };
    search.onkeydown = (e) => e.stopPropagation();
    const tree = document.createElement('ul');
    tree.className = 'tree';
    for (const [lid, cats] of groups) {
      if (!cats.size && (lid === '' || q)) continue;
      const key = `l:${lid}`;
      const lv = doc.level(lid);
      const n = [...cats.values()].reduce((s, a) => s + a.length, 0);
      const li = this.node(key, lv ? lv.name : 'Not on a storey', 'levelplan', n, !this.open.has(`c${key}`), q);
      const ul = document.createElement('ul');
      for (const [cat, els] of [...cats].sort((a, b) => catLabel(a[0]).localeCompare(catLabel(b[0])))) {
        const ck = `${key}:${cat}`;
        const cli = this.node(ck, catLabel(cat), 'folder', els.length, this.open.has(ck) || !!q, q);
        if (this.open.has(ck) || q) {
          const cul = document.createElement('ul');
          for (const el of els.slice(0, this.limit)) {
            const e = document.createElement('li');
            e.innerHTML = `<div class="node${app.selection.has(el.id) ? ' active' : ''}" title="${esc(elName(el))}"><span class="tw"></span><span>${esc(elName(el))}</span></div>`;
            (e.firstChild as HTMLElement).onclick = (ev) => (ev.ctrlKey || ev.shiftKey ? shell().addToSelection([el.id]) : shell().setSelection([el.id]));
            cul.append(e);
          }
          if (els.length > this.limit) cul.append(div('note', `${els.length - this.limit} more: search to narrow the list`));
          cli.append(cul);
        }
        ul.append(cli);
      }
      li.append(ul);
      tree.append(li);
    }
    body.append(search, tree);
    if (!tree.children.length) body.append(div('note', q ? 'No elements match.' : 'The model is empty.'));
    this.el.append(body);
    body.scrollTop = scroll;
  }
  // a tree node: click the arrow to open or close it, click the name to select what is under it
  node(key: string, label: string, ic: string, count: number, open: boolean, q: string) {
    const li = document.createElement('li');
    if (!open) li.className = 'closed';
    li.innerHTML = `<div class="node"><span class="tw">${open ? '▼' : '▶'}</span>${icon(ic, 15).replace('<svg', '<svg class="ic"')}<span class="lp-name">${esc(label)}</span><span class="lp-count">${count}</span></div>`;
    (li.firstChild as HTMLElement).onclick = () => {
      if (q) return;
      // levels start open (so their state is kept as "closed"), categories start closed
      const k = key.split(':').length === 2 ? `c${key}` : key;
      if (this.open.has(k)) this.open.delete(k); else this.open.add(k);
      this.render();
    };
    return li;
  }
}

// ------------------------------------------------------------------ Categories (visibility in the active view)
class Categories extends LivePanel {
  constructor() { super('lp-cats'); }
  render() {
    const doc: Doc = app.doc;
    const v = shell().activeView?.view;
    const can = v && ['plan', '3d', 'section'].includes(v.kind);
    const counts = new Map<string, number>();
    for (const el of doc.elements()) counts.set(el.cat, (counts.get(el.cat) || 0) + 1);
    const scroll = this.el.querySelector('.dock-body')?.scrollTop || 0;
    this.el.innerHTML = '<div class="dock-head">Layers</div>';
    const body = div('dock-body');
    body.append(div('lp-sub', can ? `Shown in <b>${esc(shell().viewTitle(v))}</b>` : 'Open a plan, section or 3D view to show or hide layers in it.'));
    const list = div('lp-list');
    for (const [cat, n] of [...counts].sort((a, b) => catLabel(a[0]).localeCompare(catLabel(b[0])))) {
      const vis = can ? isCatVisible(v, cat) : true;
      const row = div(`lp-row${vis ? '' : ' off'}`, `<span class="lp-name">${esc(catLabel(cat))}</span><span class="lp-count">${n}</span><button class="lp-eye" ${can ? '' : 'disabled'} aria-pressed="${vis}" title="${vis ? 'Hide' : 'Show'} ${esc(catLabel(cat))} in this view">${eye(vis)}</button>`);
      part<HTMLButtonElement>(row, '.lp-eye').onclick = () => {
        if (!v) return;
        const vg = structuredClone(v.vg || {});
        vg[cat] = { ...(vg[cat] || {}), visible: !vis };
        doc.run(`${vis ? 'Hide' : 'Show'} ${catLabel(cat)}`, () => doc.patch('views', v.id, { vg }));
      };
      list.append(row);
    }
    if (!counts.size) list.append(div('note', 'The model is empty.'));
    body.append(list);
    this.el.append(body);
    body.scrollTop = scroll;
  }
}
const eye = (on: boolean) => (on
  ? '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></svg>'
  : '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2.5 5.5C4 4.2 5.8 3.5 8 3.5c4.1 0 6.5 4.5 6.5 4.5s-.7 1.3-2 2.6M10.4 12c-.8.3-1.6.5-2.4.5C3.9 12.5 1.5 8 1.5 8s.6-1.1 1.7-2.3M2.5 2.5l11 11"/></svg>');

// ------------------------------------------------------------------ Types
class Types extends LivePanel {
  declare query: string;
  constructor() { super('lp-types'); this.query = ''; }
  render() {
    const doc: Doc = app.doc;
    const uses = new Map<string, string[]>();
    for (const el of doc.elements()) if (el.typeId) uses.set(el.typeId, (uses.get(el.typeId) || []).concat(el.id));
    const q = this.query.toLowerCase();
    const types = [...doc.c.types.values()]
      .filter((t) => !q || `${catLabel(t.cat, false)} ${t.family} ${t.name}`.toLowerCase().includes(q))
      .sort((a, b) => catLabel(a.cat).localeCompare(catLabel(b.cat)) || String(a.family).localeCompare(String(b.family)) || String(a.name).localeCompare(String(b.name)));
    const scroll = this.el.querySelector('.lp-table-wrap')?.scrollTop || 0;
    this.el.innerHTML = '<div class="dock-head">Types</div>';
    const bar = div('lp-tbar');
    const search = Object.assign(document.createElement('input'), { className: 'browser-search', placeholder: 'Search types', value: this.query });
    search.oninput = () => { this.query = search.value; this.render(); this.el.querySelector<HTMLInputElement>('.browser-search')?.focus(); };
    search.onkeydown = (e) => e.stopPropagation();
    bar.append(search, div('lp-hint', 'Click a type to select its elements; double-click for its settings.'));
    const wrap = div('lp-table-wrap dock-body');
    const table = document.createElement('table');
    table.className = 'lp-table';
    table.innerHTML = '<thead><tr><th>Layer</th><th>Object</th><th>Type</th><th class="num">Count</th></tr></thead>';
    const tb = document.createElement('tbody');
    const sel = new Set([...app.selection].map((id) => doc.el(id)?.typeId).filter(Boolean));
    for (const t of types) {
      const ids = uses.get(t.id) || [];
      const tr = document.createElement('tr');
      if (sel.has(t.id)) tr.className = 'on';
      tr.innerHTML = `<td>${esc(catLabel(t.cat, false))}</td><td>${esc(t.family)}</td><td>${esc(t.name)}</td><td class="num">${ids.length}</td>`;
      tr.onclick = () => (ids.length ? shell().setSelection(ids) : shell().toast(`No ${t.name} in the model.`));
      tr.ondblclick = () => app.dialogs.typeProperties(t.id);
      tb.append(tr);
    }
    table.append(tb);
    wrap.append(table);
    if (!types.length) wrap.append(div('note', 'No types match.'));
    this.el.append(bar, wrap);
    wrap.scrollTop = scroll;
  }
}

// ------------------------------------------------------------------ Settings
const SNAPS: [keyof SnapSettings, string][] = [['enabled', 'Snaps on'], ['end', 'Endpoints'], ['mid', 'Midpoints'], ['int', 'Intersections'], ['center', 'Centers'], ['perp', 'Perpendicular'], ['near', 'Nearest'], ['angle', 'Angle steps (15°)'], ['length', 'Length steps (by zoom)']];

class Settings extends LivePanel {
  /** The sections folded, by key. */
  declare closed: Set<string>;
  constructor() {
    super('lp-settings');
    this.closed = new Set();
    // (something else may open Settings at one of its sections: the walk bar's Character does)
    app.bus?.on?.('prefs', () => this.refresh()); // a setting changed elsewhere (CI, MU, the command line's ×)
    app.bus?.on?.('settings-open', (key) => { this.closed.delete(key); this.render(); this.el.querySelector(`.lp-sec[data-key="${key}"]`)?.scrollIntoView?.({ block: 'start' }); });
  }
  render() {
    this.el.innerHTML = '<div class="dock-head">Settings</div>';
    const body = div('dock-body lp-sections');
    const section = (key: string, title: string, rows: readonly (Node | string)[]) => {
      const s = div(`lp-sec${this.closed.has(key) ? ' closed' : ''}`);
      s.dataset.key = key;
      const h = Object.assign(document.createElement('button'), { className: 'lp-sec-head', innerHTML: `<span class="tw">${this.closed.has(key) ? '▶' : '▼'}</span>${esc(title)}` });
      h.setAttribute('aria-expanded', String(!this.closed.has(key)));
      h.onclick = () => { if (this.closed.has(key)) this.closed.delete(key); else this.closed.add(key); this.render(); };
      const b = div('lp-sec-body');
      for (const r of rows) b.append(r);
      s.append(h, b);
      body.append(s);
    };
    const sw = (label: string, on: boolean, set: (on: boolean) => void, note = '') => {
      const row = div('lp-switch', `<span><span class="lp-name">${esc(label)}</span>${note ? `<span class="lp-note">${esc(note)}</span>` : ''}</span><button role="switch" class="sw" aria-checked="${!!on}" title="${esc(label)}"><i></i></button>`);
      part<HTMLButtonElement>(row, '.sw').onclick = () => { set(!on); this.render(); };
      return row;
    };
    const button = (label: string, run: () => unknown, note: string) => {
      const row = div('lp-switch', `<span><span class="lp-note">${esc(note)}</span></span>`);
      row.prepend(Object.assign(document.createElement('button'), { className: 'btn sm', textContent: label, onclick: run }));
      return row;
    };
    section('snaps', 'Snaps', SNAPS.map(([k, l]) => sw(l, app.snaps[k] !== false, (v) => { app.snaps[k] = v; app.prefs.snaps = app.snaps; }, k === 'enabled' ? 'Hold Alt to ignore snaps for one pick' : '')));
    const theme = app.prefs.theme || 'system';
    section('display', 'Display', [
      sw('Hairlines', app.thinLines, () => app.commands.run('thinLines'), `Draw every line one pixel wide${keyTip('TL')}`),
      sw('Dark theme', theme === 'dark', (v) => applyTheme(v ? 'dark' : 'light'), theme === 'system' ? 'Following the system now' : ''),
      button('Set up the interface...', () => app.commands.run('setupUI'), 'Light or dark, where the tools are, and how the mouse and the keyboard work'),
    ]);
    // the command line under the views (src/ui/cmdline.js): on unless turned off
    const cl = app.cmdline;
    section('cmdline', 'Command line', [
      sw('Command line', cl?.on ?? app.prefs.cmdline !== false, (v) => cl?.setOn(v), `Type commands, points (x,y  @dx,dy  @length<angle), lengths and tool options under the views; Enter or Space runs them${keyTip('CI')}`),
      sw('Shortcuts without Enter', !!app.prefs.cmdlineInstant, (v) => { app.prefs.cmdlineInstant = v; app.prefs.oneLetter = false; }, 'Two-letter shortcuts (WA, DR, ...) run as soon as they are typed; longer names then need picking from the list'),
      button('Keyboard shortcuts...', () => app.commands.run('shortcuts'), 'See every shortcut, and choose your own'),
    ]);
    // what a click or a window can select (src/ui/selectable.js); also the switches at the right of the status bar
    const NOTES: { [key: string]: string } = {
      selPinned: 'Off: a click passes over pinned elements to what is under them',
      selLinks: 'Linked models and linked drawings',
      selBackground: 'The walls of the storey shown faintly under a plan',
      selPdfs: 'Imported PDF pages under plans and in sections',
    };
    section('select', 'Selection', SEL_TOGGLES.map((t) => sw(`Select ${t.label.toLowerCase()}`, selOn(t.key), (v) => setSel(t.key, v), NOTES[t.key])));
    // both on unless turned off; they take effect at once, in every view
    const redraw = () => { for (const c of shell().controllers.values()) c.schedule?.(); };
    section('hover', 'Pointer hover', [
      sw('Highlight elements', app.prefs.hoverHighlight !== false, (v) => { app.prefs.hoverHighlight = v; redraw(); }, 'Outline the element under the pointer, in plans, sections and 3D views'),
      sw('Quick properties', app.prefs.hoverCard !== false, (v) => { app.prefs.hoverCard = v; if (!v) shell().hoverCard?.hide(); }, 'Rest the pointer on an element to see its type, materials and sizes'),
    ]);
    // the sections added through settings.addSection (src/kernel/api.js): Walk's, and what plugins add; before the window's own
    for (const sec of settingsSections.all().sort((a, b) => (a.order ?? 500) - (b.order ?? 500))) section(sec.key, sec.title, sec.rows({ sw, div, esc, refresh: () => this.render() }));
    section('layout', 'Panels and windows', [
      sw('Keep this layout', shell().win.keep, (v) => { shell().win.keep = v; shell().win.save(); }, 'Restore the panels and views as they are now when you come back'),
    ]);
    const foot = div('lp-foot');
    const clear = Object.assign(document.createElement('button'), { className: 'btn sm', textContent: 'Clear cache', title: 'Rebuild the model geometry and the 3D scene' });
    clear.onclick = () => {
      app.regen.reset();
      app.scene3d.objs.forEach((_: unknown, id: string) => { app.scene3d.drop(id); });
      app.scene3d.clearMaterials();
      for (const c of shell().controllers.values()) { c.invalidate?.(); c.schedule?.(true); }
      shell().toast('Cache cleared. The geometry is rebuilt as the views redraw.');
    };
    const save = Object.assign(document.createElement('button'), { className: 'btn sm primary', textContent: 'Save' });
    save.onclick = () => {
      try { localStorage.setItem(PREFS_KEY, JSON.stringify(app.prefs)); } catch { /* private mode */ }
      shell().win.save();
      shell().toast('Settings saved in this browser.');
    };
    foot.append(clear, save);
    this.el.append(body, foot);
  }
}

// ------------------------------------------------------------------ the list
// spot: where a panel opens when it is not open anywhere (see model.open). Plugins add theirs:
// panels.register(id, { label, icon, spot, el }) in src/kernel/api.js.
export const PANELS: (PanelDefinition & { id: string })[] = [
  { id: 'properties', label: 'Properties', icon: 'props', spot: { dock: 'left' }, el: () => document.getElementById('properties') },
  { id: 'browser', label: 'Project Explorer', icon: 'folder', spot: { dock: 'left', below: ['properties'] }, el: () => { return document.getElementById('browser'); } },
  { id: 'tree', label: 'Model Tree', icon: 'tree', spot: { dock: 'left', tabWith: ['browser'], below: ['properties'] }, el: () => new ModelTree() },
  { id: 'categories', label: 'Layers', icon: 'vg', spot: { dock: 'left', below: ['browser', 'tree', 'properties'] }, el: () => new Categories() },
  { id: 'types', label: 'Types', icon: 'family', spot: { dock: 'bottom', full: true }, el: () => new Types() },
  { id: 'settings', label: 'Settings', icon: 'snaps', spot: { dock: 'right' }, el: () => new Settings() },
];
