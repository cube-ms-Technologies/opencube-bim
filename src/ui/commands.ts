// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Command registry: ribbon buttons, menus, search and two-letter shortcuts all run these.
import { nested, selectedKind, clips } from '../kernel/api.js';
import { app, shell } from '../ctx.js';
import { commands, lazy as lazyFrom } from '../kernel/commands.js';
import { actions } from '../kernel/actions.js';
import * as G from '../core/geom.js';
import { sketchEditsIn3d } from '../tools/sketch.js';
import { MeasureTool } from '../tools/dim.js';
import { MoveTool, RotateTool, MirrorTool, ArrayTool, AlignTool, TrimTool, SplitTool, OffsetTool, MatchTypeTool, PasteTool, pasteSnapshots } from '../tools/modify.js';
import { deleteElements, moveElements, raiseElements } from '../model/ops.js';
import { view3d } from '../model/views.js';
import { defaultSectionBox } from './props.js';
import { catOf } from '../model/categories.js';
import { openStartScreen } from './startScreen.js';
import { setupDialog } from './setup.js';
import { takeTour } from './tour.js';
import { cycleTheme } from './theme.js';
import { keyTip } from './controls.js';
import { APP_NAME } from './brand.js';
import { parseSubRef } from '../model/nested.js';
import * as groupUI from './groups.js';
import { isDefault3DName } from '../model/migrate.js';
import { MODES } from './modes.js';
import { selectable, SEL_TOGGLES, setSel, selOn } from './selectable.js';
import { filterSelection } from './selFilter.js';
import { openHistory } from './undoHistory.js';
import { colourFillsDialog } from './colourFillUI.js';
import { FillLegendTool } from '../tools/fillLegendTool.js';
import { defineViewCommands } from './viewLinks.js';
import '../views/walkUI.js'; // Walk's section of Settings and its entry in a plan's right-click menu
import { hostsOf, withHostOnly } from '../model/hosts.js';
import { isPinned } from '../model/groups.js';
import type { CommandDefinition } from '../plugin-api/commands.js';
import type { ElementRecord } from '../plugin-api/model.js';
import type { Pt } from '../model/ops.js';
import type { Tool } from '../tools/tool.js';
import type { ViewRec } from '../model/doc.js';
import type { ViewController } from './shell.js';

/** What a built-in command has besides its label, icon and run: its keys, path, ... and the fields of the interface's own (panel, walk). */
type Extra = Partial<CommandDefinition> & { readonly [field: string]: unknown };

// the built-in commands, added to the registry as they are defined
function def(id: string, label: string, icon: string, run: CommandDefinition['run'], extra: Extra = {}) { commands.register(id, { label, icon, run, ...extra }); }

const tool = <A extends unknown[]>(T: new (...args: A) => Tool, ...args: A) => () => shell().setTool(new T(...args));
const activePlan = () => (shell().activeView?.kind === 'plan' ? shell().activeView as ViewController & { readonly view: ViewRec } : null);
const sel = () => [...app.selection].filter((id) => app.doc.el(id));

// ---------------------------------------------------------------- file
def('new', 'New Project', 'new', () => app.files.newProject(), { path: 'File' });
def('tour', 'Take the Tour', 'tour', () => takeTour(), { path: 'File' });
def('startScreen', 'Start Screen', 'home', () => openStartScreen(), { path: 'File' });
def('open', 'Open...', 'open', () => app.files.open(), { path: 'File' });
def('save', 'Save', 'save', () => app.files.save(), { path: 'File' });
def('saveAs', 'Save As...', 'saveas', () => app.files.save(true), { path: 'File' });
def('recoverAutosaved', 'Recover Autosaved...', 'recover', () => app.files.recoverDialog(), { path: 'File' });
// what this browser keeps of each project (autosaves, imported files): how much, and clearing it
def('browserStorage', 'Browser Storage...', 'storage', () => app.files.storageDialog(), { path: 'File' });
// (a command whose module loads on demand, keeping it out of the first load, names the module where it
// imports it, so that a bundler sees it: lazyFrom(() => import('./x.js'), 'fn'))
const graphics = () => import('./graphics.js');
// the ribbon's modes (src/ui/modes.js), so search finds them: "Analyze Mode" (what each is for, the
// tabs it shows here, is where the ribbon says it is: ribbon.where)
for (const m of MODES) def(`mode.${m.id}`, `${m.label} Mode`, m.icon, () => app.ribbon?.setMode(m.id), { path: 'Mode' });
def('about', `About ${APP_NAME}`, 'help', () => app.dialogs.about());
def('shortcuts', 'Keyboard Shortcuts', 'keyboard', () => app.dialogs.shortcuts(), { keys: ['KS'], path: 'Views > Workspace' });
def('theme', 'Light / Dark Theme', 'sun', () => cycleTheme(), { path: 'Views > Workspace' });

