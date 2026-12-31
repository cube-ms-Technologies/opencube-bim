// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The window layout on screen. Panels and views are tabs in frames; frames dock around the views
// area, split, stack as tabs, float, pop out, maximise and resize. The arrangement is one plain
// object (model.js) that this draws, changes and keeps per user in this browser.
// Moving frames and tabs with the pointer (resizing, dragging, the compass of targets) is in dragging.js.
// Pop-outs are real browser windows (for a second monitor), or windows inside the page when pop-ups
// are blocked; they run on this page's JavaScript and model, so edits show everywhere at once.
import { panels } from '../../kernel/api.js';
import { app } from '../../ctx.js';
import { keyNow } from '../controls.js';
import * as M from './model.js';
import { icon } from '../icons.js';
import { viewIcon, blockNativeMenu } from '../shell.js';
import { PANELS } from './panels.js';
import { openingViewId, firstViewId, modelViewId } from '../../model/openingView.js';
import { viewing } from '../device.js';
import { esc, whenResized } from '../widgets.js';
import { NS, storageKey } from '../../kernel/namespace.js';
import type { Container, Handle, Layout, Measured, Pop, Rect, Spot, Target } from './model.js';
import { fitTabs, frameTabKeys, onCross, tabStripName } from './frameTabs.js';
import type { MenuItem, Shell } from '../shell.js';
import type { Doc } from '../../model/doc.js';
import type { PanelDefinition, PanelObject } from '../../plugin-api/panels.js';
import { capture, cancelDrag, press, resizeStart } from './dragging.js';
import type { Drag } from './dragging.js';
import { byId, part } from '../dom.js';

/** A panel the window shows: its definition and id (the core's in ./panels.js, then the plugins'), and what a plugin's may add. */
type PanelEntry = PanelDefinition & { id: string; onClose?(): void; transient?: boolean };
/** What is kept in this browser: whether the layout is kept, the preset, whether it was changed, the project, the layout, and its panels' side. */
interface Saved { v: number; keep: boolean; preset?: string; edited?: boolean; doc?: string; layout?: Layout; side?: string }
/** A layout to bring back, and the project it was for (snapshot). */
interface Snapshot { layout?: Layout; doc?: string }
/** A pop-out in a browser window: the window, its root element and the body the frames go in. */
interface PopWindow { w: Window; root: HTMLElement; body: HTMLElement }
/** A resize handle's element, with the handle it is. */
export type HandleEl = HTMLDivElement & { h?: Handle };
/** An entry of a layout menu: a place or a preset (cur: where it is now; check: ticked). */
type LayoutMenuItem = '-' | { label: string; cur?: boolean; check?: boolean; run(): void };

const KEY = storageKey('layout');
// At this width or less the docks leave the views too little room: they fold away, and the Panels
// button in the window header shows them over the views and hides them again (the styles use the
// same width for that button)
const NARROW = '(max-width: 900px)';
const isNarrow = () => viewing() || matchMedia(NARROW).matches; // (the viewer on phones and tablets is the views alone)
const PRESETS = [['default', 'Default Layout'], ['split', 'Plan and 3D'], ['coord', 'Coordination']];
const isView = (item: string) => item.startsWith('v:');
const viewId = (item: string) => item.slice(2);
// the items in the docks around the views area
const docked = (L: Layout) => new Set(L.rings.flatMap((r) => r.lines.flatMap((ln) => ln.frames.flatMap((f) => L.frames[f]?.tabs || []))));
const px = (n: number) => `${Math.round(n)}px`;
// (in the viewer the one view fills the screen, whatever its size: styles/viewer.css)
const place = (el: HTMLElement, r: Rect) => Object.assign(el.style, viewing()
  ? { left: '0', top: '0', width: '100%', height: '100%' } : { left: px(r.x), top: px(r.y), width: px(r.w), height: px(r.h) });
const rel = (r: Rect, o: { x: number; y: number }): Rect => ({ x: r.x - o.x, y: r.y - o.y, w: r.w, h: r.h });
const svg = (body: string, s = 16) => `<svg viewBox="0 0 16 16" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const I = {
  grip: '<svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true" fill="currentColor"><circle cx="3" cy="3.5" r="1.3"/><circle cx="7" cy="3.5" r="1.3"/><circle cx="3" cy="8" r="1.3"/><circle cx="7" cy="8" r="1.3"/><circle cx="3" cy="12.5" r="1.3"/><circle cx="7" cy="12.5" r="1.3"/></svg>',
  dock: svg('<rect x="2" y="2.5" width="12" height="11" rx="2"/><path d="M10.5 2.5v11"/>'),
  max: svg('<rect x="2.5" y="2.5" width="11" height="11" rx="2"/>'),
  restore: svg('<rect x="2.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M5.5 5.5V4a1.5 1.5 0 0 1 1.5-1.5h5A1.5 1.5 0 0 1 13.5 4v5a1.5 1.5 0 0 1-1.5 1.5h-1.5"/>'),
  close: svg('<path d="M4 4l8 8M12 4l-8 8"/>'),
  check: svg('<path d="M3 8.5l3.2 3L13 4.5"/>', 14),
  chev: svg('<path d="M4.5 6.5L8 10l3.5-3.5"/>', 14),
  back: svg('<rect x="2" y="5" width="9" height="9" rx="1.5"/><path d="M8 2h6v6M14 2L8.5 7.5"/>'),
};
const reduced = () => { return matchMedia('(prefers-reduced-motion: reduce)').matches; };

function load(): Saved | null {
  try { return JSON.parse(localStorage.getItem(storeKey()) || 'null'); } catch { return null; }
}

// Layouts are kept per user name; with none, under the shared default 'designer', where older
// saved layouts are.
const ownerKey = (name: string | null | undefined) => `${KEY}.${(name || 'designer').toLowerCase()}`;
function storeKey() { return ownerKey(app.identity?.user); }
/** A new name takes the layouts saved under the old one, unless it has its own. */
export function carryLayouts(from: string | null | undefined, to: string | null | undefined) {
  try {
    const a = ownerKey(from), b = ownerKey(to);
    const v = localStorage.getItem(a);
    if (a !== b && v != null && localStorage.getItem(b) == null) localStorage.setItem(b, v);
  } catch { /* storage unavailable */ }
}
const docKey = (doc: Doc | null | undefined) => (doc ? `${doc.info?.name || 'Untitled'}#${doc.info?.number || ''}` : '');

