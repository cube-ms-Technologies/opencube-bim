// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Ribbon: the mode dropdown, the tabs of that mode (src/ui/modes.js) with Views and Edit in every
// mode, their panels of commands, and the contextual "Selected: ..." and "Placing: ..." tabs.
// Minimal UI (kept in this browser) puts it all on one slim row: a button naming the mode and tab
// that lists every mode and tab, then the tab's tools as small icons; the running tool's options
// sit in a thin strip under the row.
// The tool palette puts the tab's tools in a strip down the left instead, where they stay while the
// row above has Edit's tools, or the selection's or the running tool's. All three draw the same tabs.
import { app, shell } from '../ctx.js';
import { ribbonTabs, ribbonPanels, ribbonContextual, ribbonQuick, settingsDialogs, categories, selectedKind } from '../kernel/api.js';
import { icon } from './icons.js';
import { catLabel, catOf } from '../model/categories.js';
import { esc, whenResized } from './widgets.js';
import { topUnits, lockedMembers } from '../model/groups.js';
import { groupEditContext } from './groups.js';
import { MODES, COMMON_TABS, DEFAULT_MODE } from './modes.js';
import { historyArrow, refreshHistoryArrows } from './undoHistory.js';
import type { ContextualPanels, RibbonItem, RibbonPanel, RibbonTab } from '../plugin-api/commands.js';
import type { Doc, ElementRecord, TypeRecord } from '../plugin-api/declared.js';
import { commands, type Command } from '../kernel/commands.js';
import { entryIn } from '../core/lists.js';
import { keysOf, keyTip } from './controls.js';

/** A button the ribbon makes itself, on a tool's or a selection's tab: it runs a function rather than a command. */
export interface RibbonButton {
  readonly id?: string;
  readonly label: string;
  readonly icon?: string;
  run(): unknown;
  /** A large button. */
  readonly big?: boolean;
  /** A toggle that is on (a draw mode): it stays lit. */
  readonly on?: boolean;
  /** (it is not a split button) */
  readonly split?: undefined;
}
/** A split button: the top runs the first item, its arrow lists them all (command ids, or buttons of the ribbon's own). */
export interface SplitButton { readonly split: readonly (string | RibbonButton)[]; readonly labels?: readonly string[]; readonly title?: string }
/** One button of a panel: a command id, a button of the ribbon's own, or a split button. */
export type ButtonSpec = string | RibbonButton | SplitButton;
/** An item of a panel as the ribbon draws it: a button (large), or a stack of them (small). */
export type PanelItem = ButtonSpec | readonly ButtonSpec[];
/** A panel of a tab: [title, items]. */
export type PanelTuple = [title: string, items: PanelItem[]];
/** A panel as the contextual tab holds it: context, one the selection's kind adds (ribbon.addContextual). */
export interface ContextPanel { readonly title: string; readonly items: readonly PanelItem[]; readonly context?: boolean }
/** A panel of the contextual tab: [title, items], or { title, items, context }. */
export type Panel = PanelTuple | ContextPanel;
/** The contextual tab, the running tool's (its contextTab) or the selection's: its title and its panels. */
export interface RibbonContext { readonly title: string; readonly panels: readonly Panel[] }
/** What is selected, as the contextual tab reads it: an element, or for a view or a kind of selection with a tab of its own, its class or kind (and that tab's title). */
type Selected = ElementRecord | { readonly cat: string; readonly title?: string };
/** A button as button() draws it: a command, or one of the ribbon's own (Glazed Facade; a tool's or a selection's, its label as its id), which has no keys or tip. */
type DrawnButton = Command | (RibbonButton & { readonly id: string; readonly keys?: undefined; readonly tip?: undefined });
/** A button that runs a command: its data-cmd says which. */
type CommandButton = HTMLButtonElement & { readonly dataset: { readonly cmd: string } };