// ---------------------------------------------------------------- edit
def('undo', 'Undo', 'undo', () => { if (!app.doc.undo()) shell().toast('Nothing to undo.'); });
def('redo', 'Redo', 'redo', () => { if (!app.doc.redo()) shell().toast('Nothing to redo.'); });
// the last ten steps, to undo or redo several at once (the arrows beside Undo and Redo; src/ui/undoHistory.js)
def('undoHistory', 'Undo History', 'undo', () => openHistory('undo', document.querySelector('#qat [data-hist="undo"]')), { path: 'Edit' });
def('redoHistory', 'Redo History', 'redo', () => openHistory('redo', document.querySelector('#qat [data-hist="redo"]')), { path: 'Edit' });
def('select', 'Select', 'select', () => shell().setTool(null), { keys: ['MD'], path: 'Edit' });
def('delete', 'Delete', 'delete', () => {
  const ids = [...app.selection];
  for (const id of ids) selectedKind(id)?.remove?.(id); // what is selected that is neither an element nor a view (a viewport on a sheet)
  const real = ids.filter((id) => app.doc.el(id) || app.doc.view(id));
  const inside = ids.map((id) => parseSubRef(id, app.doc)).find(Boolean); // an element inside another (a linked model's) is read-only
  if (inside) shell().toast(nested.get(app.doc.el(inside.id)?.cat)?.locked ?? 'Read-only: it cannot be changed.', 'warn');
  if (!real.length) return;
  // (the action model.delete: src/model/actions.js; pinned elements and a group's members picked on their own stay)
  return actions.run('model.delete', { ids: real }).then(({ deleted, pinned, locked }) => {
    if (pinned.length) shell().toast(`${pinned.length} pinned element(s) were not deleted. Unpin them first.`, 'warn');
    if (locked.length) shell().toast(`That belongs to a group: delete it in Edit Group${keyTip('EG')}, or select the whole group.`, 'warn');
    if (!deleted && (pinned.length || locked.length)) return;
    shell().setSelection([]);
    shell().setPrompt(`${deleted} element(s) deleted.`);
  });
}, { keys: ['DE'], path: 'Edit' });
def('copyClipboard', 'Copy to Clipboard', 'copyclip', () => clipboard(false), { path: 'Edit > Clipboard' });
def('cutClipboard', 'Cut to Clipboard', 'cut', () => clipboard(true), { path: 'Edit > Clipboard' });
def('paste', 'Paste', 'paste', () => {
  if (!app.clip) { shell().toast(`Copy something first${keyTip('Ctrl+C')}.`, 'warn'); return; }
  shell().setTool(new PasteTool(app.clip));
}, { path: 'Edit > Clipboard' });
def('pasteSame', 'Paste in Place', 'paste', () => {
  const clip = app.clip;
  if (!clip) return;
  const v = activePlan();
  const lv = v ? v.view.levelId : clip.levelId;
  if (!lv) return;
  let ids: string[] = [];
  app.doc.run('Paste in Place', () => { ids = pasteSnapshots(clip, [0, 0], lv); });
  shell().setSelection(ids);
}, { path: 'Edit > Clipboard' });
def('pasteLevels', 'Paste to Storeys', 'paste', async () => {
  const clip = app.clip;
  if (!clip) { shell().toast(`Copy something first${keyTip('Ctrl+C')}.`, 'warn'); return; }
  const lv = await app.dialogs.pickLevels();
  if (!lv?.length) return;
  const made: string[] = [];
  app.doc.run('Paste to Storeys', () => { for (const l of lv) made.push(...pasteSnapshots(clip, [0, 0], l)); });
  shell().setSelection(made);
  shell().toast(`${made.length} element(s) pasted to ${lv.length} storey(s).`);
}, { path: 'Edit > Clipboard' });
def('copyToLevels', 'Copy to Storeys', 'paste', async () => {
  const ids = sel();
  if (!ids.length) { shell().toast('Select elements first.', 'warn'); return; }
  const lv = await app.dialogs.pickLevels();
  if (!lv?.length) return;
  const { ids: made } = await actions.run('model.copyToStoreys', { ids, levels: lv });
  shell().toast(`${made.length} element(s) copied.`);
});
def('selectAllVisible', 'Select All in View', 'select', () => {
  const dl = shell().activeView?.displayList?.();
  // what a click could select: not the background storey (unless switched on), pinned elements, links or PDFs that are switched off
  if (dl?.byId) shell().setSelection([...dl.byId.keys()].filter((id) => { const e = app.doc.el(id); return !!e && !e.viewId?.startsWith?.('x') && !!dl.byId?.get(id)?.some((it) => selectable(id, it)); }));
});
def('filterSelection', 'Filter Selection', 'filter', () => filterSelection(), { keys: ['SF'], path: 'Edit > Select' });
// what a click or a window can select (src/ui/selectable.js; the switches at the right of the status bar)
for (const t of SEL_TOGGLES) def(t.key, `Select ${t.label.replace(/\b\w/g, (c) => c.toUpperCase())}`, t.icon, () => setSel(t.key, !selOn(t.key)), { path: 'Edit > Select' });
def('pin', 'Pin', 'pin', () => setPinned(true), { keys: ['PN'], path: 'Edit' });
def('unpin', 'Unpin', 'unpin', () => setPinned(false), { keys: ['UP'], path: 'Edit' });
def('rename', 'Rename', 'text', () => {
  const id = sel()[0];
  const el = app.doc.el(id);
  if (!el) return;
  if (el.cat === 'group') { if (el.typeId) groupUI.renameGroupType(el.typeId); return; } // F2 on a model group renames its type
  const key = el.cat === 'room' || el.cat === 'grid' || el.cat === 'level' || el.cat === 'refplane' ? 'name' : 'mark';
  app.dialogs.prompt('Rename', key === 'name' ? 'Name:' : 'Mark:', el[key] || '').then((v: string | null) => v != null && actions.run('model.rename', { id, name: v }));
});
def('createSimilar', 'Create Same Type', 'similar', () => {
  const el = app.doc.el(sel()[0]);
  if (!el) return;
  if (el.cat === 'group') { groupUI.placeGroupCommand(el.typeId); return; }
  if (el.typeId) app.toolTypes[el.cat] = el.typeId;
  app.commands.runForCat(el.cat, el);
}, { keys: ['CS'], path: 'Edit > Create' });
// model groups (src/model/groups.js, src/ui/groups.js)
def('createGroup', 'Create Group', 'group', () => groupUI.createGroupCommand(), { keys: ['GP'], path: 'Edit > Create' });
def('editGroup', 'Edit Group', 'editgroup', () => groupUI.editGroupCommand(), { keys: ['EG'], path: 'Selected: Groups > Group' });
def('ungroup', 'Ungroup', 'ungroup', () => groupUI.ungroupCommand(), { keys: ['UG'], path: 'Selected: Groups > Group' });
def('selectGroupInstances', 'Select All Copies', 'select', () => groupUI.selectInstancesCommand(), { path: 'Selected: Groups > Group' });
def('placeGroup', 'Place Group', 'group', () => groupUI.placeGroupCommand(), { path: 'Selected: Groups > Group' });
def('groupAdd', 'Add', 'groupadd', () => groupUI.groupAddCommand(), { path: 'Edit Group' });
def('groupRemove', 'Remove', 'groupremove', () => groupUI.groupRemoveCommand(), { path: 'Edit Group' });
def('finishGroup', 'Finish', 'finish', () => groupUI.finishGroupCommand(), { path: 'Edit Group' });
def('cancelGroup', 'Cancel', 'cancel', () => groupUI.cancelGroupCommand(), { path: 'Edit Group' });
def('matchType', 'Match Type', 'matchtype', tool(MatchTypeTool), { keys: ['MA'], path: 'Edit > Clipboard' });
def('props', 'Properties', 'props', () => shell().win.show('properties'), { keys: ['PP'], path: 'Edit > Properties' });
def('typeProps', 'Type Settings', 'typeprops', () => {
  const el = app.doc.el(sel()[0]);
  if (el?.cat === 'group') { shell().toast(`A group's type is its members: Edit Group${keyTip('EG')} changes them; rename or duplicate it under Groups in the Project Explorer.`); return; }
  const tId = el?.typeId || (app.tool?.typeCat && shell().toolType(app.tool.typeCat));
  if (tId) app.dialogs.typeProperties(tId, { assignTo: el ? sel().filter((id) => app.doc.el(id)?.cat === el.cat) : [] });
  else shell().toast('Select an element that has a type.', 'warn');
}, { path: 'Edit > Properties' });