export class LayoutManager {
  /** Whether a project is attached (it is from the first one on). */
  declare attached?: boolean;
  /** The containers' elements, by id (a pop-out in a browser window: its root). */
  declare boxes: Map<string, HTMLElement>;
  /** While dragging: the main compass, the targets on the views area's edges, the compass over a frame. */
  declare compass?: HTMLDivElement;
  declare docs: WeakMap<HTMLElement, Document>;
  /** The frame a drag's move is handled in. */
  declare dq?: number;
  declare drag?: Drag | null;
  /** When the last drag ended (a click right after it is not a click on a tab). */
  declare dragEnd?: number;
  /** On a narrow window: whether the docks show over the views. */
  declare drawer: boolean;
  declare ecompass?: HTMLDivElement;
  /** Whether the layout was changed from its preset. */
  declare edited: boolean;
  declare fcompass?: HTMLDivElement;
  /** Watches the frames' sizes, to fold the tabs that do not fit. */
  declare fitRO: ResizeObserver;
  /** The frames' elements, by frame id. */
  declare frames: Map<string, HTMLDivElement>;
  /** The layout as last measured, once the viewer has a size. */
  declare G?: Measured;
  /** While dragging: what follows the pointer, and where the drop would land. */
  declare ghost?: HTMLDivElement;
  declare handles: Map<string, HandleEl>;
  declare host: HTMLElement;
  /** Whether the layout is kept in this browser. */
  declare keep: boolean;
  /** The layout. */
  declare L: Layout;
  declare menuWasOpen?: boolean;
  declare narrow: boolean;
  /** The panels made, by id: the element, and the object that holds it where the panel is one. */
  declare objs: Map<string, { el: HTMLElement; obj: PanelObject | null }>;
  declare panels: Map<string, PanelEntry>;
  /** Where panels that are not open wait. */
  declare park: HTMLDivElement;
  declare pickWasOpen?: boolean;
  /** The document the pointer last went down in (the page, or a pop-out's): menus open there. */
  declare pointerDoc: Document;
  declare preset: string;
  declare preview?: HTMLDivElement;
  /** The frame the layout is drawn again in. */
  declare rq?: number;
  declare saved: Saved | null;
  declare saveT?: number;
  declare scrim?: HTMLDivElement;
  declare shell: Shell;
  /** Whether the start page shows (no views open). */
  declare startShown?: boolean;
  declare viewer: HTMLElement;
  /** The pop-outs in browser windows, by id. */
  declare wins: Map<string, PopWindow>;
  constructor(shell: Shell) {
    this.shell = shell;
    this.viewer = byId('viewer');
    this.host = byId('view-host');
    this.panels = new Map([...PANELS, ...panels.entries().map(([id, p]) => ({ id, ...p }))].map((p) => [p.id, p])); // the core's, then the plugins'
    this.objs = new Map(); // panel id -> { el, obj }
    this.frames = new Map(); // frame id -> element
    this.boxes = new Map(); // container id -> element
    this.handles = new Map(); // handle key -> element
    this.wins = new Map(); // pop-out id -> { w, root, body, title }
    this.docs = new WeakMap(); // item element -> the document it was last shown in
    this.pointerDoc = document;
    this.park = Object.assign(document.createElement('div'), { id: 'panel-park', hidden: true });
    document.body.append(this.park);
    for (const id of ['properties', 'browser']) this.park.append(byId(id));
    this.saved = load();
    this.keep = this.saved?.keep !== false;
    this.preset = this.saved?.preset || 'default';
    this.edited = !!this.saved?.edited;
    // (one kept before the palette had the panels at the right)
    const old = this.keep && this.side === 'right' && !this.saved?.side && this.preset !== 'coord';
    const kept = old && this.restore(this.saved?.layout, () => true);
    if (this.saved && kept) this.saved.layout = this.sided(kept);
    this.L = (this.keep && this.restore(this.saved?.layout, (i) => this.panels.has(i))) || this.startLayout();
    new ResizeObserver(() => this.queue()).observe(this.viewer);
    this.fitRO = whenResized((els) => { for (const el of els) fitTabs(el); }); // (in the next frame: whenResized says why)
    window.addEventListener('keydown', (e) => this.onKey(e), true);
    window.addEventListener('pagehide', () => { this.save(true); for (const p of this.wins.values()) p.w.close(); });
    document.addEventListener('pointerdown', () => { this.pointerDoc = document; }, true);
    new MutationObserver(() => { for (const p of this.wins.values()) p.w.document.documentElement.dataset.theme = document.documentElement.dataset.theme || ''; })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const pick = document.getElementById('layout-btn');
    if (pick) {
      pick.addEventListener('pointerdown', () => { this.pickWasOpen = !!document.querySelector('#menus .lm-preset'); });
      pick.onclick = () => (this.pickWasOpen ? this.closeMenus() : this.presetMenu(pick));
    }
    // narrow windows: the docks start folded away; the Panels button shows them over the views
    this.narrow = isNarrow();
    this.drawer = false;
    const fold = document.getElementById('panels-btn');
    if (fold) { fold.innerHTML = I.dock; fold.onclick = () => this.setDrawer(!this.drawer); }
    this.render();
  }

  // ---------------------------------------------------------------- items
  label(item: string) {
    if (isView(item)) { const v = app.doc?.view(viewId(item)); return v ? this.shell.viewTitle(v) : 'View'; }
    return this.panels.get(item)?.label || item;
  }
  iconOf(item: string) {
    if (isView(item)) { const v = app.doc?.view(viewId(item)); return v ? viewIcon(v) : 'planview'; }
    return this.panels.get(item)?.icon || 'family';
  }
  known(item: string) { return this.panels.has(item) || (isView(item) && !!app.doc?.view(viewId(item))); }
  spot(item: string): Spot {
    if (isView(item)) return { doc: true };
    const s: Spot = { ...(this.panels.get(item)?.spot || { dock: 'left' }) };
    if (s.dock === 'left') s.dock = this.side;
    if (s.corner === 'br' && this.G && s.w && s.h) { s.x = Math.max(12, this.G.model.w - s.w - 12); s.y = Math.max(12, this.G.model.h - s.h - 12); }
    return s;
  }
  itemEl(item: string) {
    if (isView(item)) return this.shell.ensureController(viewId(item))?.el || null;
    let o = this.objs.get(item);
    if (!o) {
      const r = this.panels.get(item)?.el();
      if (!r) return null;
      o = (r as Node).nodeType ? { el: r as HTMLElement, obj: null } : { el: (r as PanelObject).el, obj: r as PanelObject };
      this.objs.set(item, o);
    }
    return o.el;
  }
  isOpen(item: string) { return M.isOpen(this.L, item); }
  area() { return this.G ? { w: this.G.model.w, h: this.G.model.h } : { w: this.viewer.clientWidth, h: this.viewer.clientHeight }; }