// [panel title, [items]] ; item = 'cmdId' (large) | ['cmdA','cmdB','cmdC'] (stack of small)
//   | { split: [...], labels: [...] } (a split button: the top runs the first, its arrow lists them all)
// Place Object and Custom Object, two buttons side by side, on Architecture and Structure
const OBJECTS = ['component', 'modelInPlace'];
// The ribbon's tabs (src/builtin.js registers them; TABS below is what is registered). They name the
// kernel's commands and those of the plugins every edition has. A plugin that an edition can be
// without brings its own panels and items, at their places among these (ribbon.addPanel and
// ribbon.addContextual with `at`): a null here keeps a place for one, so an edition's ribbon names
// no command it lacks. A command that is not there is left out.
export const BUILTIN_TABS: [id: string, label: string, panels: RibbonTab['panels']][] = [
  // Build
  ['architecture', 'Architecture', [
    ['Select', ['select']],
    ['Elements', ['wall', 'door', 'window', ['acolumn', 'column'], { split: ['roof', 'roofProfile', 'roofFace'], labels: ['Roof by Outline', 'Roof by Profile', 'Roof on Face'], title: 'Roof' }, 'ceiling', 'floor', ['curtainWall', 'wallTapered', 'edgeProfile']]],
    ['Objects', OBJECTS],
    ['Stairs & Ramps', ['railing', 'ramp', 'stair']],
    ['Rooms', ['room', ['roomSep']]],
    ['Openings', [['wallOpening', 'shaft']]],
    // the plane this view places and models on (plugins/datums/workPlane.js)
    ['Working Plane', ['workPlane', ['pickWorkPlane', 'showWorkPlane']]],
  ]],
  // concrete and steel together: elements and footings (an edition's plugins add more)
  ['structure', 'Structure', [
    ['Select', ['select']],
    // Beam Layout: parallel beams in a boundary, by a spacing rule (plugins/struct-framing/beamLayout.js)
    ['Elements', ['beam', 'beamLayout', 'wallStructural', 'wallTapered', 'column', 'sfloor', 'brace']],
    ['Objects', OBJECTS],
    ['Footings', ['isoFooting', 'wallFooting', 'slabFooting']],
    null, null, // (places for plugins' panels)
    ['Openings', [['shaft', 'wallOpening']]],
  ]],
  ['systems', 'MEP', [
    ['Select', ['select']],
    ['HVAC', ['duct', 'airTerminal']],
    ['Mechanical', ['mechEquip']],
    ['Piping', ['pipe', 'plumbFixture', 'sprinkler']],
    ['Electrical', ['cableTray', 'conduit', 'lightFixture', ['elecFixture', 'elecEquip']]],
  ]],
  ['site', 'Site & Civil', [
    ['Select', ['select']],
    ['Terrain', ['toposolid', ['topoPoints', 'importPoints', 'flatSite']]],
  ]],
  // what every discipline sets out from: storeys, grids, guides, and 3D lines and text
  ['setout', 'Grids', [
    ['Select', ['select']],
    ['Storeys & Grids', ['level', 'grid']],
    ['Guides', ['refplane', ['workPlane', 'pickWorkPlane', 'showWorkPlane']]],
    ['Lines & Text', [['modelLine', 'modelText']]],
  ]],
  // Conceptualize
  ['massing', 'Massing', [
    ['Select', ['select']],
    ['Site', [null, null, [null, 'massSettings']]],
    null, // (a place for a plugin's panel)
    ['Massing', ['building', 'mass', ['lineBuilding', 'editStack']]],
    ['Convert', [null, ['exportOBJ']]],
  ]],
  // Analyze
  ['environment', 'Environment', [
    ['Select', ['select']],
    ['Colour Fill', [['colourFills', 'colourFillLegend']]],
  ]],
  ['checks', 'Checks', [
    ['Select', ['select']],
    ['Model', ['warnings', ['selectById', 'measure']]],
  ]],
  ['insert', 'Link & Import', [
    ['Links', [null, 'linkCAD']],
    ['Import', ['importIFC']],
    ['PDF', ['importPdf', ['alignPdf', 'scalePdf']]],
    ['Library', ['loadFamily', 'familyEditor', ['importProfile', 'profiles']]],
    ['Samples', [null, ['openSample']]],
  ]],
  ['export', 'Export', [
    ['Model', ['exportIFC', ['exportOBJ']]],
    ['Drawings', ['exportPDF', null, [null, 'print']]],
    ['Data', [['exportSchedule']]],
  ]],
  // Documentation
  ['annotate', 'Drafting', [
    ['Dimensions', ['dim', ['spot', 'spotSlope', 'spotCoord'], ['measure']]],
    ['Lines & Hatch', ['dline', 'region', ['symbol2d', 'breakLine'], ['lineStyles', 'linePatterns']]],
    ['Text', ['text', ['textLeader', 'addLeader', 'removeLeaders']]],
    ['Tags', [null, null, null, null, 'riserNumber']],
    ['Keynotes', ['keynoteTag', ['freeKeynote', 'keynoteList', 'keynoteLegend']]],
    null, // (a place for a plugin's panel)
    ['Colour Fill', ['colourFillLegend', ['colourFills']]],
  ]],
  ['sheets', 'Issue', [
    ['Views', [null, [null, 'legend', 'draftingView']]],
    null, null, // (places for plugins' panels)
    ['Schedules', ['schedule', ['exportSchedule', 'scheduleTableStyle']]],
    null, // (a place for a plugin's panel)
    ['Issue', [null, [null, 'print'], ['exportPDF']]],
  ]],
  // in every mode
  ['view', 'Views', [
    ['Display', ['vg', 'viewFilters', ['thinLines', 'viewRange']]],
    // View Standards and Temporary Settings; Clip Zones and a plan's own clipping (src/ui/viewLinks.js)
    ['Standards', ['viewStandards', ['newViewStandard', 'applyViewStandard'], ['tempSettings', 'tempSettingsStd']]],
    ['Clipping', ['clipZone', ['drawViewClipping', 'clipViewsToZone']]],
    ['Navigate', ['walk']],
    ['New Views', ['view3d', 'section', 'elevation', null, ['newPlan', 'newStructPlan', 'newCeilingPlan'], [null, 'draftingView', 'legend'], ['duplicateView', 'duplicateDetailing', 'duplicatePart'], ['detachPart'], 'schedule']],
    ['Panels', ['panel.properties', 'panel.browser', ['panel.tree', 'panel.categories', 'panel.types'], ['panel.settings', 'resetLayout']]],
    ['Workspace', ['tileViews', ['tabViews', 'popOutView', 'closeInactive'], ['shortcuts', 'theme', 'minimalUI'], ['commandLine', 'overlays3d', 'toolNames']]],
  ]],
  // File & Settings
  ['manage', 'File', [
    ['File', ['new', 'open', 'save', ['saveAs', 'print'], [null, 'openSample']]],
    ['Project', ['projectInfo', 'openingView']],
    ['Help', [['shortcuts', 'theme', 'about']]],
  ]],
  ['settings', 'Settings', [
    ['Project', ['units', 'materials', 'projectInfo', 'openingView']],
    // the project's line styles and dash patterns, as large buttons where project standards are set
    ['Lines', ['lineStyles', 'linePatterns']],
    ['Graphics', [['viewFilters']]],
    ['Modelling', [['snapsSettings', 'profiles']]],
    ['Tidy Up', ['purge']],
  ]],
  ['modify', 'Edit', [
    ['Select', ['select']],
    ['Properties', [['typeProps', 'props']]],
    ['Clipboard', ['paste', ['copyClipboard', 'cutClipboard', 'matchType'], ['pasteSame', 'pasteLevels']]],
    ['Transform', [['align', 'offset', 'mirrorPick'], ['mirrorDraw', 'move', 'copy'], ['rotate', 'trim', 'trimSingle'], ['split', 'array', 'delete'], ['pin', 'unpin']]],
    ['Measure', [['measure', 'dim']]],
    ['Create', [['createGroup', 'createSimilar']]],
    null, // (a place for a plugin's panel)
    ['Show & Hide', [['hideElements', 'hideCategory', 'unhideAll'], ['isolateElements', 'tempHideElements', 'resetTemp'], ['overrideElement', 'overrideCategory', 'overrideFilter'], 'selectionBox']],
  ]],
];

// Extra commands on the contextual tab for a selected category, for the built-in classes (each kind's
// panels at their places from 0; a null keeps one for a plugin's panel, as in BUILTIN_TABS).
export const BUILTIN_CONTEXT: Record<string, (RibbonPanel | null)[]> = {
  clipZone: [['Clip Zone', [['clipViewsToZone', 'clipZone']]]], // src/ui/viewLinks.js
  wall:[['Mode', ['editProfile', ['resetProfile', 'flipWall']]], ['Wall', [['attachTop', 'detachTop', 'disallowJoin']]], ['Copy to Storeys', [['copyToLevels']]]],
  door: [['Flip', [['flipWall', 'flipHand']]], ['Mode', ['editFamily']]],
  window: [['Flip', [['flipWall']]], ['Mode', ['editFamily']]],
  floor: [['Mode', ['editBoundary']], ['Shape', ['slabShape', ['slabShapeReset']]], ['Edges', ['edgeProfile']], ['Copy to Storeys', [['copyToLevels']]]],
  roof: [['Mode', ['editBoundary']]],
  // facades, roofs by profile and on faces (the kinds their classes say: contextTab), edge profiles
  facade: [['Facade Grid', ['facadeGrid', ['facadeLineV', 'facadeLineH', 'facadeSegments'], ['facadePanels', 'facadeBars', 'facadeReset']]], ['Outline', ['editProfile', ['resetProfile']]], ['Wall', [['attachTop', 'detachTop']]], ['Copy to Storeys', [['copyToLevels']]]],
  roofProfile: [['Mode', ['editRoofProfile']]],
  roofFace: [['Mode', ['editRoofFaces']]],
  slabEdge: [['Mode', ['editEdgeProfile']]],
  ceiling: [['Mode', ['editBoundary']]],
  shaft: [['Mode', ['editBoundary']]],
  region: [['Mode', ['editBoundary']]],
  column: [['Copy to Storeys', [['copyToLevels']]]],
  beam: [['Copy to Storeys', [['copyToLevels']]], null, ['Beam Layout', [['selectBeamLayout', 'removeBeamLayout']]]],
  beamLayout: [['Mode', ['editBoundary']], ['Beam Layout', ['removeBeamLayout']]],
  viewMarker: [['View', ['goToView']]],
  furniture: [['Mode', ['editFamily']]],
  // leaders and keynotes (plugins/annotate-drafting/annoTools.js); a stair's riser numbers
  text: [['Leaders', ['addLeader', ['removeLeaders', 'straightenLeader']]]],
  keynote: [['Leaders', ['addLeader', ['removeLeaders', 'straightenLeader']]], ['Keynotes', [['keynoteList', 'keynoteLegend']]]],
  tag: [['Leader', ['addLeader', ['reattachLeader', 'straightenLeader', 'removeLeaders']]]],
  stair: [['Annotate', ['riserNumber']]],
  group: [['Group', ['editGroup', 'ungroup', ['selectGroupInstances', 'placeGroup']]]],
  space: [null, ['Spaces', [[null, 'colourFills']]]],
  fillLegend: [['Colour Fill', ['colourFills']]],
};