// ---------------------------------------------------------------- annotate
def('measure', 'Measure', 'measure', tool(MeasureTool), { keys: ['MS'], path: 'Edit > Measure' });

// ---------------------------------------------------------------- view
def('view3d', '3D View', 'view3d', () => {
  let v = [...app.doc.c.views.values()].find((x) => x.kind === '3d' && isDefault3DName(x.name));
  if (!v) app.doc.run('3D View', () => { v = app.doc.add('views', view3d(app.doc)); });
  if (v) shell().openView(v.id);
}, { keys: ['3D'], path: 'Views > New Views' });
// walk through the model on foot, in first or third person (src/views/walk.js)
def('walk', 'Walk', 'walk', lazyFrom(() => import('../views/walk.js'), 'startWalk'), { keys: ['WK'], path: 'Views > Navigate' });
// from a spot in a plan ({ p, levelId, yaw }; the right-click menu's Walk from Here), or pick one
def('walkFrom', 'Walk from Here', 'walk', async (at) => {
  try { await (await import('../views/walk.js')).walkAt(at || {}); } catch (err) { console.error(err); shell().toast(`Could not start: ${(err as Error).message}`, 'err'); }
}, { path: 'Views > Navigate', typed: false });
def('newPlan', 'Floor Plan', 'planview', () => newPlans('floor'), { path: 'Views > New Views' });
def('newStructPlan', 'Structural Plan', 'splan', () => newPlans('structural'), { path: 'Views > New Views' });
def('newCeilingPlan', 'Ceiling Plan', 'rcp', () => newPlans('ceiling'), { path: 'Views > New Views' });
def('duplicateView', 'Duplicate View', 'duplicate', () => { const v = shell().activeView?.view; return v ? app.browser.duplicateView(v, false) : undefined; }, { path: 'Views > New Views' });
def('duplicateDetailing', 'Duplicate with Annotations', 'duplicate', () => { const v = shell().activeView?.view; return v ? app.browser.duplicateView(v, true) : undefined; }, { path: 'Views > New Views' });
// View Standards, Temporary Settings, Clip Zones, Duplicate as Part and Detach Part (src/ui/viewLinks.js)
defineViewCommands(def);
def('closeInactive', 'Close Other Views', 'closeinactive', () => shell().closeInactive(), { path: 'Views > Workspace' });
def('tileViews', 'Tile Views', 'tile', () => shell().win.tile(), { keys: ['WT'], path: 'Views > Workspace' });
// Minimal UI: one slim row of icons instead of the ribbon, or back (src/ui/ribbon.js)
def('minimalUI', 'Minimal UI', 'uimin', () => app.ribbon?.setMinimal(!app.ribbon.minimal), { keys: ['MU'], path: 'Views > Workspace' });
def('toolNames', 'Tool Names', 'uinames', () => app.ribbon?.setNames(!app.ribbon.namesIn(app.ribbon.layout)),
  { path: 'Views > Workspace', tip: 'Show the tools\' names with their icons, or the icons only' });