  // ---------------------------------------------------------------- panels (ribbon toggles and commands)
  // (on a narrow window with the docks folded away, a docked panel's toggle shows it rather than closes it)
  toggle(id: string) { if (this.isOpen(id) && !this.foldedIn(id)) this.close(id); else this.show(id); }
  show(id: string) {
    const L = this.isOpen(id) ? M.activate(this.L, id) : M.open(this.L, id, this.spot(id), this.area());
    if (this.narrow && !this.drawer && docked(L).has(id)) { this.drawer = true; if (L === this.L) this.render(); }
    this.commit(L, { edit: !this.isOpen(id) });
    const fid = M.frameOf(this.L, id), el = fid ? this.frames.get(fid) : undefined;
    if (el) { el.classList.remove('lf-flash'); void el.offsetWidth; el.classList.add('lf-flash'); }
    this.popOf(id)?.w.focus();
  }
  close(item: string) {
    if (isView(item)) { this.shell.closeView(viewId(item)); return; }
    this.commit(M.closeItem(this.L, item), { edit: true });
  }
  /** Whether a panel is in a dock that a narrow window has folded away. */
  foldedIn(id: string) { return this.narrow && !this.drawer && docked(this.L).has(id); }
  /** On a narrow window: show the docks over the views, or fold them away again. With no dock to
   *  show, Properties and the Project Explorer open in theirs. */
  setDrawer(open: boolean) {
    this.drawer = !!open;
    const L = open && !this.L.rings.length ? ['properties', 'browser'].reduce((l, id) => M.open(l, id, this.spot(id), this.area()), this.L) : this.L;
    if (L !== this.L) this.commit(L, { edit: true }); else this.render();
  }

  // ---------------------------------------------------------------- views (called by the shell)
  openView(id: string) {
    const item = `v:${id}`;
    if (!this.isOpen(item)) this.commit(M.open(this.L, item, { doc: true }, this.area()));
  }
  viewActivated(id: string) {
    const L = M.activate(this.L, `v:${id}`);
    if (L !== this.L) this.commit(L); else this.render();
  }
  removeView(id: string) { if (this.isOpen(`v:${id}`)) this.commit(M.closeItem(this.L, `v:${id}`)); }
  /** The view to show after one closes: the next tab of the same frame if it is a view, else the last focused. */
  visibleViews() { return (Object.values(this.L.frames).map((f) => f.active).filter((i) => i && isView(i)) as string[]).map(viewId); }

  tile() {
    const n = this.L.doc.lines.reduce((s, l) => s + l.frames.reduce((t, f) => t + this.L.frames[f].tabs.length, 0), 0);
    this.commit(M.arrangeDoc(this.L, Math.ceil(Math.sqrt(n))), { edit: true });
  }
  tabs() { this.commit(M.arrangeDoc(this.L), { edit: true }); }
  popOut(id: string) { const item = `v:${id}`; const fid = M.frameOf(this.L, item); if (fid) this.popFrame(fid, [item]); }
  isPopped(id: string) { return !!this.popOf(`v:${id}`); }
  popupOf(id: string) { return this.popOf(`v:${id}`)?.w || null; }
  popOf(item: string) {
    const p = this.L.pops.find((x) => x.lines.some((l) => l.frames.some((f) => this.L.frames[f]?.tabs.includes(item))));
    return p ? this.wins.get(p.id) || null : null;
  }
  menuRoot() {
    const d = this.pointerDoc?.defaultView && !this.pointerDoc.defaultView.closed ? this.pointerDoc : document;
    return d.getElementById('menus') || document.getElementById('menus');
  }
  closeMenus() {
    byId('menus').innerHTML = '';
    for (const p of this.wins.values()) { const m = p.w.document.getElementById('menus'); if (m) m.innerHTML = ''; }
  }

  // ---------------------------------------------------------------- the document
  /** What to bring back when another project opens: the current arrangement (or, at start, the saved one). */
  snapshot(): Snapshot | null {
    if (this.attached) return { layout: M.clone(this.L), doc: docKey(app.doc) };
    return this.keep ? this.saved : null;
  }
  /** fresh: the project was opened from a file (not brought back from this browser), so a project
   *  with an Opening View shows that view, in place of the views it had open here before.
   *  noViews: open no views (a project that stopped the tab while opening, opened again: the
   *  person picks a view from the Project Explorer). */
  attach(doc: Doc, snap: Snapshot | null, { fresh = false, noViews = false }: { fresh?: boolean; noViews?: boolean } = {}) {
    this.attached = true;
    const same = !noViews && !viewing() && snap?.doc && snap.doc === docKey(doc) && !(fresh && openingViewId(doc));
    let L = this.restore(snap?.layout, (i) => this.panels.has(i) || (same && isView(i) && !!doc.view(viewId(i)))) || this.startLayout();
    for (const it of M.openItems(L)) if (isView(it)) this.shell.ensureController(viewId(it));
    if (!L.doc.lines.length && !noViews) {
      // the Opening View, else the first floor plan (in the viewer, the whole model)
      const first = viewing() ? modelViewId(doc) : firstViewId(doc);
      if (first && this.shell.ensureController(first)) L = M.open(L, `v:${first}`, { doc: true });
    }
    this.commit(L, { save: false });
    this.render();
    const v = [L.focus ? L.frames[L.focus]?.active : null, ...this.visibleViews().map((i) => `v:${i}`)].find((i) => i && isView(i));
    if (v) this.shell.activateView(viewId(v));
  }
  restore(saved: Layout | null | undefined, known: (item: string) => unknown) {
    const L = M.restore(saved, known);
    if (!L) return null;
    for (const p of L.pops) p.kind = 'page'; // browser windows cannot reopen by themselves
    return M.separate(L, (item) => this.spot(item)); // older saved layouts may mix panels and views
  }
  /** The side the panels are on: the left, or the right with the tool palette down the left. */
  get side(): 'left' | 'right' { return app.prefs?.uiMode === 'palette' ? 'right' : 'left'; }
  /** Whether a panel opens at that side (the left, as it is registered). */
  homeLeft(id: string) { const s = this.panels.get(id)?.spot; return !s || ('dock' in s && s.dock === 'left'); }
  /** The panels to that side (Ribbon.setLayout). Coordination has them at both, and stays as it is. */
  placePanels() { if (this.preset !== 'coord') this.commit(this.sided(this.L)); }
  /** A layout with the panels that open at `side` moved there from the other one; what was put anywhere else stays. */
  sided(L: Layout): Layout {
    const to = this.side;
    const ringOf = (id: string) => {
      const fid = M.frameOf(L, id);
      return L.rings.find((r) => fid && r.side !== to && M.isSide(r.side) && r.lines.some((l) => l.frames.includes(fid)));
    };
    const ids = [...this.panels.keys()].filter((id) => this.homeLeft(id) && ringOf(id));
    if (!ids.length) return L;
    const from = ringOf(ids[0]), fresh = !L.rings.some((r) => r.side === to);
    const front = Object.values(L.frames).flatMap((f) => (f.active && ids.includes(f.active) ? [f.active] : []));
    let R = ids.reduce((l, id) => M.closeItem(l, id), L);
    for (const id of ids) {
      const s = this.spot(id), moved = (list?: readonly string[]) => list?.filter((i) => ids.includes(i));
      R = M.open(R, id, { ...s, tabWith: moved(s.tabWith), below: moved(s.below) });
    }
    for (const id of front) R = M.activate(R, id);
    const ring = R.rings.find((r) => r.side === to);
    if (fresh && ring && from) ring.size = from.size; // (as wide as they were)
    return R;
  }
  startLayout() {
    let L = M.blank();
    for (const id of ['properties', 'browser']) L = M.open(L, id, this.spot(id));
    return L;
  }

