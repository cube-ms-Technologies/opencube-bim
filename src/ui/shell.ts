// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The application shell: views and tabs, selection, tools, Tool Options, keyboard,
// inline editors, context menu and status bar.
import { app } from '../ctx.js';
import { SETTINGS_RECORDS, SETTINGS_REST } from '../model/doc.js';
import { toolReason } from '../kernel/permissions.js';
import { viewKinds, legendKinds, tools as toolKinds, editors, nested, contextMenus, idleTool } from '../kernel/api.js';
import { settleEdit } from '../model/settle.js';
import * as G from '../core/geom.js';
import { fmtLen, parseLen, lengthProblem, setUnits } from '../core/units.js';
import { SelectTool } from '../tools/select.js';
import { SketchTool, sketchKindOf, sketchEditsIn3d } from '../tools/sketch.js';
import { catLabel, catOf } from '../model/categories.js';
import { icon } from './icons.js';
import { ensurePlanForLevel } from '../model/ops.js';
import { normalizeSelection, topUnits, unitOf, selectedGroup, editingGroup } from '../model/groups.js';
import { LayoutManager } from './layout/manager.js';
import { HoverCard } from './hovercard.js';
import { SEL_TOGGLES, selOn, setSel } from './selectable.js';
import { viewMenuItems } from './viewLinks.js';
import { APP_NAME, showBrand, uiIcon, WIN_MAX, WIN_RESTORE } from './brand.js';
import { sideways } from './sideways.js';
import { esc } from './widgets.js';
import { shellKey } from './keys.js';
import type { ChangeEvent, Doc, LevelRec, ViewRec } from '../model/doc.js';
import type { Regen } from '../geometry/regen.js';
import type { Command } from '../kernel/commands.js';
import type { ToastKind } from '../plugin-api/app.js';
import type { PluginTool, ToolOption } from '../plugin-api/tools.js';
import type { Bbox, Tool } from '../tools/tool.js';
import type { DisplayList, SectionGeometry } from '../views/display.js';
import type { Walk } from '../views/walk.js';
import { keyNow, keysOf, keyTip } from './controls.js';
import { device, viewing } from './device.js';

// (the page's own elements: they are there from the start)
const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;

/** What a view hides or isolates for now (Hide / Isolate Temporarily): elements and classes. */
export interface TempVisibility { hideIds?: Set<string>; isoIds?: Set<string>; hideCats?: Set<string>; isoCats?: Set<string> }

/**
 * A view's controller as the shell and the window layout drive it (what views.registerKind's
 * controller(viewId) makes): the view it shows, its element, and what they ask of it. What only
 * some kinds have (plans and 3D views) is optional.
 */
export interface ViewController {
  /** The id of the view it shows. */
  readonly id: string;
  /** The kind of view: 'plan', 'section', '3d', 'schedule' or a plugin's kind (a sheet, say). */
  readonly kind: string;
  /** The view record it shows (undefined once that view is deleted). */
  readonly view: ViewRec | undefined;
  /** Its element, which the window layout places. */
  readonly el: HTMLElement;
  /** Where inline editors go, when not on the element itself. */
  readonly layer?: HTMLElement;
  /** What is under the pointer, and the snap found there. */
  hover?: unknown;
  snapInfo?: { p: readonly number[] } | null;
  /** The pointer, in the view's coordinates, while it is over the view. */
  cursor?: readonly number[] | null;
  /** What it hides or isolates for now. */
  temp?: TempVisibility | null;
  /** Walking through a 3D view (src/views/walk.js), while it does. */
  walk?: Walk | null;
  /** Asks for a redraw on the next frame (full: what does not follow the pointer too). */
  schedule(full?: boolean): void;
  resize?(): void;
  invalidate?(): void;
  activate?(): void;
  destroy?(): void;
  /** Its element moved to another window (a pop-out): it takes up that window's canvas. */
  rehost?(): void;
  /** What it draws: its items, the elements' items by id, and the box round it all (a plan's). */
  displayList?(): DisplayList | null | undefined;
  /** A 2D view (a plan, a section, a sheet): what it drew last, kept until it draws again; null makes it draw again from the records. */
  dl?: DisplayList | null;
  setTemp?(temp: TempVisibility | null): void;
  /** The step of a nudge with the arrow keys, in millimetres. */
  lengthIncrement?(): number;
  /** A 3D view: the storey of its working plane, and setting it. */
  drawLevelId?(): string | null | undefined;
  setDrawLevel?(levelId: string): void;
  /** A 3D view: the plan direction an arrow key nudges along, `inc` long. */
  nudgeVector?(key: string, inc: number): number[];
  /** A point in the view's coordinates, in pixels from its top-left corner. */
  toScreen?(p: readonly number[]): number[];
  /** A 3D view: where the pointer last was, in pixels from its top-left corner (not set before it first moves over the view). */
  lastSx?: number;
  lastSy?: number;
  /** A drawing's size in CSS pixels (plans, sections and 3D views). */
  readonly W?: number;
  readonly H?: number;
  /** Zooms to show all it draws (a 3D view: these elements, where given). */
  zoomToFit?(ids?: ReadonlySet<string> | null): void;
  /** Zooms by f about a point, in pixels from its top-left corner (plans and sections). */
  zoomAt?(sx: number, sy: number, f: number): void;
  /** A 3D view: zooms by f about a point, in pixels from its top-left corner. */
  zoom?(f: number, sx: number, sy: number): void;
  /** Zooms to show a box in plan, with a margin round it (a share of its size). */
  zoomToBounds?(b: Bbox | null | undefined, margin?: number): void;
  /** A section's or an elevation's line in plan. */
  geometry?(): SectionGeometry | null;
}

/** An entry of a menu: an item, a heading, or '-' for a separator. */
export type MenuItem =
  | '-'
  | { head: string; label?: undefined; key?: undefined; disabled?: undefined; run?: undefined }
  | { label: string; key?: string; disabled?: boolean | null; head?: undefined; run?(): unknown };

/** How an inline editor behaves: several lines, the text not selected at first, a length, and whether leaving it keeps what was typed. */
export interface InlineEditOptions { multiline?: boolean; noSelect?: boolean; length?: boolean; commitOnBlur?: boolean }

/** A tool as setTool checks it: what the plugin API says of a tool, and the class it makes elements of (src/kernel/permissions.js). */
type CheckedTool = PluginTool & { creates?: string; cat?: string };