def('setupUI', 'Set Up the Interface...', 'uipalette', () => setupDialog(), { path: 'File' });
// the 3D views' navigation cube, a walk's bar, map and cross, grips and markers, hidden or shown together
def('overlays3d', '3D View Overlays', 'overlays', lazyFrom(() => import('../views/view3d.js'), 'toggleOverlays'), { keys: ['F8'], path: 'Views > Workspace' });
def('commandLine', 'Command Line', 'cmdline', () => { const on = !app.cmdline?.on; app.cmdline?.setOn(on); shell().toast(on ? 'Command line on: type a command and press Enter or Space.' : `Command line off. Settings > Command line${keyTip('CI')} turns it on again.`); }, { keys: ['CI'], path: 'Views > Workspace' });
def('tabViews', 'Tab Views', 'tabviews', () => shell().win.tabs(), { keys: ['TW'], path: 'Views > Workspace' });
def('popOutView', 'Open View in New Window', 'popout', () => { const v = shell().activeView; if (v) shell().win.popOut(v.id); }, { path: 'Views > Workspace' });
// panels: each button opens its panel at its default spot, or closes it wherever it is
for (const [id, label, ic] of [['properties', 'Properties', 'props'], ['browser', 'Project Explorer', 'folder'], ['tree', 'Model Tree', 'tree'], ['categories', 'Layers', 'vg'], ['types', 'Types', 'family'], ['settings', 'Settings', 'snaps']]) {
  def(`panel.${id}`, label, ic, () => shell().win.toggle(id), { path: 'Views > Panels', panel: id });
}
def('resetLayout', 'Reset Layout', 'tile', () => shell().win.reset(), { path: 'Views > Panels' });
def('vg', 'Graphic Settings', 'vg', () => { const v = shell().activeView?.view; if (v) app.dialogs.visibilityGraphics(v.id); }, { keys: ['VV', 'VG'], path: 'Views > Display' });
// Line styles and dash patterns, view filters and Graphic Override (ui/graphics.js). Line Styles and
// Dash Patterns are large buttons on Settings > Lines (File & Settings mode) and small ones on Drafting >
// Lines & Hatch; `also` are other names search and the command line find them by.
def('viewFilters', 'Filters', 'filters', lazyFrom(graphics, 'filtersDialog'), { path: 'Views > Display' });
def('lineStyles', 'Line Styles', 'linestyles', lazyFrom(graphics, 'lineStylesDialog'), { path: 'File & Settings > Settings > Lines', also: ['Line Weights', 'Line Colours', 'Pens'], tip: 'the weight, colour and dash pattern 2D and 3D lines are drawn with' });
def('linePatterns', 'Dash Patterns', 'linepatterns', lazyFrom(graphics, 'linePatternsDialog'), { path: 'File & Settings > Settings > Lines', also: ['Line Patterns', 'Line Types', 'Linetypes'], tip: 'the patterns of dashes, dots and spaces that line styles draw with' });
def('overrideElement', 'Graphic Override: Element', 'ovelement', lazyFrom(graphics, 'overrideByElement'), { keys: ['EOD'], path: 'Edit > Show & Hide' });
def('overrideCategory', 'Graphic Override: Layer', 'ovcategory', lazyFrom(graphics, 'overrideByCategory'), { keys: ['VOG'], path: 'Edit > Show & Hide' });
def('overrideFilter', 'Graphic Override: Filter', 'ovfilter', lazyFrom(graphics, 'overrideByFilter'), { path: 'Edit > Show & Hide' });
def('viewRange', 'Plan Cut Range', 'planview', () => { const v = shell().activeView?.view; if (v?.kind === 'plan') app.dialogs.viewRange(v.id); else shell().toast('Plan Cut Range applies to plan views.', 'warn'); }, { keys: ['VR'], path: 'Views > Display' });
def('thinLines', 'Hairlines', 'thinlines', () => { app.thinLines = !app.thinLines; for (const c of shell().controllers.values()) c.schedule?.(true); app.viewbar.refresh(); }, { keys: ['TL'], path: 'Views > Display' });
def('zoomFit', 'Zoom to Fit', 'zoomfit', () => { const v = shell().activeView; v?.zoomToFit?.(); }, { keys: ['ZF', 'ZE', 'ZA'] });
def('zoomOut', 'Zoom Out (2x)', 'zoomfit', () => {
  const v = shell().activeView;
  if (!v) return;
  const x = (v.W ?? 0) / 2, y = (v.H ?? 0) / 2;
  if (v.zoomAt) v.zoomAt(x, y, 0.5); else v.zoom?.(0.5, x, y);
}, { keys: ['ZO', 'ZV'] });
def('zoomSel', 'Zoom to Selection', 'zoomfit', () => zoomToSelection(), { keys: ['ZS'] });
// a clipping box 300 mm clear of the elements, or null when none of them has 3D geometry
function boxAround(ids: string[]) {
  let bb = null, z0 = Infinity, z1 = -Infinity;
  for (const id of ids) { const g = app.regen.get(id); if (g?.bbox) { bb = G.bboxUnion(bb, g.bbox); z0 = Math.min(z0, g.z0); z1 = Math.max(z1, g.z1); } }
  return bb ? { min: [bb.minX - 300, bb.minY - 300, z0 - 300], max: [bb.maxX + 300, bb.maxY + 300, z1 + 300] } : null;
}
// Clipping Box: the 3D view's box on or off (the view bar's button); turned on with elements
// selected, it fits them.
def('sectionBox', 'Clipping Box', 'sectionbox', () => {
  const v = shell().activeView;
  if (v?.kind !== '3d') { shell().toast(`The Clipping Box works in 3D views. Select elements and use Clip to Selection${keyTip('BX')} to see them in 3D.`, 'warn'); return; }
  const box = v.view?.sectionBox ? null : boxAround(sel()) || defaultSectionBox();
  app.doc.run('Clipping Box', () => app.doc.patch('views', v.id, { sectionBox: box }));
  if (box) shell().setSelection([`sbox:${v.id}`]);
}, { path: 'Views > 3D' });
// Clip to Selection (BX): from any view, the selection in the 3D view (made if the project has
// none) inside a clipping box around it. Without a selection in a 3D view it toggles the box.
def('selectionBox', 'Clip to Selection', 'sectionbox', () => {
  const ids = sel();
  let v = shell().activeView;
  if (!ids.length) {
    if (v?.kind === '3d') { app.commands.run('sectionBox'); return; }
    shell().toast(`Select elements first: Clip to Selection${keyTip('BX')} shows them in the 3D view inside a clipping box.`, 'warn');
    return;
  }
  const box = boxAround(ids);
  if (!box) { shell().toast('The selection has nothing to show in 3D (annotations only).', 'warn'); return; }
  if (v?.kind !== '3d') {
    app.commands.run('view3d');
    v = shell().activeView;
    if (v?.kind !== '3d') return;
  }
  app.doc.run('Clip to Selection', () => app.doc.patch('views', v.id, { sectionBox: box }));
  // the elements stay selected, to inspect them; the view zooms to them once it has its size
  shell().setSelection(ids);
  const target = v;
  requestAnimationFrame(() => requestAnimationFrame(() => target.zoomToFit?.(new Set(ids))));
}, { keys: ['BX'], path: 'Edit > Show & Hide' });