  // ---------------------------------------------------------------- changes
  commit(L: Layout | null, { edit = false, save = true } = {}) {
    if (!L || L === this.L) return;
    const before = this.L;
    this.L = L;
    // panels that left the layout: tell them, and drop the ones made fresh each time
    const now = M.openItems(L);
    for (const it of M.openItems(before)) {
      if (now.has(it) || isView(it)) continue;
      const p = this.panels.get(it);
      p?.onClose?.();
      const o = this.objs.get(it);
      if (o && p?.transient) { o.el.remove(); this.objs.delete(it); } else if (o || p) {
        const ie = this.itemEl(it);
        if (ie) this.park.append(ie);
      }
    }
    if (edit) this.edited = true;
    // on a narrow window a panel that comes into a dock (opened, or dropped there) shows the docks
    if (this.narrow && !this.drawer) { const was = docked(before); if ([...docked(L)].some((i) => !was.has(i))) this.drawer = true; }
    this.render();
    if (save) this.save();
  }
  save(now = false) {
    clearTimeout(this.saveT);
    if (viewing()) return; // (the viewer shows one view and no panels: not how the editor is to come back)
    const write = () => {
      try {
        const { preset, edited, side, L: layout } = this;
        const data = this.keep ? { v: 1, keep: true, preset, edited, doc: docKey(app.doc), layout, side } : { v: 1, keep: false };
        localStorage.setItem(storeKey(), JSON.stringify(data));
      } catch { /* private mode */ }
    };
    if (now) write(); else this.saveT = setTimeout(write, 250);
  }
  reset() {
    this.preset = 'default';
    this.edited = false;
    this.applyPreset('default');
  }

  // ---------------------------------------------------------------- presets
  presetMenu(anchor: HTMLElement) {
    this.menu(anchor, [
      ...PRESETS.map(([id, label]) => ({ label, check: this.preset === id, run: () => this.applyPreset(id) })),
      '-',
      { label: 'Reset layout', run: () => this.reset() },
    ], 'lm-preset');
  }
  applyPreset(id: string) {
    const views = [...M.openItems(this.L)].filter(isView);
    const focused = this.shell.activeView ? `v:${this.shell.activeView.id}` : views[0];
    let L = M.blank();
    const put = (items: string[], active: string, t: Target) => { const r = M.move(L, items, active, t); if (r) L = r; };
    const plan = () => {
      const v = this.shell.activeView?.view;
      const p = v?.kind === 'plan' ? v : [...app.doc.c.views.values()].find((x) => x.kind === 'plan' && x.sub === 'floor');
      return p ? `v:${p.id}` : null;
    };
    const v3d = () => { const v = [...app.doc.c.views.values()].find((x) => x.kind === '3d'); return v ? `v:${v.id}` : null; };
    if (id === 'coord') {
      put(['tree', 'browser'], 'tree', { type: 'dock', side: 'left' });
      const tree = M.frameOf(L, 'tree');
      put(['categories'], 'categories', tree ? { type: 'split', fid: tree, dir: 'bottom' } : { type: 'dock', side: 'left' });
      put(['properties'], 'properties', { type: 'dock', side: 'right' });
      put(['types'], 'types', { type: 'dock', side: 'bottom', full: true });
    } else {
      L = this.startLayout();
    }
    if (id === 'default') {
      if (views.length) put(views, focused, { type: 'doc' });
    } else {
      const p = plan(), d = v3d();
      const rest = views.filter((v) => v !== d);
      const left = p && !rest.includes(p) ? [p, ...rest] : rest.length ? rest : [p].filter(Boolean) as string[];
      if (left.length) put(left, left.includes(focused) ? focused : left[0], { type: 'doc' });
      if (d) { this.shell.ensureController(viewId(d)); put([d], d, L.doc.lines.length ? { type: 'split', fid: L.doc.lines[0].frames[0], dir: 'right' } : { type: 'doc' }); }
      for (const it of M.openItems(L)) if (isView(it)) this.shell.ensureController(viewId(it));
    }
    this.preset = id;
    this.edited = false;
    this.commit(L);
    const keep = this.shell.activeView && this.isOpen(`v:${this.shell.activeView.id}`) ? this.shell.activeView.id : null;
    const v = keep || this.visibleViews()[0];
    if (v) this.shell.activateView(v);
    this.render();
  }
  pickerLabel() {
    const b = document.getElementById('layout-btn');
    if (!b) return;
    const name = PRESETS.find((p) => p[0] === this.preset)?.[1] || 'Default Layout';
    b.innerHTML = `${icon('tile', 16)}<span>${esc(name)}${this.edited ? ' <i>(edited)</i>' : ''}</span>${I.chev}`;
    b.title = `Layout: ${name}${this.edited ? ' (edited)' : ''}. Pick a layout or reset it.`;
  }