export class Shell {
  /** The open views' controllers, by view id. */
  declare controllers: Map<string, ViewController>;
  declare coords: HTMLElement;
  declare host: HTMLElement;
  declare hoverCard: HoverCard;
  /** The characters of a shortcut typed so far, and when they are forgotten. */
  declare keyBuf: string;
  declare keyTimer: number;
  /** The last command that started a tool (Repeat, Enter). */
  declare lastCommand: string | null;
  /** The command that started the running tool, or null. */
  declare lastToolCmd: string | null | undefined;
  /** What opened the menu from the keyboard, to give the focus back to. */
  declare menuOpener?: HTMLElement | null;
  declare optionsbar: HTMLElement;
  /** The open views' ids, the last used last. */
  declare order: string[];
  /** The command being run (src/kernel/commands.js): the tool it starts remembers it. */
  declare pendingCommand?: string | null;
  declare prompt: HTMLElement;
  declare right: HTMLSpanElement;
  declare searchHits?: Command[];
  declare selCount: HTMLSpanElement;
  declare selToggles: HTMLSpanElement;
  declare startPage: HTMLElement;
  // (declared for the type check; set in the constructor and when a view takes the focus)
  declare win: LayoutManager;
  declare activeView: ViewController | null;
  /** The project plugins were last told of (docattach). */
  declare told: Doc | null | undefined;
  /** Stop following the attached project's changes and permissions. */
  declare docOffs: (() => unknown)[] | undefined;
  constructor() {
    this.controllers = new Map();
    this.order = [];
    this.activeView = null;
    this.keyBuf = '';
    this.keyTimer = 0;
    this.lastCommand = null;
  }