// ---------------------------------------------------------------- temporary hide / isolate, hide in view
// (walk: true: their shortcuts work while walking too, src/views/walk.js)
def('tempHideElements', 'Hide Temporarily: Elements', 'hide', () => tempOp('hideIds'), { keys: ['HH'], walk: true });
def('isolateElements', 'Isolate Temporarily: Elements', 'isolate', () => tempOp('isoIds'), { keys: ['HI'], walk: true });
def('tempHideCategory', 'Hide Temporarily: Layer', 'hide', () => tempOp('hideCats'), { keys: ['HC'], walk: true });
def('isolateCategory', 'Isolate Temporarily: Layer', 'isolate', () => tempOp('isoCats'), { keys: ['IC'], walk: true });
def('resetTemp', 'Show All Again', 'isolate', () => shell().setTemp(null), { keys: ['HR'], walk: true });
def('hideElements', 'Hide in This View: Elements', 'hide', () => {
  const v = shell().activeView?.view;
  const ids = sel();
  if (!v || !ids.length) return;
  shell().setSelection([]);
  return actions.run('views.hide', { view: v.id, ids });
}, { keys: ['EH'], path: 'Edit > Show & Hide', walk: true });
def('hideCategory', 'Hide in This View: Layer', 'hide', () => {
  const v = shell().activeView?.view;
  const cats = new Set(sel().map((id) => catOf(app.doc.el(id))));
  if (!v || !cats.size) return;
  shell().setSelection([]);
  return actions.run('views.hideLayers', { view: v.id, cats: [...cats] });
}, { keys: ['VH'], path: 'Edit > Show & Hide', walk: true });
def('unhideAll', 'Show Hidden Elements', 'reveal', () => {
  const v = shell().activeView?.view;
  if (!v?.hidden?.length) { shell().toast('No elements are hidden in this view.'); return; }
  return actions.run('views.unhide', { view: v.id });
}, { keys: ['RH'], walk: true });