  // ---------------------------------------------------------------- drawing
  queue() {
    if (this.rq) return;
    this.rq = requestAnimationFrame(() => { this.rq = 0; this.render(); });
  }
  render() {
    const L = this.L;
    const W = this.viewer.clientWidth, H = this.viewer.clientHeight;
    if (!W || !H) return;
    // narrow windows: the views take the whole area and the docks lie over them, folded away until
    // the Panels button shows them (a window that becomes narrow starts with them folded)
    const mobile = isNarrow();
    if (mobile !== this.narrow || !L.rings.length) { this.narrow = mobile; this.drawer = false; } // (with no docks left, nothing is shown)
    const folded = mobile && !this.drawer;
    const G = M.measure(L, W, H, mobile);
    this.G = G;
    this.viewer.classList.toggle('lay-mobile', mobile);
    place(this.host, G.model);
    const seenF = new Set<string>(), seenB = new Set<string>(), seenH = new Set<string>();
    L.rings.forEach((r, i) => {
      const R = G.rings[i].rect;
      const box = this.box(r.id, `lr lr-${r.side}`, this.viewer);
      box.style.zIndex = String(mobile ? 50 + L.rings.length - i : 2); // on narrow windows the dock nearest the views lies on top
      box.hidden = folded;
      place(box, R);
      seenB.add(r.id);
      this.frameSet(r, box, R, G.frames, seenF);
    });
    this.frameSet(L.doc, this.host, G.model, G.frames, seenF);
    L.floats.forEach((f, i) => {
      const B = G.boxes.get(f.id);
      if (!B) return;
      const box = this.box(f.id, 'lw', this.host);
      if (!box.querySelector(':scope > .lw-grip')) this.floatChrome(box, f.id);
      box.style.zIndex = String(30 + i);
      place(box, rel(B, G.model));
      seenB.add(f.id);
      this.frameSet(f, box, B, G.frames, seenF);
    });
    for (const h of G.handles) {
      if (folded && h.type === 'ring') continue;
      const parent = h.type === 'ring' ? this.viewer : h.kind === 'doc' ? this.host : this.boxes.get(h.cid);
      const origin = h.type === 'ring' ? { x: 0, y: 0 } : h.kind === 'doc' ? G.model : G.boxes.get(h.cid);
      this.handle(h, parent, origin, seenH);
    }
    for (const p of L.pops) { seenB.add(p.id); this.renderPop(p, seenF, seenH); }
    for (const [id, el] of this.boxes) if (!seenB.has(id)) { el.remove(); this.boxes.delete(id); const pw = this.wins.get(id); if (pw) { this.wins.delete(id); pw.w.close(); } }
    for (const [k, el] of this.handles) if (!seenH.has(k)) { el.remove(); this.handles.delete(k); }
    for (const [fid, el] of this.frames) if (!seenF.has(fid)) { this.fitRO.unobserve(el); el.remove(); this.frames.delete(fid); }
    // a maximised frame covers the docks and the views, below the ribbon
    for (const [fid, el] of this.frames) {
      const max = L.max === fid;
      el.classList.toggle('lf-max', max);
      if (max) { if (el.parentNode !== this.viewer) this.viewer.append(el); place(el, { x: 0, y: 0, w: W, h: H }); }
    }
    // panels that are not open wait in the park
    for (const [id, o] of this.objs) if (!M.isOpen(L, id) && o.el.parentNode !== this.park) this.park.append(o.el);
    // with several views on screen, the one the tools act on is outlined
    this.viewer.classList.toggle('lay-views-many', Object.values(L.frames).filter((f) => isView(f.active || '')).length > 1);
    const empty = !!this.attached && !L.doc.lines.length;
    if (empty !== this.startShown) { this.startShown = empty; this.shell.showStart(empty); }
    this.pickerLabel();
    const fold = document.getElementById('panels-btn');
    if (fold) {
      const shown = mobile && this.drawer;
      fold.classList.toggle('on', shown);
      fold.setAttribute('aria-expanded', String(shown));
      fold.title = shown ? 'Hide the panels' : 'Show the panels';
    }
    app.ribbon?.refreshState?.();
  }

  box(id: string, cls: string, parent: HTMLElement) {
    let el = this.boxes.get(id);
    if (!el) { el = document.createElement('div'); this.boxes.set(id, el); if (!reduced()) el.classList.add('lay-in'); }
    el.className = `${cls}${el.classList.contains('lay-in') ? ' lay-in' : ''}`;
    if (el.parentNode !== parent) parent.append(el);
    return el;
  }

  frameSet(c: Container, box: HTMLElement, B: { x: number; y: number }, rects: Map<string, Rect>, seen: Set<string>) {
    for (const ln of c.lines) for (const fid of ln.frames) {
      seen.add(fid);
      const el = this.frame(fid);
      if (el.parentNode !== box && this.L.max !== fid) box.append(el);
      const r = rects.get(fid);
      if (r) place(el, rel(r, B));
      this.fill(fid, el);
    }
  }

  frame(fid: string) {
    let el = this.frames.get(fid);
    if (el) return el;
    el = document.createElement('div');
    el.className = 'lf';
    el.dataset.fid = fid;
    el.innerHTML = `<div class="lf-head"><span class="lf-grip" title="Drag to move">${I.grip}</span><div class="lf-tabs" role="tablist"></div><button class="lf-more" title="All tabs"></button><span class="lf-fill"></span><button class="lf-btn lf-pos" title="Position">${I.dock}</button><button class="lf-btn lf-max" title="Maximise">${I.max}</button><button class="lf-btn lf-x" title="Close">${I.close}</button></div><div class="lf-body"></div>`;
    const head = part<HTMLElement>(el, '.lf-head');
    head.addEventListener('pointerdown', (e) => press(this, e, el));
    head.addEventListener('dblclick', (e) => { if (!(e.target as Element).closest('button, .lf-tab')) this.commit(M.maximize(this.L, fid)); });
    const posBtn = part<HTMLButtonElement>(el, '.lf-pos');
    posBtn.addEventListener('pointerdown', () => { this.menuWasOpen = !!posBtn.ownerDocument.querySelector('#menus .lm-pos'); });
    posBtn.onclick = () => { if (this.menuWasOpen) { this.closeMenus(); return; } this.dockMenu(fid, posBtn); };
    // in a pop-out the same button docks the frame back (a pop-out has nothing to maximise into)
    part<HTMLButtonElement>(el, '.lf-max').onclick = () => {
      const at = M.locate(this.L, fid);
      if (at?.kind === 'pop') this.dockBack(at.c.id); else this.commit(M.maximize(this.L, fid));
    };
    part<HTMLButtonElement>(el, '.lf-x').onclick = () => { const f = this.L.frames[fid]; if (f?.active) this.close(f.active); };
    part<HTMLButtonElement>(el, '.lf-more').onclick = (e) => this.tabList(fid, e.currentTarget as HTMLElement);
    const strip = el.querySelector<HTMLElement>('.lf-tabs');
    if (strip) frameTabKeys(strip, (item) => this.activateItem(item), (item) => this.close(item));
    // (a press on a tab's cross closes that tab, and leaves the view the tools act on as it is)
    el.addEventListener('pointerdown', (e) => {
      if ((e.target as Element).closest('.lf-tab-x')) return;
      const active = this.L.frames[fid]?.active;
      if (active && isView(active) && this.shell.activeView?.id !== viewId(active)) this.shell.activateView(viewId(active));
    });
    this.frames.set(fid, el);
    this.fitRO.observe(el);
    return el;
  }