  init() {
    this.host = $('view-host');
    this.startPage = $('start-page');
    this.optionsbar = $('optionsbar');
    this.prompt = $('status-prompt');
    this.coords = $('status-coords');
    // the right end of the status bar: what can be selected (src/ui/selectable.js), then how many are
    this.selToggles = document.createElement('span');
    this.selToggles.className = 'sel-toggles';
    this.selToggles.setAttribute('role', 'group');
    this.selToggles.setAttribute('aria-label', 'What can be selected');
    this.selCount = document.createElement('span');
    $('status-right').append(this.selToggles, this.selCount);
    this.right = this.selCount;
    this.renderSelToggles();
    // panels and views: docks, tabs, floating windows and pop-outs
    this.win = new LayoutManager(this);
    this.hoverCard = new HoverCard(); // quick properties of the element under the pointer
    window.addEventListener('resize', () => { for (const c of this.controllers.values()) c.resize?.(); this.fitOptions(); });
    document.addEventListener('keydown', (e) => this.onKey(e), true);
    document.addEventListener('pointerdown', (e) => { if (!(e.target as Element).closest?.('.menu')) this.closeMenus(); }, true);
    blockNativeMenu(document);
    // leaving with work that is in no file: its autosave is written, and the browser asks first
    window.addEventListener('beforeunload', (e) => {
      // (what is only looked at is as it was kept, unless it was edited before and is in no autosave)
      if (!app.doc?.dirty || (viewing() && !app.files?.autosavePending?.())) return;
      app.files?.autosaveNow?.();
      e.preventDefault();
      e.returnValue = '';
    });
    // a tab put away (another tab chosen, the window minimised) writes its autosave at once
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && app.files?.autosavePending?.()) app.files.autosaveNow(); });
    $('search').addEventListener('keydown', (e) => this.onSearchKey(e));
    $('search').addEventListener('input', () => this.showSearch());
    $('search').addEventListener('blur', () => setTimeout(() => {
      if (!document.activeElement?.closest('.menu')) this.closeMenus(); // (Down goes into its list)
    }, 150));
    // The shell: portal bar and project window header
    // (the edition's logo where it gives one, else the openCUBE mark where it names it; else the product's
    // name stands alone: showBrand in ui/brand.js)
    showBrand($('brand'));
    const proj = document.querySelector('.pb-proj b');
    if (proj) proj.textContent = APP_NAME;
    $('brand').removeAttribute('title'); // (its button says where it goes)
    // (its name starts with the words in it, as a screen reader's user may be told them)
    $('home-btn').setAttribute('aria-label', `${[...document.querySelectorAll('.pb-proj > *')].map((x) => x.textContent).join(' ')}: go to the start screen`);
    $('home-btn').onclick = () => app.commands.run('startScreen');
    $('search-ico').innerHTML = uiIcon('search', 18);
    $('info-btn').innerHTML = uiIcon('info', 17);
    $('info-btn').onclick = () => app.commands.run('projectInfo');
    $('win-max').innerHTML = WIN_MAX;
    $('win-max').onclick = () => this.toggleMax();
    $('dw-head').addEventListener('dblclick', (e) => { if (!(e.target as Element).closest('button')) this.toggleMax(); });
  }

  /** Maximise the project window over the portal bar, or restore it. */
  toggleMax() {
    const w = $('docwin');
    const max = w.classList.toggle('max');
    $('win-max').innerHTML = max ? WIN_RESTORE : WIN_MAX;
    $('win-max').title = max ? 'Restore' : 'Maximise';
    for (const c of this.controllers.values()) c.resize?.();
    this.fitOptions();
  }

  // ---------------------------------------------------------------- document lifecycle
  /** opts.fresh: opened from a file (new, open, a recent project, the demo), so it shows its Opening View.
   *  opts.again: the project that was open, shown again because another failed to show: plugins hear of it
   *  (docattach) only where they were told of the other. */
  attachDoc(doc: Doc, opts: { fresh?: boolean; noViews?: boolean; regen?: Regen; again?: boolean } = {}) {
    const layout = this.win.snapshot(); // the panels stay; this project's views come back if it was open before
    for (const id of [...this.controllers.keys()]) this.closeView(id, true);
    app.doc = doc;
    // a project opened in steps brings its geometry, already worked out (src/io/openProject.js)
    if (opts.regen?.doc === doc) app.regen.adopt(opts.regen);
    else { app.regen.doc = doc; app.regen.reset(); }
    doc.settle = (tx) => settleEdit(doc, app.regen, tx); // what follows an edit, inside it: what plugins bring (ops.settle), views that follow
    app.scene3d.objs.forEach((_: unknown, id: string) => { app.scene3d.drop(id); });
    app.scene3d.clearMaterials();
    app.selection = new Set();
    app.cams = new Map();
    setUnits(doc.settings.units || {});
    // (the attached project's alone: one shown again is not followed twice)
    for (const off of this.docOffs || []) off();
    this.docOffs = [doc.bus.on('change', (evt) => this.onDocChange(evt)), doc.bus.on('permissions', () => { app.props.refresh(); app.ribbon.refreshState(); }),
      // what follows an edit failed (doc.commit): the edit stands without it, and Undo takes it back
      doc.bus.on('unsettled', ({ name, reason }: { name: string; reason: string }) => this.toast(`What follows "${name}" (locked dimensions, views that follow it) could not be worked out, so the edit stands without it: ${reason}. Undo takes the edit back.`, 'warn'))];
    this.setTool(null);
    app.browser.refresh();
    app.props.refresh();
    this.updateTitle();
    if (!opts.again || this.told !== doc) { this.told = doc; app.bus.emit('docattach', doc); }
    this.win.attach(doc, layout, opts);
    if (!this.activeView) app.viewbar.refresh();
  }

  onDocChange(evt: ChangeEvent) {
    app.regen.invalidate(evt.changes);
    let viewsChanged = false, unitsChanged = false;
    for (const c of evt.changes) {
      if (c.coll === 'views') viewsChanged = true;
      if (c.coll === 'elements' && ((c.before || c.after)?.cat === 'level')) viewsChanged = true;
      if (c.coll === 'meta' && c.id === SETTINGS_RECORDS.units) unitsChanged = true;
      if (c.coll === 'meta' && c.id === SETTINGS_REST && c.before?.openingView !== c.after?.openingView) viewsChanged = true; // the Project Explorer marks the Opening View
      if (c.coll === 'types' || c.coll === 'materials') app.scene3d.clearMaterials();
    }
    if (unitsChanged) setUnits(app.doc.settings.units || {});
    // close tabs of deleted views
    for (const id of [...this.controllers.keys()]) if (!app.doc.view(id)) this.closeView(id, true);
    // prune selection
    const before = app.selection.size;
    for (const id of [...app.selection]) if (!app.doc.el(id) && !app.doc.view(id) && !String(id).includes(':')) app.selection.delete(id);
    for (const c of this.controllers.values()) c.invalidate?.();
    if (viewsChanged) { app.browser.refresh(); this.renderTabs(); }
    app.props.refresh();
    app.viewbar.refresh();
    this.updateTitle();
    if (before !== app.selection.size) this.onSelectionChanged();
    app.ribbon.refreshState();
    app.files?.scheduleAutosave?.();
    app.bus.emit('docchange', evt);
    if (evt.kind === 'undo' || evt.kind === 'redo') this.setPrompt(`${evt.kind === 'undo' ? 'Undid' : 'Redid'}: ${evt.name}${evt.skipped ? ` (${evt.skipped} records changed by others were kept)` : ''}`);
  }

  // Project window header (document window: badge, name, number, status, save state).
  updateTitle() {
    const info = app.doc?.info || {};
    const name = info.name || 'Untitled';
    const dirty = !!app.doc?.dirty;
    const v = this.activeView?.view;
    const title = $('title');
    // the extension and the file badge are those of the format Save writes (an IFC project file in the open edition)
    const fmt = app.files?.saveFormat?.();
    const ext = fmt?.ext || '';
    title.innerHTML = `${esc(name)}<span class="dw-ext">${esc(ext)}</span>`;
    const badge = document.querySelector('#file-btn .dw-badge');
    if (badge && fmt?.badge && badge.textContent !== fmt.badge) badge.textContent = fmt.badge;
    // the project number is in Project Details (and this tooltip), not beside the name
    title.title = `${name}${ext}${info.number && info.number !== 'Project Number' ? ` (project ${info.number})` : ''}`;
    const ver = $('dw-ver');
    const saved = app.files?.savedName;
    ver.textContent = dirty ? 'Unsaved changes' : saved ? `Saved to ${saved}` : 'No unsaved changes';
    ver.title = `Changes are kept in this browser as you work. Save${keyTip('Ctrl+S')} writes the project file.`;
    ver.classList.toggle('dirty', dirty);
    document.title = `${name}${dirty ? ' *' : ''}${v ? ` · ${viewTitle(v)}` : ''} · ${APP_NAME}`;
  }

  // ---------------------------------------------------------------- views
  viewTitle(v: ViewRec) { return viewTitle(v); }

  // what shows a view of each kind is registered: views.registerKind(kind, { controller(viewId) })
  createController(v: ViewRec): ViewController | null {
    const kind = viewKinds.get(v.kind);
    return kind?.controller?.(v.id) ?? null;
  }

  /** The controller of a view, made if it is not open yet (the layout places its element). */
  ensureController(id: string) {
    let c: ViewController | null | undefined = this.controllers.get(id);
    if (c) return c;
    const v = app.doc?.view(id);
    c = v && this.createController(v);
    if (!c) return null;
    this.controllers.set(id, c);
    this.order.push(id);
    return c;
  }

  openView(id: string) {
    if (!app.doc.view(id) || !this.ensureController(id)) return;
    this.order = this.order.filter((x) => x !== id);
    this.order.push(id);
    this.win.openView(id);
    this.activateView(id);
    this.win.popupOf(id)?.focus();
  }

  activateView(id: string) {
    const c = this.controllers.get(id);
    if (!c) return;
    const prev = this.activeView;
    if (this.activeView && this.activeView !== c) {
      this.activeView.el.classList.remove('focused');
      this.activeView.hover = null;
      this.activeView.schedule?.();
    }
    // the layout shows each frame's active tab; "focused" is the view tools and the keyboard act on
    this.activeView = c;
    app.presence?.set({ view: c?.id ?? null, editing: c?.id ?? null });
    if (prev !== c && c.view) app.bus.emit('viewactivate', viewTitle(c.view));
    c.el.classList.add('focused');
    this.win.viewActivated(id);
    c.activate?.();
    c.resize?.();
    c.invalidate?.();
    app.browser.setActive(id);
    app.viewbar.refresh();
    app.props.refresh();
    this.updateTitle();
    if (c.kind === 'plan') app.lastPlanLevel = c.view?.levelId; // 3D drawing starts on this level
    // placement tools only make sense in some views
    if (app.tool && app.tool.name !== 'select' && !app.tool.isSketch) {
      const k = c.kind;
      const keeps = (k === '3d' && app.tool.in3d) || (k === 'section' && app.tool.inSections);
      if (k !== 'plan' && !keeps && !['level', 'dline', 'text', 'dim', 'measure'].includes(app.tool.name)) this.setTool(null);
    }
    // a drawing tool carried from a plan into a 3D view keeps drawing on the plan's level;
    // carried into a plan, it takes up that plan's level
    if (app.tool?.drawsIn3d && prev !== c) {
      const lv = prev?.kind === 'plan' ? prev.view?.levelId : undefined;
      if (c.kind === '3d' && c.view && lv && app.doc.level(lv)) c.view.drawLevel = lv;
      app.tool.levelChanged?.(c);
      this.refreshOptions();
    }
    this.applyIsolateFrame();
  }

  closeView(id: string, silent = false) {
    const c = this.controllers.get(id);
    if (!c) return;
    c.destroy?.();
    c.el.remove();
    this.controllers.delete(id);
    this.order = this.order.filter((x) => x !== id);
    this.win.removeView(id);
    if (this.activeView === c) {
      this.activeView = null;
      // the tab that took its place, or another view on screen, or the last one used
      const shown = this.win.visibleViews();
      const next = shown.find((v) => this.controllers.has(v) && !this.win.isPopped(v)) || shown.find((v) => this.controllers.has(v)) || this.order[this.order.length - 1];
      if (next) this.activateView(next);
      else app.viewbar.refresh();
    }
    void silent;
  }

  closeInactive() { for (const id of [...this.controllers.keys()]) if (this.activeView?.id !== id) this.closeView(id); }

  cycleView(dir = 1) {
    if (this.order.length < 2) return;
    const tabsOrder = [...this.controllers.keys()];
    const i = tabsOrder.indexOf(this.activeView?.id as string);
    this.activateView(tabsOrder[(i + dir + tabsOrder.length) % tabsOrder.length]);
  }

  showStart(on: boolean) {
    this.startPage.classList.toggle('hidden', !on);
    if (on) app.files?.renderStart?.(this.startPage);
  }

  // tab labels follow view names
  renderTabs() { this.win.render(); }

  focusCanvas() { if (document.activeElement && document.activeElement !== document.body && (document.activeElement as HTMLElement).blur) (document.activeElement as HTMLElement).blur(); }

  // ---------------------------------------------------------------- selection
  // A member of a model group selects its whole group, unless opts.member (Tab reached the member).
  setSelection(ids: string[], opts?: { member?: boolean }) {
    ids = normalizeSelection(ids, opts);
    app.selection = new Set(ids.filter((id) => app.doc.el(id) || app.doc.view(id) || String(id).includes(':')));
    this.onSelectionChanged();
  }
  addToSelection(ids: string[], opts?: { member?: boolean }) { for (const id of normalizeSelection(ids, opts)) app.selection.add(id); this.onSelectionChanged(); }
  removeFromSelection(ids: string[], opts?: { member?: boolean }) { for (const id of normalizeSelection(ids, opts)) app.selection.delete(id); this.onSelectionChanged(); }

  onSelectionChanged() {
    app.props.refresh();
    app.ribbon.refreshContext();
    app.bus.emit('selection', app.selection);
    for (const c of this.controllers.values()) c.schedule?.(c.kind === '3d' || c.kind === 'section');
    const n = topUnits([...app.selection]).length; // a model group counts once
    this.right.innerHTML = n ? `<span class="sel-count" title="Selected elements">${n} selected</span>` : '';
    if (app.tool?.name === 'select') this.setPrompt(n ? `${n} selected. Drag to move, use grips, or pick an Edit tool. Esc clears.` : app.tool.prompt);
  }

  // The four switches of what a click or a window can select: pinned elements, linked models,
  // the background storey and imported PDFs, each lit while it can be selected.
  renderSelToggles() {
    const host = this.selToggles;
    if (!host) return;
    host.innerHTML = '';
    for (const t of SEL_TOGGLES) {
      const on = selOn(t.key);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `sel-tg${on ? ' on' : ''}`;
      b.setAttribute('aria-pressed', String(on));
      b.title = `${t.label}: ${on ? 'can be selected' : 'cannot be selected'} (click to change)`;
      b.innerHTML = `${icon(t.icon, 16)}${on ? '' : '<i class="sel-no"></i>'}`;
      b.onclick = () => setSel(t.key);
      host.append(b);
    }
  }

  selectAllInstances(scope: 'view' | 'project') {
    const id = [...app.selection][0];
    const el = app.doc.el(id);
    if (!el) return;
    let ids: string[] = [...app.doc.elements()].filter((e) => e.cat === el.cat && (el.typeId ? e.typeId === el.typeId : true)).map((e) => e.id);
    if (scope === 'view') {
      const dl = this.activeView?.displayList?.();
      const byId = dl?.byId;
      if (byId) ids = ids.filter((i) => byId.has(i));
    }
    this.setSelection(ids);
  }

  // ---------------------------------------------------------------- tools
  /** Start a registered tool: tools.register(id, { create(...args) }) in src/kernel/api.js. */
  startTool(id: string, ...args: unknown[]) {
    const kind = toolKinds.get(id);
    if (!kind) { console.warn('unknown tool', id); return null; }
    const tool = kind.create(...args);
    this.setTool(tool);
    return tool;
  }
  setTool(tool: PluginTool | Tool | null) {
    const why = tool && toolReason(app.doc, tool as CheckedTool);
    if (why) { this.toast(why, 'warn'); tool = null; }
    const old = app.tool;
    if (old && old !== tool) old.finish?.();
    // while a custom object is being edited, its editor is what "no tool" comes back to
    app.tool = (tool as Tool | null) || (idleTool() as Tool | null) || new SelectTool();
    if (this.activeView) { this.activeView.hover = null; this.activeView.snapInfo = null; }
    this.lastToolCmd = app.tool.name !== 'select' ? this.pendingCommand : null;
    app.tool.start?.();
    app.presence?.set({ tool: app.tool.name || null });
    if (app.tool.name !== 'select') { this.lastCommand = this.pendingCommand || this.lastCommand; }
    this.pendingCommand = null;
    this.refreshOptions();
    app.ribbon.refreshContext();
    app.props.refresh();
    if (!app.tool.prompt) this.setPrompt('');
    this.activeView?.schedule?.();
  }

  refreshRibbon() { app.ribbon.refreshContext(); }

  toolType(cat: string) {
    const id = app.toolTypes?.[cat];
    if (id && app.doc.type(id)) return id;
    return app.doc.defaultType(cat)?.id;
  }
  setToolType(cat: string, id: string) { app.toolTypes[cat] = id; app.props.refresh(); this.activeView?.schedule?.(); }

  // The running tool's options (Tool Options) are a panel at the right end of the ribbon,
  // under the contextual tab that names the tool; with nothing to set the panel is not there.
  refreshOptions() {
    const ob = this.optionsbar;
    ob.innerHTML = '';
    const tool = app.tool;
    const av = this.activeView;
    const grid = document.createElement('div');
    grid.className = 'ob-grid';
    sideways(grid);
    if (tool?.drawsIn3d && av?.kind === '3d') {
      // drawing in 3D: the storey of the working plane
      grid.appendChild(this.optionControl({ kind: 'select', label: 'Storey:', value: av.drawLevelId?.() || '', options: app.doc.levels().map((l: LevelRec) => [l.id, l.name]), onChange: (id) => av.setDrawLevel?.(id) }));
    }
    // Finish and Cancel stay out of here when the tool's ribbon tab already has them (its Mode panel)
    const modeOnRibbon = !!tool?.contextTab?.()?.panels?.some((p: { title: string }) => p.title === 'Mode');
    const items = (tool?.options?.() || []).filter((it: ToolOption) => !(modeOnRibbon && it.kind === 'button' && /\bob-(ok|cancel)\b/.test(it.cls || '')));
    for (const it of items) grid.appendChild(this.optionControl(it));
    if (!grid.childElementCount) return;
    const title = document.createElement('div');
    title.className = 'rpanel-title';
    title.textContent = 'Tool Options';
    ob.append(grid, title);
    this.fitOptions();
  }

  // in the ribbon's height while the window has room, otherwise on a line of their own under it
  fitOptions() {
    const ob = this.optionsbar;
    ob.classList.remove('ob-wrapped');
    if (document.body.classList.contains('ui-min')) return; // Minimal UI: always a thin strip of its own
    if (ob.childElementCount && ob.offsetTop > $('ribbon').offsetTop) ob.classList.add('ob-wrapped');
  }

  optionControl(it: ToolOption) {
    const wrap = document.createElement('label');
    if (it.kind === 'sep') { const s = document.createElement('span'); s.className = 'ob-sep'; return s; }
    if (it.kind === 'info') { wrap.textContent = it.label; wrap.style.color = 'var(--muted)'; return wrap; }
    if (it.kind === 'button') {
      const b = document.createElement('button');
      b.className = `ob-btn ${it.cls || ''}`;
      b.textContent = it.label;
      b.onclick = (e) => { e.preventDefault(); it.onClick(); };
      return b;
    }
    if (it.label) wrap.append(it.label);
    let input: HTMLSelectElement | HTMLInputElement;
    // a material choice: the material picker, with its search box (src/ui/dialogs.js)
    if (it.kind === 'select' && it.material && app.dialogs?.materialPicker) {
      wrap.append(app.dialogs.materialPicker(it.value as string, (v: string) => it.onChange(v), { skip: it.skip as Iterable<string> | undefined }));
      return wrap;
    }
    if (it.kind === 'select') {
      input = document.createElement('select');
      for (const [v, l] of it.options) { const o = document.createElement('option'); o.value = v as string; o.textContent = l; input.appendChild(o); }
      input.value = (it.value ?? '') as string;
      input.onchange = () => it.onChange(input.value);
    } else if (it.kind === 'check') {
      input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = !!it.value;
      input.onchange = () => it.onChange((input as HTMLInputElement).checked);
      wrap.prepend(input);
      return wrap;
    } else {
      input = document.createElement('input');
      input.type = 'text';
      input.value = it.kind === 'len' ? fmtLen(it.value) : (it.value ?? '') as string;
      const commit = () => {
        if (it.kind === 'len') { const v = parseLen(input.value); if (Number.isFinite(v)) { it.onChange(v); input.value = fmtLen(v); } else input.value = fmtLen(it.value); }
        else if (it.kind === 'num') { const v = parseFloat(input.value); if (Number.isFinite(v)) it.onChange(v); }
        else it.onChange(input.value);
      };
      input.onchange = commit;
      input.onkeydown = (e) => { if (e.key === 'Enter') { commit(); input.blur(); } e.stopPropagation(); };
    }
    wrap.appendChild(input);
    return wrap;
  }

  // ---------------------------------------------------------------- status
  setPrompt(t: string) { this.prompt.textContent = t || 'Ready'; }
  setCoords(p: readonly number[] | null | undefined, v?: { kind: string } | null) {
    if (!p) { this.coords.textContent = ''; return; }
    if (v?.kind === 'section') this.coords.textContent = `U ${fmtLen(p[0])}   Z ${fmtLen(p[1])}`;
    else this.coords.textContent = `X ${fmtLen(p[0])}   Y ${fmtLen(p[1])}`;
  }
  setHoverInfo(id: string | null, sub: number | null = null) {
    this.hoverCard?.hover(id, sub);
    if (!id || app.tool?.name !== 'select') return;
    const el = app.doc.el(id);
    const kind = nested.get(el?.cat); // an element that holds others (a linked model): it, or the one inside it
    if (kind && el) {
      const e = sub != null ? kind.inner?.(el, sub) : null;
      this.setPrompt(`${kind.noun} : ${kind.source?.(el) ?? ''}${e ? ` : ${e.label}${e.type ? ` : ${e.type}` : ''}` : ''}`);
    } else if (el) {
      const t = el.typeId ? app.doc.type(el.typeId) : null;
      this.setPrompt(`${catLabel(catOf(el) ?? el.cat, false)}${t ? ` : ${t.family} : ${t.name}` : el.name ? ` : ${el.name}` : ''}`);
    } else {
      const vw = app.doc.view(id);
      if (vw) this.setPrompt(`View: ${vw.name} (double-click to open)`);
    }
  }

  // Tab stepped to candidate i of n under the pointer: the status line says so
  tabPosition(i: number, n: number) { this.setPrompt(`${this.prompt.textContent} · ${i + 1} of ${n} under the pointer (Tab: next)`); }

  toast(msg: string, kind: ToastKind = '') {
    if (viewing() && !kind) return; // (the viewer says what matters there itself: src/ui/mobile/stage.js say)
    const t = document.createElement('div');
    t.className = `toast ${kind}`;
    t.setAttribute('role', kind ? 'alert' : 'status');
    t.textContent = msg;
    this.showToast(t);
  }
  /** Show a message, or show one again that something else was opened over, for a moment. */
  showToast(t: HTMLElement) {
    document.body.appendChild(t);
    const err = t.matches('.err'), bad = err || t.matches('.warn');
    // (a phone has it over the thing it is about, and nothing else says it there: long enough to be read)
    setTimeout(() => t.remove(), Math.max(err ? 4200 : 2800, bad && device() !== 'computer' ? 2600 + (t.textContent?.length ?? 0) * 40 : 0));
  }

  // Inline editor at a screen point inside the active view.
  inlineEdit(sx: number, sy: number, value: string, onCommit: (mm: number) => void, opts: InlineEditOptions & { length: true }): void;
  inlineEdit(sx: number, sy: number, value: string, onCommit: (text: string) => void, opts?: InlineEditOptions): void;
  inlineEdit(sx: number, sy: number, value: string, onCommit: ((mm: number) => void) | ((text: string) => void), opts: InlineEditOptions = {}) {
    const v = this.activeView;
    if (!v) return;
    const inp = document.createElement(opts.multiline ? 'textarea' : 'input');
    inp.className = 'inline-edit';
    if (opts.multiline) { inp.style.height = '60px'; inp.style.width = '220px'; }
    inp.value = value;
    inp.style.left = `${Math.max(4, sx - 46)}px`;
    inp.style.top = `${Math.max(4, sy - 11)}px`;
    (v.layer || v.el).appendChild(inp);
    const focus = () => {
      inp.focus();
      if (opts.noSelect) inp.setSelectionRange?.(inp.value.length, inp.value.length);
      else inp.select?.();
    };
    focus();
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      const val = inp.value;
      inp.remove();
      if (!ok) return;
      if (opts.length) {
        const mm = parseLen(val);
        if (!Number.isFinite(mm)) { this.toast(lengthProblem(val) || `"${val}" is not a length.`, 'err'); return; }
        (onCommit as (mm: number) => void)(mm); // (opts.length: the overload that takes millimetres)
      } else (onCommit as (text: string) => void)(val);
      v.schedule?.(true);
    };
    (inp as HTMLElement).addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && !(opts.multiline && e.shiftKey)) { e.preventDefault(); finish(true); }
      else if (e.key === 'Escape') finish(false);
    });
    // A pointer press that opened the editor moves focus afterwards; refocus once, then
    // treat later blurs as "done".
    let armed = false;
    setTimeout(() => { if (!done) { focus(); armed = true; } }, 0);
    inp.addEventListener('blur', () => { if (armed) finish(opts.commitOnBlur ?? !!opts.multiline); });
  }

  // ---------------------------------------------------------------- double click
  editElement(id: string, v: ViewController, e: { sx: number; sy: number }) {
    const doc: Doc = app.doc;
    const view = doc.view(id);
    if (view) { this.openView(id); return; }
    const el = doc.el(id);
    if (!el) return;
    // a model group (or any of its members) opens Edit Group
    const unit = unitOf(id);
    if (doc.el(unit)?.cat === 'group') { this.setSelection([unit]); app.commands.run('editGroup'); return; }
    // what the element's class registered for Edit comes first (ops.onEdit in src/kernel/api.js)
    for (const fn of editors.of(el.cat)) if (fn(el, { view: v, event: e })) return;
    const sketchKinds: { [cat: string]: string } = { region: 'region' };
    if (sketchKinds[el.cat] && v.kind === 'plan') { this.setTool(new SketchTool(sketchKinds[el.cat], id)); return; }
    if (el.cat === 'region' && el.viewId === v.id) { this.setTool(new SketchTool('region', id)); return; }
    // from 3D, a sketched element is edited in the plan of its level
    const ownLevel = el.levelId || el.baseLevel;
    if (sketchKinds[el.cat] && v.kind === '3d' && ownLevel) {
      const pv = ensurePlanForLevel(ownLevel);
      if (pv) { this.openView(pv.id); this.setSelection([id]); this.setTool(new SketchTool(sketchKinds[el.cat], id)); return; }
    }
    // the sketch kinds that say they edit this element (a mass's, say)
    // open in a plan, and in 3D unless the kind is edited in the plan of its storey
    const sk = sketchKindOf(el);
    if (sk && (v.kind === 'plan' || (v.kind === '3d' && sketchEditsIn3d(el)))) { this.setTool(new SketchTool(sk, id)); return; }
    if (sk && v.kind === '3d' && ownLevel) {
      const pv = ensurePlanForLevel(ownLevel);
      if (pv) { this.openView(pv.id); this.setSelection([id]); this.setTool(new SketchTool(sk, id)); return; }
    }
    if (el.cat === 'text') { this.inlineEdit(e.sx, e.sy, el.text ?? '', (t) => doc.run('Edit Text', () => doc.setEl(id, { text: t })), { multiline: true }); return; }
    if (el.cat === 'grid' || el.cat === 'level') { this.inlineEdit(e.sx, e.sy, el.name ?? '', (t) => t && doc.run('Rename', () => doc.setEl(id, { name: t }))); return; }
    if (el.cat === 'room') { this.inlineEdit(e.sx, e.sy, el.name || '', (t) => doc.run('Rename Room', () => doc.setEl(id, { name: t }))); return; }
    if (el.cat === 'level' && v.kind === 'section') { const pv = ensurePlanForLevel(id); if (pv) this.openView(pv.id); return; }
    // a library object opens in the Object Editor; anything else with a type edits the type
    if (el.typeId && doc.type(el.typeId)?.familyId) { this.setSelection([id]); app.commands.run('editFamily'); return; }
    if (el.typeId) { app.dialogs.typeProperties(el.typeId, { assignTo: [id] }); return; }
    this.setSelection([id]);
    this.win.show('properties');
  }

  // ---------------------------------------------------------------- menus
  closeMenus() {
    if (this.win) this.win.closeMenus(); else $('menus').innerHTML = '';
    // (a menu opened from the keyboard gives the focus back to what opened it)
    const back = this.menuOpener;
    this.menuOpener = null;
    if (back?.isConnected) { try { back.focus({ preventScroll: true }); } catch { /* gone */ } }
  }

  menu(x: number, y: number, items: readonly MenuItem[], cls = '') {
    const opener = document.activeElement;
    const m = document.createElement('div');
    m.className = `menu ${cls}`;
    m.setAttribute('role', 'menu');
    // its name: its heading, or the button that opened it, or what it is
    const head = items.find((it) => it !== '-' && it.head);
    const by = opener instanceof HTMLElement && opener !== document.body
      ? (opener.getAttribute('aria-label') || opener.title || opener.textContent || '').trim() : '';
    m.setAttribute('aria-label', (head !== '-' && head?.head) || by.split(':')[0].slice(0, 60) || 'Context menu');
    for (const it of items) {
      if (it === '-') { const s = document.createElement('div'); s.className = 'msep'; m.appendChild(s); continue; }
      if (it.head) { const h = document.createElement('div'); h.className = 'mhead'; h.textContent = it.head; m.appendChild(h); continue; }
      const d = document.createElement('div');
      d.className = `mi${it.disabled ? ' disabled' : ''}`;
      d.setAttribute('role', 'menuitem');
      d.tabIndex = -1;
      if (it.disabled) d.setAttribute('aria-disabled', 'true');
      d.innerHTML = `<span>${esc(it.label)}</span>${it.key ? `<kbd>${esc(it.key)}</kbd>` : ''}`;
      if (!it.disabled) d.onclick = () => { this.closeMenus(); it.run?.(); };
      m.appendChild(d);
    }
    return this.openMenu(m, x, y);
  }

  /** Opens a menu made of [role=menuitem] elements, its top left corner at x, y where there is room. */
  openMenu(m: HTMLElement, x: number, y: number): HTMLElement {
    const opener = document.activeElement;
    // (not the command search, which is still being typed in as its list shows)
    const fromKeyboard = opener?.id !== 'search'
      && (() => { try { return !!opener?.matches?.(':focus-visible') && opener !== document.body; } catch { return false; } })();
    this.closeMenus();
    // the menu opens as the right button goes down; the browser's own menu event comes as it goes
    // up, on this menu: never let the browser's menu cover it
    m.addEventListener('contextmenu', (e) => e.preventDefault());
    // the keyboard: the arrows, Home and End move between the items, Enter or Space runs one, Tab leaves
    // (Escape closes it: onKey); opened from the keyboard, the first item takes the focus
    const live = () => [...m.querySelectorAll<HTMLElement>(':is([role=menuitem], [role=menuitemradio]):not([aria-disabled=true])')];
    m.addEventListener('keydown', (e) => {
      const list = live();
      if (!list.length) return;
      const i = list.indexOf(m.ownerDocument.activeElement as HTMLElement);
      const go = (j: number) => { e.preventDefault(); e.stopPropagation(); list[(j + list.length) % list.length].focus(); };
      if (e.key === 'ArrowDown') go(i + 1);
      else if (e.key === 'ArrowUp') go(i < 0 ? list.length - 1 : i - 1);
      else if (e.key === 'Home') go(0);
      else if (e.key === 'End') go(list.length - 1);
      else if ((e.key === 'Enter' || e.key === ' ') && i >= 0) { e.preventDefault(); e.stopPropagation(); list[i].click(); }
      else if (e.key === 'Tab') this.closeMenus();
    });
    // menus open in the window that was clicked (the main window or a popped-out view)
    const root = this.win?.menuRoot() || $('menus');
    root.appendChild(m);
    const w = root.ownerDocument.defaultView || window;
    const r = m.getBoundingClientRect();
    m.style.left = `${Math.min(x, w.innerWidth - r.width - 6)}px`;
    m.style.top = `${Math.min(y, w.innerHeight - r.height - 6)}px`;
    this.menuOpener = fromKeyboard ? opener as HTMLElement | null : null;
    if (fromKeyboard) setTimeout(() => live()[0]?.focus(), 0);
    return m;
  }

  contextMenu(e: MouseEvent, v: ViewController | null | undefined) {
    if (viewing()) return; // (it is made of edits)
    const sel = [...app.selection];
    const group = selectedGroup(sel); // a model group is selected as one
    const one = sel.length === 1 ? app.doc.el(sel[0]) : group ? app.doc.el(group) : null;
    const cmd = (id: string) => () => app.commands.run(id);
    // walking (src/views/walk.js): what the selection can have done to it without drawing, the
    // walk's own choices, and Show All Again whenever something is hidden for now
    const walk = v?.walk || null;
    const tempOn = !!v?.temp && Object.values(v.temp).some((x) => x?.size);
    const items: MenuItem[] = walk ? [] : [
      { label: 'Cancel', run: () => this.escape() },
      { label: `Repeat [${this.lastCommandLabel()}]`, disabled: !this.lastCommand, run: () => this.lastCommand && app.commands.run(this.lastCommand) },
      '-',
    ];
    if (walk) {
      items.push({ head: 'Walk' },
        { label: walk.third ? 'First Person' : 'Third Person', key: 'V', run: () => walk.setThird(!walk.third) },
        { label: 'Exit Walk', key: 'Esc', run: () => walk.stop() },
        '-');
    }
    if (sel.length) {
      items.push(
        ...(sel.length > 1 ? [{ label: 'Filter Selection...', key: 'SF', run: cmd('filterSelection') }] : []),
        { label: 'Select Same Type: in This View', disabled: !one, run: () => this.selectAllInstances('view') },
        { label: 'Select Same Type: in Project', disabled: !one, run: () => this.selectAllInstances('project') },
        ...(walk ? [] : [{ label: 'Create Same Type', disabled: !one, key: 'CS', run: cmd('createSimilar') }]),
        { label: 'Create Group', key: 'GP', run: cmd('createGroup') },
        ...(group ? [{ label: 'Edit Group', key: 'EG', run: cmd('editGroup') }, { label: 'Ungroup', key: 'UG', run: cmd('ungroup') }] : []),
        '-',
        { label: 'Hide in This View: Elements', key: 'EH', run: cmd('hideElements') },
        { label: 'Hide in This View: Layer', key: 'VH', run: cmd('hideCategory') },
        { label: 'Isolate Temporarily: Elements', key: 'HI', run: cmd('isolateElements') },
        { label: 'Hide Temporarily: Elements', key: 'HH', run: cmd('tempHideElements') },
        ...(walk ? [
          { label: 'Isolate Temporarily: Layer', key: 'IC', run: cmd('isolateCategory') },
          { label: 'Hide Temporarily: Layer', key: 'HC', run: cmd('tempHideCategory') },
          ...(tempOn ? [{ label: 'Show All Again', key: 'HR', run: cmd('resetTemp') }] : []),
        ] : []),
        '-',
        { label: 'Graphic Override: Element...', key: 'EOD', run: cmd('overrideElement') },
        { label: 'Graphic Override: Layer...', key: 'VOG', run: cmd('overrideCategory') },
        { label: 'Graphic Override: Filter...', run: cmd('overrideFilter') },
        '-',
        { label: one?.pinned ? 'Unpin' : 'Pin', run: cmd(one?.pinned ? 'unpin' : 'pin') },
        { label: 'Delete', key: 'DE', run: cmd('delete') },
        '-',
        { label: 'Type Settings', disabled: !one?.typeId || one.cat === 'group', run: () => { if (one?.typeId) app.dialogs.typeProperties(one.typeId); } },
      );
    } else {
      items.push(
        ...(walk ? [] : [{ label: 'Zoom To Fit', key: 'ZF', run: cmd('zoomFit') }, { label: 'Zoom Out (2x)', key: 'ZO', run: cmd('zoomOut') }]),
        { label: 'Show All Again', key: 'HR', disabled: walk && !tempOn, run: cmd('resetTemp') },
        '-',
        { label: 'View Properties', key: 'VP', run: () => app.props.refresh() },
        { label: 'Graphic Settings...', key: 'VV', run: cmd('vg') },
        ...viewMenuItems(v), // Temporary Settings (src/ui/viewLinks.js)
      );
    }
    if (editingGroup()) items.push('-', { label: 'Finish Group', run: cmd('finishGroup') }, { label: 'Cancel Group', run: cmd('cancelGroup') });
    // what is added to the menu (contextMenu.add in src/kernel/api.js): Walk from Here in a plan, and what plugins add
    for (const add of contextMenus.all()) { const more = add({ view: v, event: e, selection: sel }); if (more?.length) items.push(...more as MenuItem[]); } // ('-' the only text: a separator)
    items.push('-', { label: 'Properties', run: () => { return this.win.show('properties'); } });
    this.menu(e.clientX, e.clientY, items.map((it) => (typeof it === 'object' && it.key ? { ...it, key: keyNow(it.key) } : it)));
    void v;
  }

  lastCommandLabel() { return this.lastCommand ? app.commands.get(this.lastCommand)?.label || this.lastCommand : 'none'; }

  escape() {
    if (app.tool?.escape?.()) { this.activeView?.schedule?.(); return; }
    if (app.tool?.isSketch) return;
    if (app.tool?.name !== 'select') this.setTool(null);
    else if (app.selection.size) this.setSelection([]);
  }

  // ---------------------------------------------------------------- keyboard
  /** A key pressed in the window: src/ui/keys.ts. */
  onKey(e: KeyboardEvent) { shellKey(this, e); }

  // One more character of a shortcut; runs the command once the characters typed name one (and
  // `allow` lets it, when given).
  shortcutKey(k: string, allow: ((id: string) => unknown) | null = null) {
    clearTimeout(this.keyTimer);
    this.keyBuf = (this.keyBuf + k.toUpperCase()).slice(-3);
    const sc = app.commands.shortcutMap(['pairs']);
    if (allow) for (const [s, id] of [...sc]) if (!allow(id)) sc.delete(s);
    const hit = [this.keyBuf, this.keyBuf.slice(-2)].find((b) => b.length >= 2 && sc.has(b));
    const id = hit && sc.get(hit);
    if (id) {
      this.keyBuf = '';
      app.commands.run(id);
      return;
    }
    // two letters stay only while they can still become a three-letter shortcut
    const two = this.keyBuf.slice(-2);
    this.keyBuf = two.length === 2 && [...sc.keys()].some((s) => s.length === 3 && s.startsWith(two)) ? two : this.keyBuf.slice(-1);
    this.setPrompt(`Shortcut: ${this.keyBuf}_`);
    this.keyTimer = setTimeout(() => { this.keyBuf = ''; }, 2000);
  }

  // ---------------------------------------------------------------- command search
  showSearch() {
    const q = $<HTMLInputElement>('search').value.trim().toLowerCase();
    if (!q) { this.closeMenus(); return; }
    const hits: Command[] = app.commands.search(q).slice(0, 12);
    const r = $('search').getBoundingClientRect();
    this.searchHits = hits;
    this.menu(r.left, r.bottom + 2, hits.length ? hits.map((c) => ({ label: c.label, key: keysOf(c.id)[0], run: () => { $<HTMLInputElement>('search').value = ''; app.commands.run(c.id); } })) : [{ label: 'No matching command', disabled: true }]);
  }
  onSearchKey(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.key === 'Enter' && this.searchHits?.length) { const c = this.searchHits[0]; $<HTMLInputElement>('search').value = ''; this.closeMenus(); $('search').blur(); app.commands.run(c.id); }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      document.querySelector<HTMLElement>('.menu [role=menuitem]:not([aria-disabled=true])')?.focus();
    }
    if (e.key === 'Escape') { $<HTMLInputElement>('search').value = ''; this.closeMenus(); $('search').blur(); }
  }

  // ---------------------------------------------------------------- temporary hide/isolate
  setTemp(temp: TempVisibility | null) {
    const v = this.activeView;
    if (!v) return;
    if (v.setTemp) v.setTemp(temp); else { v.temp = temp; v.invalidate?.(); }
    this.applyIsolateFrame();
    app.viewbar.refresh();
  }

  applyIsolateFrame() {
    const v = this.activeView;
    if (!v) return;
    v.el.querySelector('.isolate-frame')?.remove();
    if (v.temp) {
      const f = document.createElement('div');
      f.className = 'isolate-frame';
      f.innerHTML = '<span>Hidden / Isolated Temporarily</span>';
      v.el.appendChild(f);
    }
  }
}