// ---------------------------------------------------------------- modify
def('move', 'Move', 'move', tool(MoveTool, false), { keys: ['MV'], path: 'Edit > Transform' });
def('copy', 'Copy', 'copy', tool(MoveTool, true), { keys: ['CO', 'CC'], path: 'Edit > Transform' });
def('rotate', 'Rotate', 'rotate', tool(RotateTool), { keys: ['RO'], path: 'Edit > Transform' });
def('mirrorPick', 'Mirror by Edge', 'mirrorpick', tool(MirrorTool, false), { keys: ['MM'], path: 'Edit > Transform' });
def('mirrorDraw', 'Mirror by Line', 'mirrordraw', tool(MirrorTool, true), { keys: ['DM'], path: 'Edit > Transform' });
def('array', 'Array', 'array', tool(ArrayTool), { keys: ['AR'], path: 'Edit > Transform' });
def('align', 'Align', 'align', tool(AlignTool), { keys: ['AL'], path: 'Edit > Transform' });
def('trim', 'Join Corner', 'trim', tool(TrimTool, false), { keys: ['TR'], path: 'Edit > Transform' });
def('trimSingle', 'Trim or Extend', 'trimsingle', tool(TrimTool, true), { path: 'Edit > Transform' });
def('split', 'Split', 'split', tool(SplitTool), { keys: ['SL'], path: 'Edit > Transform' });
def('offset', 'Offset', 'offset', tool(OffsetTool), { keys: ['OF'], path: 'Edit > Transform' });
def('editBoundary', 'Edit Outline', 'editboundary', () => {
  const el = app.doc.el(sel()[0]);
  const v = shell().activeView;
  if (!el || !v || (v.kind !== 'plan' && !(el.cat === 'region' && el.viewId === v.id) && !(v.kind === '3d' && sketchEditsIn3d(el)))) return;
  shell().editElement(el.id, v, { sx: 0, sy: 0 });
});
def('flipWall', 'Flip Orientation', 'flip', () => actions.run('model.flip', { ids: sel() }));
def('goToView', 'Go to View', 'section', () => { const id = [...app.selection].find((x) => app.doc.view(x)); if (id) shell().openView(id); });