  fill(fid: string, el: HTMLElement) {
    const f = this.L.frames[fid];
    const strip = part<HTMLElement>(el, '.lf-tabs');
    const multi = f.tabs.length > 1;
    // rebuilt only when they change, so a press on a tab still ends in its click
    const sig = `${f.tabs.map((it) => `${it}=${this.label(it)}`).join('|')}>${f.active}`;
    if (strip.dataset.sig !== sig) {
      strip.dataset.sig = sig;
      // (a tab focused from the keyboard keeps the focus when the strip is drawn again: on the active one)
      const focused = strip.contains(strip.ownerDocument.activeElement);
      strip.setAttribute('aria-label', tabStripName(f.tabs, isView));
      strip.innerHTML = f.tabs.map((it) => `<div class="lf-tab${it === f.active ? ' on' : ''}" role="tab" aria-selected="${it === f.active}" tabindex="${it === f.active ? 0 : -1}" aria-keyshortcuts="Delete" data-item="${esc(it)}" title="${esc(this.label(it))}">${icon(this.iconOf(it), 16)}<span>${esc(this.label(it))}</span><span class="lf-tab-x" aria-hidden="true" title="Close ${esc(this.label(it))}">${I.close}</span></div>`).join('');
      if (focused) strip.querySelector<HTMLElement>('.lf-tab.on')?.focus();
      for (const t of strip.children as HTMLCollectionOf<HTMLElement>) {
        const item = t.dataset.item;
        if (!item) continue;
        t.onclick = (e) => {
          if (Date.now() - (this.dragEnd || 0) <= 80) return;
          if (onCross(e, t)) this.close(item); else this.activateItem(item);
        };
        t.onauxclick = (e) => { if (e.button === 1) this.close(item); };
        t.oncontextmenu = (e) => { e.preventDefault(); this.tabMenu(item, e); };
      }
    }
    el.classList.toggle('lf-multi', multi);
    part(el, '.lf-more').textContent = `+${f.tabs.length - 1}`;
    const max = this.L.max === fid;
    const mb = part<HTMLElement>(el, '.lf-max');
    const popped = M.locate(this.L, fid)?.kind === 'pop';
    mb.innerHTML = popped ? I.back : max ? I.restore : I.max;
    mb.title = popped ? 'Dock back' : max ? 'Restore' : 'Maximise';
    part<HTMLElement>(el, '.lf-x').title = f.active ? `Close ${this.label(f.active)}` : 'Close';
    const av = this.shell.activeView;
    el.classList.toggle('lf-focus', !!av && f.active === `v:${av.id}`);
    el.classList.toggle('lf-view', !!f.active && isView(f.active));
    const body = part(el, '.lf-body');
    for (const it of f.tabs) {
      const ie = this.itemEl(it);
      if (!ie) continue;
      ie.classList.add('lay-item');
      const on = it === f.active;
      if (ie.parentNode !== body) body.append(ie);
      const was = ie.classList.contains('lay-on');
      ie.classList.toggle('lay-on', on);
      const d = ie.ownerDocument;
      const prev = this.docs.get(ie);
      this.docs.set(ie, d);
      if (isView(it)) {
        const c = this.shell.controllers.get(viewId(it));
        if (prev && prev !== d) c?.rehost?.();
        if (on && !was) { c?.resize?.(); c?.schedule?.(true); }
      } else if (on) this.objs.get(it)?.obj?.shown();
    }
    fitTabs(el);
  }

  activateItem(item: string) {
    if (isView(item)) { this.shell.activateView(viewId(item)); return; }
    this.commit(M.activate(this.L, item), { save: true });
  }

  handle(h: Handle, parent: HTMLElement | undefined, origin: { x: number; y: number } | undefined, seen: Set<string>) {
    if (!parent || !origin) return;
    const key = h.type === 'ring' ? `ring:${h.cid}` : `${h.type}:${h.cid}:${h.li}:${h.fi ?? ''}`;
    seen.add(key);
    let el = this.handles.get(key);
    if (!el) {
      const made: HandleEl = document.createElement('div');
      made.addEventListener('pointerdown', (e) => resizeStart(this, e, made));
      this.handles.set(key, made);
      el = made;
    }
    el.h = h;
    el.className = `lh lh-${h.axis}`;
    if (el.parentNode !== parent) parent.append(el);
    const r = h.rect;
    const box = h.axis === 'x' ? { x: h.at - 3, y: r.y, w: 6, h: r.h } : { x: r.x, y: h.at - 3, w: r.w, h: 6 };
    place(el, rel(box, origin));
  }