// Item lists laid over each other by place: a null (or nothing) at a place leaves it to another list,
// stacks at one place are one stack laid over the same way, and the places left empty close up.
function laid(lists: readonly (readonly unknown[])[]): unknown[] {
  const at: Map<number, unknown[]> = new Map();
  for (const list of lists) list.forEach((it, i) => { if (it != null) entryIn(at, i, () => []).push(it); });
  const out: unknown[] = [];
  for (const [, here] of [...at].sort(([a], [b]) => a - b)) {
    const stacks = here.filter(Array.isArray);
    // (anything else at the same place as another item is kept beside it, in the order registered)
    for (const it of here) {
      if (!Array.isArray(it)) out.push(it);
      else if (it === stacks[0]) { const s = laid(stacks); if (s.length) out.push(s); }
    }
  }
  return out;
}
// Panels from registrations [{ at, panels }] in the order made: panel i of one goes at place at + i,
// and those at one place with one title are one panel; panels without a place go after, in order.
function placed(regs: readonly { at?: number | null; panels?: readonly (RibbonPanel | null)[] | null }[]): PanelTuple[] {
  const spots: { at: number; title: string; lists: (readonly RibbonItem[])[] }[] = [], after: { title: string; lists: (readonly RibbonItem[])[] }[] = [];
  for (const { at, panels } of regs) {
    (panels || []).forEach((p, i) => {
      if (!p) return;
      if (at == null) { after.push({ title: p[0], lists: [p[1]] }); return; }
      const same = spots.find((s) => s.at === at + i && s.title === p[0]);
      if (same) same.lists.push(p[1]); else spots.push({ at: at + i, title: p[0], lists: [p[1]] });
    });
  }
  spots.sort((a, b) => a.at - b.at);
  return [...spots, ...after].map((s): PanelTuple => [s.title, laid(s.lists) as PanelItem[]]); // (laid takes the nulls out of the stacks too)
}

// The quick access bar beside Undo and Redo: the kernel's buttons, '|' a line between them, a null a place
// for a plugin's (ribbon.addQuick). The ones not in QUICK_ALWAYS hide on narrow windows.
export const BUILTIN_QUICK: (string | null)[] = ['undo', 'redo', '|', 'measure', 'dim', null, 'text', '|', 'view3d', 'section', 'thinLines', 'closeInactive'];
const QUICK_ALWAYS = ['undo', 'redo', 'measure', 'view3d', 'section'];
/** The quick access bar's buttons: the kernel's, with those plugins add at their places (or at the end). */
export function quickItems(): string[] {
  return laid([BUILTIN_QUICK, ...ribbonQuick.all().map(({ command, at }, i) => { const l: string[] = []; l[at ?? BUILTIN_QUICK.length + i] = command; return l; })]) as string[];
}

/** The ribbon's tabs, [id, label, panels], from what is registered (ribbon.addTab, ribbon.addPanel in src/kernel/api.js). */
export const TABS: [id: string, label: string, panels: PanelTuple[]][] = [];
// a selection a plugin registers with a contextual tab of its own (selection.register with context), as the ribbon takes it
const contextOf = (cx: { kind: string; title: string } | undefined) => (cx ? { cat: cx.kind, title: cx.title } : null);
/** The tab of this id (one it does not know is an empty tab named by its id). */
const tabOf = (id: string): [id: string, label: string, panels: PanelTuple[]] => TABS.find((t) => t[0] === id) ?? [id, id, []];
// extra panels on the tab for a selection of one kind: kind -> panels (ribbon.addContextual)
const CONTEXT: Record<string, PanelTuple[]> = {};
/** The panels a selection of one kind adds to its tab: [[title, items], ...]. */
export const contextPanels = (kind: string): PanelTuple[] => CONTEXT[kind] || [];
/** The tab a selection of one class takes beyond its class, { kind, title }, as the class says (contextTab), or null. */
export const contextTabOf = (els: Selected[] | null | undefined, doc: Doc | null | undefined) => (els?.length && doc ? categories.get(els[0].cat)?.contextTab?.(els as ElementRecord[], doc) || null : null);
const SETTINGS_TAB = 'settings';
// (the tab the row above the palette always has)
const EDIT_TAB = 'modify';

type Mode = (typeof MODES)[number];
/** The commands a panel's items name, and whether it has a button of its own (a RibbonButton). */
const named = (items: readonly unknown[]): unknown[] => items.flatMap((it) => (Array.isArray(it) ? named(it) : it && typeof it === 'object' && 'split' in it ? named((it as SplitButton).split) : [it]));
/** Whether a tab has something to use: a command that is here, or a button of its own, besides Select. */
export function tabHasCommands(id: string): boolean {
  const def = TABS.find((t) => t[0] === id);
  return !!def && def[2].some(([, items]) => named(items).some((c) => (typeof c === 'string' ? c !== 'select' && !!commands.get(c) : !!c)));
}
// a mode's tabs: its own (src/ui/modes.js), and those plugins put in it (ribbon.addTab's mode), each at its place
const MODE_TABS: Record<string, string[]> = {};
/** A mode's tabs, shown or not. */
export const modeTabs = (m: Mode): string[] => MODE_TABS[m.id] || m.tabs;
/** The mode a tab is in, or null (Views and Edit are in every mode). */
export const modeOf = (tabId: string): Mode | null => MODES.find((m) => modeTabs(m).includes(tabId)) || null;
/** A mode's tabs that are shown: those with something on them besides Select. */
export const shownTabs = (m: Mode): string[] => modeTabs(m).filter(tabHasCommands);
/** The modes that are shown: those with a tab that is. */
export const shownModes = (): Mode[] => MODES.filter((m) => shownTabs(m).length);
/** What a mode is for, said from the tabs it shows: "Environment and Checks". */
export function modeHint(m: Mode): string {
  const labels = shownTabs(m).map((id) => tabOf(id)[1]);
  return labels.length > 1 ? `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}` : labels[0] || '';
}

function refillRibbon() {
  TABS.length = 0;
  // (a tab's own panels are at their places; a panel added to it is at its `at`, or after them)
  for (const t of ribbonTabs.all()) TABS.push([t.id, t.label, placed([{ at: 0, panels: t.panels }, ...ribbonPanels.of(t.id).map(({ panel, at }) => ({ at, panels: [panel] }))])]);
  // a plugin's tab joins the mode it names (Build when it names none) at its place
  const own = new Set([...MODES.flatMap((m) => m.tabs), ...COMMON_TABS]);
  for (const m of MODES) MODE_TABS[m.id] = [...m.tabs];
  for (const t of ribbonTabs.all()) {
    if (own.has(t.id)) continue;
    const tabs = MODE_TABS[t.mode ?? ''] || MODE_TABS[DEFAULT_MODE];
    tabs.splice(Math.max(0, Math.min(t.at ?? tabs.length, tabs.length)), 0, t.id);
  }
  // settings dialogs go on the Settings tab, in the panel their group names
  for (const [tabId, reg, panel] of [[SETTINGS_TAB, settingsDialogs, 'Project']] as const) {
    const tab = TABS.find((t) => t[0] === tabId);
    const entries = reg.all().sort((a, b) => (a.order ?? 500) - (b.order ?? 500));
    if (!tab || !entries.length) continue;
    tab[2] = tab[2].map(([title, items]) => [title, [...items]]);
    for (const it of entries) {
      const title = it.group || panel;
      let p = tab[2].find((x) => x[0] === title);
      if (!p) { p = [title, []]; tab[2].push(p); }
      p[1].push(it.command);
    }
  }
  for (const k of Object.keys(CONTEXT)) delete CONTEXT[k];
  const kinds: Map<string, ContextualPanels[]> = new Map();
  for (const c of ribbonContextual.all()) entryIn(kinds, c.kind, () => []).push(c);
  for (const [kind, regs] of kinds) CONTEXT[kind] = placed(regs);
}
for (const r of [ribbonTabs, ribbonPanels, ribbonContextual, settingsDialogs]) r.onChange(refillRibbon);
refillRibbon();