// ---------------------------------------------------------------- snaps (one-shot overrides)
for (const [k, kind, label] of [['SE', 'end', 'Snap to Endpoints'], ['SM', 'mid', 'Snap to Midpoints'], ['SI', 'int', 'Snap to Intersections'], ['SC', 'center', 'Snap to Centers'], ['SN', 'near', 'Snap to Nearest'], ['SP', 'perp', 'Snap to Perpendicular'], ['SO', 'off', 'Snaps Off']] as const) {
  def(`snap-${kind}`, label, 'snaps', () => { app.snapOverride = kind; shell().setPrompt(`${label} for the next pick.`); }, { keys: [k] });
}
def('snap-reset', 'Turn Override Off', 'snaps', () => { app.snapOverride = null; shell().setPrompt('Snap override off.'); }, { keys: ['SS'] });

// ---------------------------------------------------------------- manage
def('materials', 'Materials', 'materials', () => app.dialogs.materials(), { keys: ['MT'], path: 'File > Settings' });
def('units', 'Units', 'units', () => app.dialogs.projectUnits(), { keys: ['UN'], path: 'File > Settings' });
def('projectInfo', 'Project Details', 'projinfo', () => app.dialogs.projectInfo(), { path: 'File > Settings' });
def('openingView', 'Opening View', 'opening', () => app.dialogs.openingView(), { path: 'File > Settings' });
def('snapsSettings', 'Snaps', 'snaps', () => snapSettings(), { path: 'File > Settings' });
def('purge', 'Remove Unused', 'purge', () => purge(), { path: 'File > Settings' });
def('warnings', 'Model Checks', 'warnings', () => app.files.reviewWarnings(), { path: 'File > Checks' });
def('selectById', 'Select by ID', 'select', async () => {
  const id = await app.dialogs.prompt('Select by ID', 'Element ID:', '');
  if (id && app.doc.el(id.trim())) { shell().setSelection([id.trim()]); zoomToSelection(); } else if (id) shell().toast('No element with that ID.', 'err');
}, { path: 'File > Checks' });
def('addLevelHere', 'Add Storey Above', 'level', () => actions.run('model.addStorey', {}));

// ---------------------------------------------------------------- helpers
function clipboard(cut: boolean) {
  const ids = sel();
  if (!ids.length) { shell().toast('Select elements first.', 'warn'); return; }
  // include hosted inserts and tags of the copied elements (an annotation that goes with its host: withHostOnly)
  const set = new Set(ids);
  for (const e of app.doc.elements()) if ((!e.viewId || withHostOnly(e)) && hostsOf(e).some((h) => set.has(h))) set.add(e.id);
  // what a class carries beside the element (ops.clip): a custom object its definition, so it can still be pasted after Cut
  const els = [...set].map((id) => app.doc.el(id)).filter((e) => e !== undefined).map((rec) => {
    const e = structuredClone(rec), carry = clips.get(e.cat)?.carry;
    return carry ? { ...e, carried: carry(e, { doc: app.doc }) } : e;
  });
  let bb = null;
  for (const id of set) { const g = app.regen.get(id); if (g?.bbox) bb = G.bboxUnion(bb, g.bbox); }
  const v = activePlan();
  // (outside a plan: the storey of the first copied that has one, a wall's its base)
  app.clip = { els, ref: bb ? [bb.minX, bb.minY] : [0, 0], levelId: v?.view.levelId || els.map((e) => e.levelId || e.baseLevel).find(Boolean) };
  if (cut) { app.doc.run('Cut', () => deleteElements([...set])); shell().setSelection([]); }
  shell().setPrompt(`${els.length} element(s) ${cut ? 'cut' : 'copied'} to the clipboard. Ctrl+V pastes; Paste in Place is on the Edit tab.`);
}

function setPinned(on: boolean) {
  const ids = sel();
  if (!ids.length) return undefined;
  return actions.run('model.setPinned', { ids, pinned: on });
}

function tempOp(kind: 'hideIds' | 'isoIds' | 'hideCats' | 'isoCats') {
  const v = shell().activeView;
  const ids = sel();
  if (!v || !ids.length) { shell().toast('Select elements first.', 'warn'); return; }
  const cur = v.temp || {};
  const next = { ...cur };
  if (kind === 'hideIds') next.hideIds = new Set([...(cur.hideIds || []), ...ids]);
  if (kind === 'isoIds') next.isoIds = new Set(ids);
  if (kind === 'hideCats') next.hideCats = new Set([...(cur.hideCats || []), ...ids.map((id) => catOf(app.doc.el(id))).filter((c) => c !== undefined)]);
  if (kind === 'isoCats') next.isoCats = new Set(ids.map((id) => catOf(app.doc.el(id))).filter((c) => c !== undefined));
  shell().setTemp(next);
  shell().setSelection([]);
}