  // ---------------------------------------------------------------- floating windows and pop-outs
  floatChrome(box: HTMLElement, id: string) {
    const grip = document.createElement('div');
    grip.className = 'lw-grip';
    grip.title = 'Resize';
    box.append(grip);
    box.addEventListener('pointerdown', () => { const f = this.L.floats.find((x) => x.id === box.dataset.id); if (f) { const L = M.raise(this.L, f.id); if (L !== this.L) { this.L = L; this.queue(); this.save(); } } }, true);
    box.dataset.id = id;
    grip.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const f = this.L.floats.find((x) => x.id === box.dataset.id);
      const G = this.G, B = f && G?.boxes.get(f.id);
      if (!f || !G || !B) return;
      const x0 = e.clientX, y0 = e.clientY, w0 = B.w, h0 = B.h;
      capture(grip, e);
      const move = (m: PointerEvent) => {
        const { model } = this.G ?? G;
        const w = Math.max(M.LIMITS.float[0], Math.min(model.w - (B.x - model.x), w0 + m.clientX - x0));
        const h = Math.max(M.LIMITS.float[1], Math.min(model.h - (B.y - model.y), h0 + m.clientY - y0));
        this.L = M.resizeBox(this.L, 'floats', f.id, { x: B.x - model.x, y: B.y - model.y, w, h });
        this.queue();
      };
      const up = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); this.edited = true; this.render(); this.save(); };
      grip.addEventListener('pointermove', move);
      grip.addEventListener('pointerup', up);
    });
  }

  popTitle(p: Pop) {
    const fids = p.lines.flatMap((l) => l.frames);
    const first = this.L.frames[fids[0]];
    const what = fids.length === 1 && first?.active ? this.label(first.active) : `${fids.length} panels`;
    return `${what} · ${app.doc?.info?.name || 'Untitled'}`;
  }

  renderPop(p: Pop, seenF: Set<string>, seenH: Set<string>): void {
    let body: HTMLElement, W: number, H: number;
    if (p.kind === 'window') {
      const pw = this.wins.get(p.id) || this.openWindow(p);
      if (!pw) { p.kind = 'page'; this.renderPop(p, seenF, seenH); return; }
      pw.w.document.title = this.popTitle(p);
      body = pw.body;
      W = body.clientWidth; H = body.clientHeight;
      this.boxes.set(p.id, pw.root);
    } else {
      let box = this.boxes.get(p.id);
      if (!box || box.classList.contains('lp-win')) {
        box = document.createElement('div');
        box.className = `lp${reduced() ? '' : ' lay-in'}`;
        box.innerHTML = '<div class="lp-bar"><span class="lp-title"></span><button class="lp-back">Dock back</button></div><div class="lp-body"></div><div class="lw-grip" title="Resize"></div>';
        box.dataset.id = p.id;
        const id = p.id;
        part<HTMLElement>(box, '.lp-back').onclick = () => this.dockBack(id);
        this.popDrag(box);
        document.body.append(box);
        this.boxes.set(p.id, box);
      }
      const vw = window.innerWidth, vh = window.innerHeight;
      const w = Math.min(Math.max(p.w, 260), vw), h = Math.min(Math.max(p.h, 200), vh);
      const x = Math.min(Math.max(p.x, 60 - w), vw - 60), y = Math.min(Math.max(p.y, 0), vh - 34);
      place(box, { x, y, w, h });
      box.style.zIndex = String(400 + this.L.pops.indexOf(p));
      part(box, '.lp-title').textContent = this.popTitle(p);
      body = part<HTMLElement>(box, '.lp-body');
      W = w; H = h - 34;
    }
    const G2 = M.measureBox(p, W, H);
    this.frameSet(p, body, { x: 0, y: 0 }, G2.frames, seenF);
    for (const h of G2.handles) this.handle({ ...h, cid: p.id }, body, { x: 0, y: 0 }, seenH);
  }

  popDrag(box: HTMLElement) {
    const bar = part<HTMLElement>(box, '.lp-bar'), grip = part<HTMLElement>(box, '.lw-grip');
    const drag = (el: HTMLElement, fn: (s: { x: number; y: number; r: DOMRect; p: Pop }, dx: number, dy: number) => void) => el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || (e.target as Element).closest('button')) return;
      e.preventDefault();
      const p = this.L.pops.find((x) => x.id === box.dataset.id);
      if (!p) return;
      const r = box.getBoundingClientRect();
      const s = { x: e.clientX, y: e.clientY, r, p };
      capture(el, e);
      const move = (m: PointerEvent) => { fn(s, m.clientX - s.x, m.clientY - s.y); };
      const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); this.edited = true; this.save(); };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
    });
    drag(bar, (s, dx, dy) => { this.L = M.resizeBox(this.L, 'pops', s.p.id, { x: s.r.left + dx, y: s.r.top + dy }); this.queue(); });
    drag(grip, (s, dx, dy) => { this.L = M.resizeBox(this.L, 'pops', s.p.id, { w: Math.max(260, s.r.width + dx), h: Math.max(200, s.r.height + dy) }); this.queue(); });
    box.addEventListener('pointerdown', () => {
      const i = this.L.pops.findIndex((x) => x.id === box.dataset.id);
      if (i >= 0 && i < this.L.pops.length - 1) { const L = M.clone(this.L); L.pops.push(...L.pops.splice(i, 1)); this.L = L; this.queue(); }
    }, true);
  }

  /** Pop a frame (or some of its tabs) out: into a browser window, or a window in the page if pop-ups are blocked. */
  popFrame(fid: string, items: string[] | null = null) {
    const f = this.L.frames[fid];
    if (!f) return;
    const view = (items || f.tabs).some(isView);
    const w = view ? 720 : 380, h = view ? 540 : 480;
    const n = this.L.pops.length;
    const sx = (window.screenX || 0) + Math.max(0, window.outerWidth - w - 40) - n * 28, sy = (window.screenY || 0) + 90 + n * 24;
    const win = window.open('', `${NS}-pop-${Date.now()}`, `popup,width=${w},height=${h},left=${Math.round(sx)},top=${Math.round(sy)}`);
    if (this.L.max === fid) this.L = M.maximize(this.L, fid);
    const rect = { x: window.innerWidth - w - 24 - n * 28, y: 72 + n * 24, w, h };
    const L = M.popOut(this.L, fid, rect, win ? 'window' : 'page', items);
    if (!L) { win?.close(); return; }
    const p = L.pops[L.pops.length - 1];
    if (win) this.setupWindow(p, win);
    else this.shell.toast('The browser blocked a new window, so this opened as a window in the page. Allow pop-ups for this site to use a separate window.', 'warn');
    this.commit(L, { edit: true });
    // the main window shows another view when the active one left
    const av = this.shell.activeView;
    if (av && this.isPopped(av.id)) { const next = this.visibleViews().find((v) => !this.isPopped(v)); if (next) this.shell.activateView(next); }
    win?.focus();
  }

  openWindow(p: Pop): PopWindow | null;
  openWindow() { return null; } // a closed browser window is not reopened; it comes back as a page window

  setupWindow(p: Pop, w: Window) {
    const d = w.document;
    d.open();
    d.write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body></body></html>');
    d.close();
    blockNativeMenu(d); // right clicks there are the app's too
    d.documentElement.dataset.theme = document.documentElement.dataset.theme || '';
    for (const l of document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')) d.head.append(Object.assign(d.createElement('link'), { rel: 'stylesheet', href: l.href }));
    const root = d.createElement('div');
    root.className = 'lp lp-win';
    // the browser's own title bar names the window, so it has no bar of ours; Dock back is on each frame
    root.innerHTML = '<div class="lp-body"></div><div id="menus"></div>';
    d.body.append(root);
    const pw = { w, root, body: part<HTMLElement>(root, '.lp-body') };
    this.wins.set(p.id, pw);
    d.addEventListener('keydown', (e) => this.shell.onKey(e), true);
    d.addEventListener('pointerdown', (e) => { this.pointerDoc = d; if (!(e.target as Element).closest?.('.menu')) this.shell.closeMenus(); }, true);
    new (w as Window & typeof globalThis).ResizeObserver(() => this.queue()).observe(pw.body);
    w.addEventListener('pagehide', () => { if (this.wins.get(p.id) === pw) { this.wins.delete(p.id); this.dockBack(p.id); } });
  }

  dockBack(pid: string) {
    const pw = this.wins.get(pid);
    this.wins.delete(pid);
    const p = this.L.pops.find((x) => x.id === pid);
    const back = p ? p.lines.flatMap((l) => l.frames).map((f) => this.L.frames[f]?.active).filter(Boolean) as string[] : [];
    const L = M.dockBack(this.L, pid, (item) => this.spot(item));
    if (L) this.commit(L, { edit: true });
    pw?.w.close();
    // what came back shows; a view that came back is the one the tools act on
    for (const it of back) if (!isView(it)) this.commit(M.activate(this.L, it));
    const v = back.find(isView) || (this.shell.activeView && `v:${this.shell.activeView.id}`);
    if (v) this.shell.activateView(viewId(v));
  }

  // ---------------------------------------------------------------- menus
  menu(anchor: HTMLElement, items: LayoutMenuItem[], cls = '') {
    const d = anchor.ownerDocument, w = d.defaultView ?? window;
    this.closeMenus();
    const m = d.createElement('div');
    m.className = `menu lm ${cls}`;
    m.setAttribute('role', 'menu');
    for (const it of items) {
      if (it === '-') { m.append(Object.assign(d.createElement('div'), { className: 'msep' })); continue; }
      const b = d.createElement('div');
      b.className = `mi${it.cur ? ' cur' : ''}${it.check ? ' checked' : ''}`;
      b.setAttribute('role', 'menuitem');
      b.innerHTML = `<span class="ck">${it.check ? I.check : ''}</span><span class="ml">${esc(it.label)}</span>`;
      b.onclick = () => { this.closeMenus(); it.run(); };
      m.append(b);
    }
    (d.getElementById('menus') || byId('menus')).append(m);
    const r = anchor.getBoundingClientRect(), mr = m.getBoundingClientRect();
    m.style.left = `${Math.max(6, Math.min(r.right - mr.width, w.innerWidth - mr.width - 6))}px`;
    m.style.top = `${r.bottom + 4 + mr.height > w.innerHeight ? Math.max(6, r.top - mr.height - 4) : r.bottom + 4}px`;
    return m;
  }

  posOf(fid: string) {
    const at = M.locate(this.L, fid);
    if (!at) return null;
    if (at.kind !== 'ring') return at.kind;
    const s = at.c.side;
    if (s === 'bottom' && this.L.rings[this.L.rings.length - 1] === at.c && this.L.rings.some((r) => M.isSide(r.side))) return 'bottom-full';
    return s;
  }

  dockMenu(fid: string, anchor: HTMLElement) {
    const f = this.L.frames[fid];
    const active = f?.active;
    if (!f || !active) return;
    const cur = this.posOf(fid);
    const go = (t: Target) => () => { if (this.L.max === fid) this.L = M.maximize(this.L, fid); this.commit(M.move(this.L, [...f.tabs], active, t), { edit: true }); this.afterMove(active); };
    const m = this.area();
    // panels dock around the views area; views stay in it (or float, or pop out)
    const places = isView(active)
      ? [{ label: 'Views area', cur: cur === 'doc', run: go({ type: 'doc' }) }]
      : [
        { label: 'Dock left', cur: cur === 'left', run: go({ type: 'dock', side: 'left' }) },
        { label: 'Dock right', cur: cur === 'right', run: go({ type: 'dock', side: 'right' }) },
        { label: 'Dock bottom', cur: cur === 'bottom', run: go({ type: 'dock', side: 'bottom' }) },
        { label: 'Dock bottom full width', cur: cur === 'bottom-full', run: go({ type: 'dock', side: 'bottom', full: true }) },
      ];
    this.menu(anchor, [
      ...places,
      { label: 'Float', cur: cur === 'float', run: go({ type: 'float', x: Math.max(0, m.w / 2 - 160), y: 40 }) },
      { label: cur === 'pop' ? 'Dock back' : 'Pop out', cur: false, run: () => { const at = M.locate(this.L, fid); if (cur !== 'pop') this.popFrame(fid); else if (at) this.dockBack(at.c.id); } },
      '-' as const,
      { label: 'Reset layout', run: () => this.reset() },
    ].map((it: LayoutMenuItem) => ((it as { cur?: boolean }).cur ? { ...(it as Exclude<LayoutMenuItem, '-'>), run: () => {} } : it)), 'lm-pos');
  }

  tabList(fid: string, anchor: HTMLElement) {
    const f = this.L.frames[fid];
    if (!f) return;
    this.menu(anchor, f.tabs.map((it) => ({ label: this.label(it), check: it === f.active, run: () => this.activateItem(it) })), 'lm-tabs');
  }

  tabMenu(item: string, e: MouseEvent) {
    const fid = M.frameOf(this.L, item);
    if (!fid) return;
    const popped = !!this.popOf(item);
    const pop = () => this.L.pops.find((p) => p.lines.some((l) => l.frames.includes(fid)));
    const items: MenuItem[] = [
      popped ? { label: 'Dock back', run: () => { const p = pop(); if (p) this.dockBack(p.id); } } : { label: 'Open in new window', run: () => this.popFrame(fid, [item]) },
      { label: 'Float', run: () => { this.commit(M.move(this.L, [item], item, { type: 'float', x: 60, y: 40 }), { edit: true }); this.afterMove(item); } },
      { label: 'Close', run: () => this.close(item) },
    ];
    if (isView(item)) items.push({ label: 'Close other views', run: () => this.shell.closeInactive() }, '-', { label: 'Tile views', key: keyNow('WT'), run: () => this.tile() }, { label: 'Tab views', key: keyNow('TW'), run: () => this.tabs() });
    this.shell.menu(e.clientX, e.clientY, items);
  }

  afterMove(item: string) { if (isView(item)) this.shell.activateView(viewId(item)); }

  onKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && this.drag) {
      e.preventDefault();
      e.stopPropagation();
      cancelDrag(this);
    }
  }
}