/** Where the tools are: Prefs.uiMode. */
export type UiLayout = 'full' | 'palette' | 'minimal';
/** The layouts to choose from, as the menu and the setup (src/ui/setup.js) list them. */
export const LAYOUTS: readonly { id: UiLayout; label: string; icon: string; text: string }[] = [
  { id: 'palette', label: 'Tool palette', icon: 'uipalette', text: 'Drawing tools down the left, editing tools along the top. Properties are on the right.' },
  { id: 'full', label: 'Ribbon', icon: 'uifull', text: 'Tools in named groups, in tabs along the top. The easiest to learn.' },
  { id: 'minimal', label: 'Minimal', icon: 'uimin', text: 'One slim row of icons. The most room for the drawing.' },
];

export class Ribbon {
  /** The tab open (of the mode's, or Views or Edit). */
  declare active: string;
  declare bodyEl: HTMLElement;
  /** The running tool's or the selection's tab, or null. */
  declare context: RibbonContext | null;
  /** Whether that tab is the one open. */
  declare contextActive: boolean;
  /** The tab last used in each mode: mode id -> tab id. */
  declare lastTab: Record<string, string>;
  /** The mode (src/ui/modes.js). */
  declare mode: string;
  declare tabsEl: HTMLElement;
  /** The strip at the left of the views, in the layout that has one. */
  declare paletteEl: HTMLElement | null;
  /** The layout Minimal UI goes back to. */
  declare wide: UiLayout;
  constructor(tabsEl: HTMLElement, bodyEl: HTMLElement, paletteEl: HTMLElement | null = null) {
    this.tabsEl = tabsEl;
    this.bodyEl = bodyEl;
    this.paletteEl = paletteEl;
    this.wide = this.minimal ? 'full' : this.layout;
    // the mode, and the tab last used in each mode, are remembered in this browser (app.prefs)
    const P = app.prefs || {};
    const remembered = P.ribbonMode;
    this.mode = remembered && MODES.some((m) => m.id === remembered) ? remembered : DEFAULT_MODE;
    this.lastTab = Object.fromEntries(Object.entries<string>(P.ribbonTabs || {}));
    this.active = this.tabFor(this.mode);
    this.context = null;
    this.contextActive = false;
    this.markLayout();
    this.paletteEl?.addEventListener('keydown', (e) => this.paletteKey(e));
    this.tabsEl.addEventListener('dblclick', () => this.bodyEl.classList.toggle('collapsed'));
    this.sideways(this.bodyEl);
  }
  // Tools wider than the window (the ribbon, or the slim row's) scroll sideways without a scrollbar, which would
  // take their height: the wheel scrolls them, and their edges fade where more are hidden.
  sideways(el: HTMLElement) {
    el.addEventListener('wheel', (e) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      el.scrollLeft += e.deltaY;
      e.preventDefault();
    }, { passive: false });
    el.addEventListener('scroll', () => this.markOverflow(el), { passive: true });
    if (typeof ResizeObserver !== 'undefined') whenResized(() => this.markOverflow(el)).observe(el);
  }

  // ---------------------------------------------------------------- where the tools are
  get layout(): UiLayout { const m = app.prefs?.uiMode; return m === 'minimal' || m === 'palette' ? m : 'full'; }
  get minimal(): boolean { return this.layout === 'minimal'; }
  /** Minimal UI on or off: off, the layout before it is back. */
  setMinimal(on: boolean) { this.setLayout(on ? 'minimal' : this.wide); }
  /** Where the tools are: the ribbon, one slim row, or a palette at the left (kept in this browser). */
  setLayout(to: UiLayout) {
    const was = this.layout;
    if (to !== 'minimal') this.wide = to;
    if (app.prefs) app.prefs.uiMode = to;
    if ((was === 'palette') !== (to === 'palette')) app.ui?.win?.placeProperties?.(); // (at the right, with the palette at the left)
    this.markLayout();
    app.bus?.emit?.('prefs');
    this.render();
    app.ui?.refreshOptions?.();
    this.fitViews();
  }
  // the views have more (or less) room now
  fitViews() {
    const fit = () => { for (const c of app.ui?.controllers?.values?.() || []) c.resize?.(); app.ui?.fitOptions?.(); };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fit); else fit();
  }
  /** Whether a layout shows the tools' names with their icons: the ribbon does, unless told not to; the others when told to. */
  namesIn(id: UiLayout): boolean { return app.prefs?.toolNames?.[id] ?? id === 'full'; }
  /** Shows the tools' names in the layout in use, or only their icons (kept in this browser). */
  setNames(on: boolean) {
    app.prefs.toolNames = { ...app.prefs.toolNames, [this.layout]: on };
    this.markLayout();
    app.bus?.emit?.('prefs');
    this.render();
    this.fitViews();
  }
  // (the styles: ui-min has the slim row in place of the ribbon, ui-palette the strip at the left too, ui-names the tools' names)
  markLayout() {
    const body = globalThis.document?.body?.classList;
    body?.toggle('ui-min', this.layout !== 'full');
    body?.toggle('ui-palette', this.layout === 'palette');
    body?.toggle('ui-names', this.namesIn(this.layout));
  }
  // the button at the right end of the tab row, that lists the layouts
  uiToggle(afterContext: boolean) {
    const b = document.createElement('button');
    b.className = `rtab-ui${afterContext ? ' after-ctx' : ''}`;
    b.title = 'Layout of the tools: ribbon, tool palette or minimal';
    b.setAttribute('aria-label', 'Layout of the tools');
    b.setAttribute('aria-haspopup', 'menu');
    b.innerHTML = icon(LAYOUTS.find((l) => l.id === this.layout)?.icon, 18);
    b.onclick = () => {
      const r = b.getBoundingClientRect();
      shell().menu(r.left, r.bottom + 4, [
        { head: 'Layout of the tools' },
        ...LAYOUTS.map((l) => ({ label: l.label, key: l.id === this.layout ? 'in use' : undefined, run: () => this.setLayout(l.id) })),
        '-', { label: this.namesIn(this.layout) ? 'Hide Tool Names' : 'Show Tool Names', run: () => this.setNames(!this.namesIn(this.layout)) },
        { label: 'Set Up the Interface...', run: () => app.commands.run('setupUI') },
      ]);
    };
    return b;
  }

  // ---------------------------------------------------------------- modes
  // (a mode that is not shown, having no tab with anything on it, is not one to be in: the first that is)
  get modeDef() { const shown = shownModes(); return shown.find((m) => m.id === this.mode) || shown[0] || MODES[0]; }
  // the tab a mode opens on: the one last used there, else its first that is shown
  tabFor(mode: string): string {
    const m = MODES.find((x) => x.id === mode) || MODES[0];
    const t = this.lastTab[m.id], tabs = shownTabs(m);
    return tabs.includes(t) || COMMON_TABS.includes(t) ? t : tabs[0] ?? COMMON_TABS[0];
  }
  /** Change mode: its tabs show, on the one last used in it. */
  setMode(id: string) {
    if (!shownModes().some((m) => m.id === id)) return;
    this.mode = id;
    this.active = this.tabFor(id);
    this.contextActive = false;
    this.remember();
    this.render();
  }
  /** Show a tab, changing to its mode when it belongs to another. */
  setTab(id: string) {
    if (!TABS.some((t) => t[0] === id) || (!COMMON_TABS.includes(id) && !tabHasCommands(id))) return;
    const m = modeOf(id);
    if (m) this.mode = m.id;
    this.active = id;
    this.contextActive = false;
    this.remember();
    this.render();
  }
  remember() {
    this.lastTab[this.mode] = this.active;
    if (!app.prefs) return;
    app.prefs.ribbonMode = this.mode;
    app.prefs.ribbonTabs = { ...this.lastTab };
  }
  /** Where a command is in the ribbon, 'Build > Architecture > Elements' (search matches it), or ''. */
  where(cmdId: string): string {
    const mode = cmdId.startsWith('mode.') && shownModes().find((m) => `mode.${m.id}` === cmdId);
    if (mode) return `Mode: ${modeHint(mode)}`;
    const p = this.placeOf(cmdId);
    return p ? [modeOf(p.tab)?.label, p.label, p.panel].filter(Boolean).join(' > ') : '';
  }
  /** Show the tab a command is on. */
  showCommand(cmdId: string) {
    const p = this.placeOf(cmdId);
    if (p) this.setTab(p.tab);
  }
  // The first tab, of those shown, with a command on it, and the panel it is in there.
  placeOf(cmdId: string): { tab: string; label: string; panel: string } | null {
    for (const [id, label, panels] of TABS) {
      if (!COMMON_TABS.includes(id) && !tabHasCommands(id)) continue;
      for (const p of panels) {
        const flat = p[1].flatMap<ButtonSpec>((it) => (typeof it === 'string' ? [it] : Array.isArray(it) ? it : (it as RibbonButton | SplitButton)?.split || []));
        if (flat.includes(cmdId)) return { tab: id, label, panel: p[0] };
      }
    }
    return null;
  }

  // The mode button: the mode's icon and name (no word "Mode"), opening the list of modes.
  modeButton() {
    const m = this.modeDef;
    const b = document.createElement('button');
    b.className = 'rmode';
    b.title = 'Mode: what you are doing. The tabs change to suit it; Views and Edit are in every mode.';
    b.setAttribute('aria-haspopup', 'listbox');
    b.setAttribute('aria-label', `Mode: ${m.label}`);
    b.innerHTML = `<span class="rmode-ic">${icon(m.icon, 16)}</span><span class="rmode-v">${esc(m.label)}</span><span class="rmode-caret">&#9662;</span>`;
    b.onclick = (e) => { e.stopPropagation(); this.openModes(b); };
    b.onkeydown = (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); this.openModes(b); } };
    return b;
  }

  openModes(anchor: HTMLElement) {
    const open = document.querySelector('.rmode-menu');
    app.ui?.closeMenus?.();
    if (open) return; // a second click closes it
    const menu = document.createElement('div');
    menu.className = 'menu rmode-menu';
    menu.setAttribute('role', 'listbox');
    menu.setAttribute('aria-label', 'Mode');
    const label = (id: string) => TABS.find((t) => t[0] === id)?.[1] || id;
    const items: HTMLDivElement[] = [];
    for (const md of shownModes()) {
      const it = document.createElement('div');
      const on = md.id === this.modeDef.id;
      it.className = `rmode-item${on ? ' on' : ''}`;
      it.setAttribute('role', 'option');
      it.setAttribute('aria-selected', String(on));
      it.tabIndex = -1;
      it.title = modeHint(md);
      it.innerHTML = `<span class="rmode-ic">${icon(md.icon, 20)}</span><span class="rmode-txt"><b>${esc(md.label)}</b><small>${esc(shownTabs(md).map(label).join(' \u00b7 '))}</small></span><span class="rmode-check">${on ? '&#10003;' : ''}</span>`;
      it.onclick = () => { app.ui?.closeMenus?.(); this.setMode(md.id); };
      items.push(it);
      menu.append(it);
    }
    menu.append(Object.assign(document.createElement('div'), { className: 'rmode-foot', textContent: 'Views and Edit are always on the ribbon.' }));
    menu.addEventListener('keydown', (e) => {
      const i = items.indexOf(document.activeElement as HTMLDivElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus(); }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); (document.activeElement as HTMLElement | null)?.click?.(); }
      else if (e.key === 'Escape') { e.preventDefault(); app.ui?.closeMenus?.(); anchor.focus(); }
      e.stopPropagation();
    });
    const root = app.ui?.win?.menuRoot?.() || document.getElementById('menus') || document.body;
    root.append(menu);
    const r = anchor.getBoundingClientRect();
    const w = anchor.ownerDocument.defaultView || window;
    const mw = menu.getBoundingClientRect().width;
    menu.style.left = `${Math.max(6, Math.min(r.left, w.innerWidth - mw - 6))}px`;
    menu.style.top = `${r.bottom + 4}px`;
    (items.find((x) => x.classList.contains('on')) || items[0]).focus();
  }

  markOverflow(el = this.bodyEl) {
    const max = el.scrollWidth - el.clientWidth;
    el.classList.toggle('more-left', max > 1 && el.scrollLeft > 1);
    el.classList.toggle('more-right', max > 1 && el.scrollLeft < max - 1);
  }

  render() {
    if (this.layout !== 'full') { this.renderSlim(); return; }
    this.paletteEl?.replaceChildren();
    this.tabsEl.innerHTML = '';
    this.tabsEl.removeAttribute('role'); this.tabsEl.removeAttribute('aria-label'); // (the minimal UI's toolbar)
    // the active tab is the mode's, or Views or Edit, which every mode has
    if (!shownTabs(this.modeDef).includes(this.active) && !COMMON_TABS.includes(this.active)) this.active = this.tabFor(this.modeDef.id);
    this.tabsEl.append(this.modeButton());
    // the tabs are a tab list of their own (the mode button and the switch to the minimal UI are beside
    // it): one tab is in the Tab order, the arrows, Home and End move between them, and Enter or Space
    // opens the one in focus, which keeps the focus; the ribbon below is the panel of the open one
    const list = document.createElement('div');
    list.className = 'rtab-list';
    list.setAttribute('role', 'tablist');
    list.setAttribute('aria-label', 'Ribbon');
    this.bodyEl.id ||= 'ribbon';
    let selectedId: string | null = null;
    const add = (b: HTMLButtonElement, key: string, selected: boolean, open: () => void) => {
      b.id = `rtab-${key}`;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(selected));
      b.setAttribute('aria-controls', this.bodyEl.id);
      b.tabIndex = selected ? 0 : -1;
      if (selected) selectedId = b.id;
      b.onclick = (e) => {
        open();
        this.render();
        if (e.detail === 0) document.getElementById(b.id)?.focus(); // (opened from the keyboard: the focus stays on it)
      };
      list.append(b);
    };
    const tab = (id: string) => {
      const def = TABS.find((t) => t[0] === id);
      if (!def) return;
      const on = !this.contextActive && this.active === id;
      const b = document.createElement('button');
      b.className = `rtab${on ? ' active' : ''}`;
      b.dataset.tab = id;
      b.textContent = def[1];
      add(b, id, on, () => { this.active = id; this.contextActive = false; this.remember(); });
    };
    for (const id of shownTabs(this.modeDef)) tab(id);
    list.append(Object.assign(document.createElement('span'), { className: 'rtab-sep', role: 'none' }));
    for (const id of COMMON_TABS) tab(id);
    if (this.context) {
      // the selection's (or the running tool's) tab: an accent pill held at the right end of the tab row
      const b = document.createElement('button');
      b.className = `rtab context${this.contextActive ? ' active' : ''}`;
      b.textContent = this.context.title;
      b.prepend(Object.assign(document.createElement('i'), { className: 'rtab-dot' }));
      add(b, 'context', this.contextActive, () => { this.contextActive = true; });
    }
    list.addEventListener('keydown', (e) => {
      const tabs = [...list.querySelectorAll<HTMLElement>('[role=tab]')];
      const i = tabs.indexOf(document.activeElement as HTMLElement);
      if (i < 0) return;
      const to = ({ ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 } as Record<string, number | undefined>)[e.key];
      if (to === undefined) return;
      e.preventDefault();
      e.stopPropagation();
      const next = tabs[(to + tabs.length) % tabs.length];
      for (const t of tabs) t.tabIndex = t === next ? 0 : -1;
      next.focus();
    });
    this.tabsEl.append(list);
    this.tabsEl.append(this.uiToggle(!!this.context));
    this.bodyEl.innerHTML = '';
    this.bodyEl.setAttribute('role', 'tabpanel');
    if (selectedId) this.bodyEl.setAttribute('aria-labelledby', selectedId); else this.bodyEl.removeAttribute('aria-labelledby');
    const panels = this.contextActive && this.context ? this.context.panels : tabOf(this.active)[2];
    for (const p of panels) this.bodyEl.append(this.panel(p));
    this.refreshState();
    this.markOverflow();
  }

  // Minimal UI and the tool palette: one row. Where you are (mode and tab, or the selection) opens a
  // menu of every mode and tab; then the tools as icons, a thin line between panels; then the button
  // for the layout. With a palette, the tab's tools are in it, and the row has Edit's.
  renderSlim() {
    const T = this.tabsEl, palette = this.layout === 'palette' ? this.paletteEl : null;
    T.innerHTML = '';
    T.setAttribute('role', 'toolbar');
    T.setAttribute('aria-label', palette ? 'Editing tools' : 'Tools');
    this.bodyEl.innerHTML = '';
    this.bodyEl.removeAttribute('role'); this.bodyEl.removeAttribute('aria-labelledby'); // (no tabs here: no tab panel)
    if (!shownTabs(this.modeDef).includes(this.active) && !COMMON_TABS.includes(this.active)) this.active = this.tabFor(this.modeDef.id);
    // (Edit is always on the row above the palette, so the palette never shows it a second time)
    if (palette && this.active === EDIT_TAB) this.active = shownTabs(this.modeDef)[0] ?? COMMON_TABS[0];
    const shownCtx = this.contextActive ? this.context : null, ctxOn = !!shownCtx;
    const tabDef = tabOf(this.active), rowTab = palette ? tabOf(EDIT_TAB) : tabDef;
    const where = document.createElement('button');
    where.className = 'rmin-where';
    where.setAttribute('aria-haspopup', 'menu');
    where.title = 'Mode and tab: choose what you are doing';
    where.innerHTML = `<span class="rmode-ic">${icon(this.modeDef.icon, 16)}</span><span class="rmin-name">${esc(tabDef[1])}</span><span class="rmode-caret">&#9662;</span>`;
    where.onclick = (e) => { e.stopPropagation(); this.openWhere(where); };
    where.onkeydown = (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); this.openWhere(where); } };
    T.append(where);
    // the selection's (or the tool's) tools: a chip switches to them and back
    if (this.context) {
      const chip = document.createElement('button');
      chip.className = `rmin-chip${ctxOn ? ' on' : ''}`;
      chip.title = ctxOn ? `Back to the ${rowTab[1]} tools` : `${this.context.title}: its tools`;
      chip.setAttribute('aria-pressed', String(ctxOn));
      chip.innerHTML = `<i class="rtab-dot"></i><span>${esc(this.context.title)}</span>`;
      chip.onclick = () => { this.contextActive = !ctxOn; this.render(); };
      T.append(chip);
    }
    const tools = document.createElement('div');
    tools.className = 'rmin-tools';
    this.sideways(tools);
    tools.append(...this.iconGroups(shownCtx ? shownCtx.panels : rowTab[2], !!palette));
    T.append(tools, this.uiToggle(false));
    if (palette) {
      palette.setAttribute('role', 'toolbar');
      palette.setAttribute('aria-orientation', 'vertical');
      palette.setAttribute('aria-label', `${tabDef[1]} tools`);
      const at = palette.scrollTop;
      palette.replaceChildren(...this.iconGroups(tabDef[2]));
      palette.scrollTop = at;
      palette.querySelectorAll('button').forEach((b, i) => { b.tabIndex = i ? -1 : 0; });
    } else this.paletteEl?.replaceChildren();
    this.refreshState();
  }

  // panels as groups of small icons (a split button's choices each their own); noSelect: without Select, which the palette has
  iconGroups(panels: readonly Panel[], noSelect = false): HTMLElement[] {
    const out: HTMLElement[] = [];
    for (const p of panels) {
      const [title, items] = Array.isArray(p) ? p : [p.title, p.items];
      const g = document.createElement('div');
      g.className = `rmin-group${(p as ContextPanel).context ? ' context' : ''}`;
      g.setAttribute('role', 'group');
      g.setAttribute('aria-label', title);
      for (const it of items.flat()) for (const one of Array.isArray(it?.split) ? (it as SplitButton).split : [it as string | RibbonButton]) {
        if (noSelect && (one === 'select' || (one as RibbonButton).icon === 'select')) continue;
        const b = this.iconButton(one);
        if (b) g.append(b);
      }
      if (g.childElementCount) out.push(g);
    }
    return out;
  }

  // the palette is one stop of the Tab key: the arrows, Home and End move in it
  paletteKey(e: KeyboardEvent) {
    const all = [...(this.paletteEl?.querySelectorAll<HTMLButtonElement>('button:not([disabled], [hidden])') ?? [])];
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    const goes: Record<string, number | undefined> = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: all.length - 1 };
    const to = goes[e.key];
    if (i < 0 || to === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    const next = all[(to + all.length) % all.length];
    for (const b of all) b.tabIndex = b === next ? 0 : -1;
    next.focus();
  }

  // a tool as a small icon, its name and shortcut in its tip
  iconButton(spec: string | RibbonButton) {
    const b = this.button(spec, false);
    if (!b) return null;
    const c = typeof spec === 'string' ? (spec === 'curtainWall' ? { label: 'Glazed Facade', icon: 'curtain' } : app.commands.get(spec)) : spec;
    if (!c) return null;
    b.className = `rmin-btn${b.dataset.on === '1' ? ' on' : ''}`;
    b.innerHTML = icon(c.icon, 18) + (this.namesIn(this.layout) ? `<span>${esc(c.label)}</span>` : '');
    b.setAttribute('aria-label', c.label);
    return b;
  }

  // every mode and its tabs, Views and Edit, and the selection's tools, in one menu
  openWhere(anchor: HTMLElement) {
    const open = document.querySelector('.rmin-menu');
    app.ui?.closeMenus?.();
    if (open) return;
    const menu = document.createElement('div');
    menu.className = 'menu rmin-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Tabs and tools');
    const label = (id: string) => TABS.find((t) => t[0] === id)?.[1] || id;
    const items: HTMLDivElement[] = [];
    const item = (text: string, on: boolean, run: () => void, cls = '') => {
      const it = document.createElement('div');
      it.className = `rmin-item${on ? ' on' : ''}${cls ? ` ${cls}` : ''}`;
      it.setAttribute('role', 'menuitemradio');
      it.setAttribute('aria-checked', String(on));
      it.tabIndex = -1;
      it.innerHTML = `<span>${esc(text)}</span><span class="rmode-check">${on ? '&#10003;' : ''}</span>`;
      it.onclick = () => { app.ui?.closeMenus?.(); run(); };
      items.push(it);
      return it;
    };
    const head = (ic: string | null, text: string) => Object.assign(document.createElement('div'), { className: 'rmin-head', innerHTML: `${ic ? icon(ic, 14) : ''}<span>${esc(text)}</span>` });
    const cur = !this.contextActive && this.active;
    for (const md of shownModes()) {
      menu.append(head(md.icon, md.label));
      for (const id of shownTabs(md)) menu.append(item(label(id), cur === id, () => this.setTab(id)));
    }
    menu.append(head(null, 'In every mode'));
    for (const id of COMMON_TABS) if (id !== EDIT_TAB || this.layout !== 'palette') menu.append(item(label(id), cur === id, () => this.setTab(id)));
    if (this.context) menu.append(item(this.context.title, !!this.contextActive, () => { this.contextActive = true; this.render(); }, 'context'));
    const foot = Object.assign(document.createElement('div'), { className: 'rmode-foot rmin-full', textContent: 'Full ribbon' });
    foot.onclick = () => { app.ui?.closeMenus?.(); this.setLayout('full'); };
    menu.append(foot);
    menu.addEventListener('keydown', (e) => {
      const i = items.indexOf(document.activeElement as HTMLDivElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus(); }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); (document.activeElement as HTMLElement | null)?.click?.(); }
      else if (e.key === 'Escape') { e.preventDefault(); app.ui?.closeMenus?.(); anchor.focus(); }
      e.stopPropagation();
    });
    const root = app.ui?.win?.menuRoot?.() || document.getElementById('menus') || document.body;
    root.append(menu);
    const r = anchor.getBoundingClientRect();
    const w = anchor.ownerDocument.defaultView || window;
    menu.style.left = `${Math.max(6, Math.min(r.left, w.innerWidth - menu.getBoundingClientRect().width - 6))}px`;
    menu.style.top = `${r.bottom + 4}px`;
    menu.style.maxHeight = `${Math.max(200, w.innerHeight - r.bottom - 16)}px`;
    (items.find((x) => x.classList.contains('on')) || items[0])?.focus();
  }

  // A panel is a card: its name at the top left, then its tools. A panel holding only the select
  // tool is drawn as a slim pointer button rather than a card.
  panel(p: Panel) {
    const [title, items] = Array.isArray(p) ? p : [p.title, p.items];
    const el = document.createElement('div');
    const pointer = items.length === 1 && (items[0] === 'select' || (items[0] as RibbonButton)?.icon === 'select');
    el.className = `rpanel${(p as ContextPanel).context ? ' context-panel' : ''}${pointer ? ' rpanel-select' : ''}`;
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', title);
    const body = document.createElement('div');
    body.className = 'rpanel-body';
    for (const it of items) {
      if (Array.isArray(it)) {
        const st = document.createElement('div');
        st.className = 'rstack';
        for (const s of it) { const b = this.button(s, false); if (b) st.append(b); }
        body.append(st);
      } else {
        const b = this.button(it as ButtonSpec, true);
        if (b) body.append(b);
      }
    }
    const t = document.createElement('div');
    t.className = 'rpanel-title';
    t.textContent = title;
    el.append(t, body);
    return el;
  }

  // A split button: the top runs the first item, the arrow under it lists every item.
  // Items are command ids or { label, icon, run }.
  splitButton(spec: SplitButton, big: boolean) {
    const items = spec.split.map((s) => (typeof s === 'string' ? app.commands.get(s) && { id: s, ...app.commands.get(s) } : s)).filter(Boolean) as (Command | RibbonButton)[];
    if (!items.length) return null;
    const first = spec.split[0];
    const main = this.button(typeof first === 'string' ? first : { ...first, big: first.big ?? big }, big);
    if (!main) return null;
    const wrap = document.createElement('div');
    wrap.className = `rsplit${big ? ' big' : ''}`;
    const arrow = document.createElement('button');
    arrow.className = 'rsplit-arrow';
    arrow.title = `${spec.title || items[0].label}: more choices`;
    arrow.setAttribute('aria-haspopup', 'menu');
    arrow.dataset.split = items.map((c) => c.id || c.label).join(',');
    arrow.innerHTML = '<span class="caret">▼</span>';
    const run = (s: string | RibbonButton) => (typeof s === 'string' ? app.commands.run(s) : s.run());
    arrow.onclick = (e) => {
      e.stopPropagation();
      const r = arrow.getBoundingClientRect();
      shell().menu(r.left, r.bottom + 2, spec.split.map((s, i) => ({ label: spec.labels?.[i] || items[i]?.label || (s as RibbonButton).label, key: typeof s === 'string' ? keysOf(s)[0] : undefined, run: () => run(s) })));
    };
    wrap.append(main, arrow);
    return wrap;
  }

  button(spec: ButtonSpec, big: boolean): HTMLButtonElement | HTMLDivElement | null {
    if (Array.isArray(spec?.split)) return this.splitButton(spec as SplitButton, big);
    let c: DrawnButton | undefined;
    if (typeof spec === 'string') {
      if (spec === 'curtainWall') c = { id: 'curtainWall', label: 'Glazed Facade', icon: 'curtain', run: () => { const t = app.doc.typesOf('wall').find((x: TypeRecord) => x.curtain); if (t) app.toolTypes.wall = t.id; app.commands.run('wall'); } };
      else c = app.commands.get(spec);
    } else c = { id: (spec as RibbonButton).label, ...(spec as RibbonButton), big: (spec as RibbonButton).big };
    if (!c) return null;
    const isBig = typeof spec === 'string' ? big : !!(spec as RibbonButton).big;
    const b = document.createElement('button');
    b.className = isBig ? 'rbig' : 'rsmall';
    b.dataset.cmd = c.id;
    const keys = keysOf(c.id), tipKeys = keys.length ? ` (${keys.join(', ')})` : '';
    b.title = `${c.label}${tipKeys}${c.tip ? `: ${c.tip}` : ''}`;
    b.innerHTML = `${icon(c.icon, isBig ? 32 : 16)}<span>${esc(isBig ? shortLabel(c.label) : c.label)}</span>`;
    if (!this.namesIn('full')) b.setAttribute('aria-label', c.label); // (its name does not show: styles/app.css)
    if ((spec as RibbonButton).on) { b.classList.add('on'); b.dataset.on = '1'; } // a toggle that is on (a draw mode) stays lit
    b.onclick = () => (typeof spec === 'string' && spec !== 'curtainWall' ? app.commands.run(c.id) : c.run());
    return b;
  }

  // Contextual tab from the running tool, or from the selection.
  refreshContext() {
    const tool = app.tool;
    let ctx: RibbonContext | null = tool?.contextTab?.() || null;
    if (!ctx && tool && tool.name !== 'select') {
      const panels: Panel[] = [{ title: 'Select', items: [{ big: true, label: 'Select', icon: 'select', run: () => shell().setTool(null) }] }];
      if (tool.drawModeOptions && !tool.noDrawPanel) {
        const set = (m: string) => () => { tool.mode = m; tool.start0 = null; if (tool.firstPrompt) tool.setPrompt(tool.firstPrompt()); shell().refreshOptions(); this.refreshContext(); };
        if (tool.drawModes) {
          // big first mode, the rest stacked three high in the Draw gallery
          const modes = tool.drawModes.map(([m, label, ic]: [string, string, string], i: number) => ({ big: i === 0, label, icon: ic, on: tool.mode === m, run: () => { tool.setMode?.(m); this.refreshContext(); } }));
          const items: PanelItem[] = [modes[0]];
          for (let i = 1; i < modes.length; i += 3) items.push(modes.slice(i, i + 3));
          panels.push({ title: 'Draw', items });
        } else panels.push({ title: 'Draw', items: [{ big: true, label: 'Line', icon: 'line', on: tool.mode === 'line', run: set('line') }, { big: true, label: 'Rectangle', icon: 'rect', on: tool.mode === 'rect', run: set('rect') }, { big: true, label: 'Pick Lines', icon: 'picklines', on: tool.mode === 'pick', run: set('pick') }] });
      }
      if (tool.typeCat) panels.push({ title: 'Properties', items: [{ big: true, label: 'Type Settings', icon: 'typeprops', run: () => app.commands.run('typeProps') }] });
      ctx = { title: `Placing: ${tool.label || ''}`, panels };
    }
    if (!ctx && app.selection.size) {
      // a selected group counts as one (not as its walls and doors)
      // (a kind of selection a plugin registers with a contextual tab of its own is one too: selection.register
      // with context { kind, title }, as a sheet's layout grid selected on the sheet)
      const els = topUnits([...app.selection]).map((id) => app.doc.el(id) || (app.doc.view(id) ? { cat: 'viewMarker' } : contextOf(selectedKind(id)?.context))).filter(Boolean) as Selected[];
      const cats = [...new Set(els.map((e) => e.cat))];
      // custom objects are named by the class they were made in ("Selected: Built-in Furniture")
      const shownCat = cats[0] === 'inplace' && new Set(els.map(catOf)).size === 1 ? catOf(els[0]) : cats[0];
      // glazed facades, roofs by profile or on faces have tabs of their own (contextTab in their classes)
      const tab = cats.length === 1 ? contextTabOf(els, app.doc) : null;
      const kind = tab?.kind || null;
      const title = kind && tab ? tab.title : cats.length === 1 ? `Selected: ${cats[0] === 'viewMarker' ? 'Views' : els[0].title || catLabel(shownCat ?? cats[0])}` : 'Selected: Multiple';
      // (none for a group member picked on its own with Tab: it is read-only)
      const extra = [...(cats.length === 1 && !lockedMembers([...app.selection]).length ? contextPanels(kind || cats[0]) : [])];
      // several layers selected: Filter Selection keeps only some of them
      if (new Set(els.map(catOf)).size > 1) extra.unshift(['Selection', ['filterSelection']]);
      const base = tabOf('modify')[2];
      ctx = { title, panels: [...base.slice(0, 4), ...extra.map((p) => ({ title: p[0], items: p[1], context: true })), ...base.slice(4)] };
    }
    // while a model group is edited its Edit Group panel (Add, Remove, Finish, Cancel) stays on
    ctx = groupEditContext(ctx, tabOf('modify')[2]);
    this.context = ctx;
    // it is brought forward whenever the selection, the tool or the model changes: a tab the user
    // opened in its place gives way to it then
    this.contextActive = !!ctx;
    this.render();
  }

  refreshState() {
    const q = document.getElementById('qat');
    if (q && !q.dataset.built) {
      q.dataset.built = '1';
      // Save and Open live in the window header (Save button, File menu); the extras hide on narrow windows.
      for (const id of quickItems()) {
        const extra = !QUICK_ALWAYS.includes(id);
        if (id === '|') { const s = document.createElement('span'); s.className = 'sep qx'; q.append(s); continue; }
        const c = app.commands.get(id);
        if (!c) continue; // (a command of a plugin that is not loaded)
        const b = document.createElement('button');
        if (extra) b.className = 'qx';
        b.innerHTML = icon(c.icon, 18);
        b.title = `${c.label}${keysOf(id).length ? ` (${keysOf(id)[0]})` : ''}`;
        b.dataset.cmd = id;
        b.onclick = () => app.commands.run(id);
        q.append(b);
        if (id === 'undo' || id === 'redo') q.append(historyArrow(id)); // Undo/Redo History (src/ui/undoHistory.js)
      }
    }
    if (q) {
      const u = q.querySelector<HTMLButtonElement>('[data-cmd="undo"]'), r = q.querySelector<HTMLButtonElement>('[data-cmd="redo"]');
      if (u) { u.disabled = !app.doc?.canUndo(); u.title = app.doc?.canUndo() ? `Undo ${app.doc.undoStack[app.doc.undoStack.length - 1].name}${keyTip('Ctrl+Z')}` : 'Undo'; }
      if (r) { r.disabled = !app.doc?.canRedo(); r.title = app.doc?.canRedo() ? `Redo ${app.doc.redoStack[app.doc.redoStack.length - 1].name}${keyTip('Ctrl+Y')}` : 'Redo'; }
      refreshHistoryArrows(q);
    }
    // highlight the running tool, and the panels that are open
    const panel = (id: string) => app.commands.get(id)?.panel as string | undefined;
    for (const b of [...this.bodyEl.querySelectorAll<CommandButton>('[data-cmd]'), ...this.tabsEl.querySelectorAll<CommandButton>('.rmin-btn[data-cmd]'), ...(this.paletteEl?.querySelectorAll<CommandButton>('[data-cmd]') ?? [])]) {
      const p = panel(b.dataset.cmd);
      const a = app.commands.get(b.dataset.cmd)?.active; // a command that says itself whether it is on (a plugin's own panel, not a layout panel)
      const on = a ? a() : p ? !!shell().win?.isOpen(p) : !!app.tool && app.tool.name !== 'select' && shell().lastToolCmd === b.dataset.cmd;
      // the pointer is lit while no other tool runs
      const idle = b.dataset.cmd === 'select' && (!app.tool || app.tool.name === 'select');
      b.classList.toggle('on', on || idle || b.dataset.on === '1');
      // a command that is switched off or hidden (commands.setState, or the user may not edit what it makes)
      const st = app.commands.stateOf?.(b.dataset.cmd);
      if (st && (st.disabled || st.hidden || b.dataset.off)) {
        b.disabled = st.disabled; b.hidden = st.hidden;
        if (st.disabled) { b.dataset.off = '1'; b.dataset.tip ??= b.title; b.title = st.reason || b.dataset.tip; } else { delete b.dataset.off; b.title = b.dataset.tip ?? b.title; }
      }
      if (p || a) b.setAttribute('aria-pressed', String(on));
    }
  }
}

function shortLabel(l: string): string {
  const m: Record<string, string> = { 'Load-bearing Wall': 'Wall', 'Structural Slab': 'Slab', 'Open Sample Project': 'Sample' };
  return m[l] || l;
}