function zoomToSelection() {
  const v = shell().activeView;
  const ids = sel();
  if (!v || !ids.length) return;
  if (v.kind === '3d') { v.zoomToFit?.(new Set(ids)); return; }
  let bb = null;
  for (const id of ids) { const g = app.regen.get(id); if (g?.bbox) bb = G.bboxUnion(bb, g.bbox); }
  if (bb && v.zoomToBounds) v.zoomToBounds({ minX: bb.minX - 1000, minY: bb.minY - 1000, maxX: bb.maxX + 1000, maxY: bb.maxY + 1000 });
}

// (the action views.newPlan: src/model/actions.js; with every storey planned, the open plan's storey gets a copy)
async function newPlans(sub: 'floor' | 'structural' | 'ceiling') {
  const level = activePlan()?.view.levelId;
  const { viewId } = await actions.run('views.newPlan', { kind: sub, ...(level ? { level } : {}) });
  shell().openView(viewId);
}

function snapSettings() {
  const S = app.snaps;
  const kinds = [['enabled', 'Snaps On'], ['end', 'Endpoints'], ['mid', 'Midpoints'], ['int', 'Intersections'], ['center', 'Centers'], ['perp', 'Perpendicular'], ['near', 'Nearest'], ['angle', 'Angular increments (15°)'], ['length', 'Length increments (by zoom)']] as const;
  app.dialogs.modal({
    title: 'Snaps', width: 360,
    build: (b: HTMLElement) => {
      for (const [k, lab] of kinds) {
        const c = document.createElement('input');
        c.type = 'checkbox';
        c.checked = S[k] !== false;
        c.onchange = () => { S[k] = c.checked; app.prefs.snaps = S; };
        const row = document.createElement('div');
        row.className = 'row';
        const l = document.createElement('label');
        l.style.width = 'auto';
        l.append(c, ` ${lab}`);
        row.append(l);
        b.append(row);
      }
      const n = document.createElement('div');
      n.className = 'note';
      n.textContent = 'Overrides for one pick: SE endpoints, SM midpoints, SI intersections, SC centers, SN nearest, SP perpendicular, SO off. Hold Alt to ignore snaps.';
      b.append(n);
    },
    buttons: [{ label: 'Close', primary: true }],
  });
}

function purge() {
  // (the action model.removeUnused: src/model/actions.js; it says first what would go)
  return actions.run('model.removeUnused', { check: true }).then(({ types, files }) => {
    const what = [types.length ? `${types.length} unused type(s)` : '', files.length ? `${files.length} imported file(s) no PDF uses` : ''].filter(Boolean).join(' and ');
    return app.dialogs.confirm(what ? `Remove ${what}? This can be undone.` : 'Nothing to remove.').then((ok: boolean) => {
      if (!ok || !what) return undefined;
      return actions.run('model.removeUnused', {}).then(() => shell().toast(`${what[0].toUpperCase()}${what.slice(1)} removed.`));
    });
  });
}

// Colour Fill: the project's colour fills, and the legend of a plan's (src/ui/colourFillUI.js, src/tools/fillLegendTool.js)
def('colourFills', 'Colour Fills', 'colourfill', (id) => colourFillsDialog(typeof id === 'string' ? { id } : {}), { keys: ['CF'], path: 'Document > Colour Fill' });
def('colourFillLegend', 'Colour Fill Legend', 'filllegend', tool(FillLegendTool), { path: 'Document > Colour Fill' });

// ---------------------------------------------------------------- registry API
// The interface's own helpers, beside the registry's (src/kernel/commands.js).
Object.assign(commands, {
  // Start the placement tool for a class (Create Same Type).
  runForCat(this: typeof commands, cat: string, el?: ElementRecord) {
    const map: Record<string, string> = { furniture: 'component', room: 'room', fillLegend: 'colourFillLegend' };
    // a plugin's command says what it creates, and with `makes(el)` which of a class's elements it is for (a strip footing, a raft)
    const made = commands.all().filter((c) => c.creates === cat);
    const id = map[cat] || ((el && made.find((c) => c.makes?.(el))) || made.find((c) => !c.makes) || made[0])?.id;
    if (id) this.run(id);
  },
  nudge(d: Pt) {
    const ids = sel().filter((id) => !isPinned(id)); // (what a pinned group holds stays with it)
    if (!ids.length) return;
    app.doc.run('Nudge', () => moveElements(ids, d));
  },
  nudgeUp(dz: number) {
    const ids = sel().filter((id) => !isPinned(id));
    if (!ids.length) return;
    app.doc.run('Nudge', () => raiseElements(ids, dz));
  },
});

export { commands };