export function viewTitle(v: ViewRec): string {
  if (v.callout) return `Detail View: ${v.name}`;
  if (v.kind === 'drafting') return `2D View: ${v.name}`;
  if (v.kind === 'legend') return `Legend: ${v.name}`;
  if (v.kind === 'plan') return `${({ structural: 'Structural Plan', ceiling: 'Ceiling Plan', mechanical: 'Mechanical Plan', plumbing: 'Plumbing Plan', electrical: 'Electrical Plan', site: 'Site Plan' } as { [sub: string]: string })[v.sub ?? ''] || 'Floor Plan'}: ${v.name}`;
  if (v.kind === '3d') return `3D View: ${v.name}`;
  if (v.kind === 'section') return `${v.elevation ? 'Elevation' : 'Section'}: ${v.name}`;
  if (v.kind === 'schedule') return `Schedule: ${v.name}`;
  return viewKinds.get(v.kind)?.title?.(v) ?? v.name; // (a plugin's kind of view)
}

export function viewIcon(v: ViewRec) {
  if (v.callout) return 'detailview';
  if (v.kind === 'drafting') return 'draftview';
  if (v.kind === 'legend') return legendKinds.get(v.content || '')?.icon || 'legend';
  if (v.kind === 'plan') return v.sub === 'structural' ? 'splan' : v.sub === 'ceiling' ? 'rcp' : 'planview';
  if (v.kind === '3d') return 'view3d';
  if (v.kind === 'section') return v.elevation ? 'elevation' : 'section';
  if (v.kind === 'schedule') return 'schedule';
  return viewKinds.get(v.kind)?.icon?.(v) || 'planview';
}

/**
 * No browser context menu over the app (the views, panels, ribbon and the app's own menus): a
 * right click there is the app's. Text fields, links and images keep it (copy, paste, save image).
 * For the main page and every popped-out window.
 */
export function blockNativeMenu(doc: Document) {
  doc.addEventListener('contextmenu', (e) => {
    if ((e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable="true"], a[href], img')) return;
    e.preventDefault();
  }, true);
}

export { esc }; // (the app's one escape is src/ui/widgets.ts's)
void G;
