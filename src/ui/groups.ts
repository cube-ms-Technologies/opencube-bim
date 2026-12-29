// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Groups in the interface: Create Group, Edit Group (with Add, Remove, Finish and Cancel on
// the ribbon), Ungroup, Select Same Type, Place, the group outline on the selection, and the
// Project Explorer's Groups node. The model side is src/model/groups.js.
import * as G from '../core/geom.js';
import { app, shell } from '../ctx.js';
import { keyTip } from './controls.js';
import { Tool, opt } from '../tools/tool.js';
import * as M from '../model/groups.js';
import { icon } from './icons.js';
import type { ChangeEvent } from '../model/doc.js';
import type { TypeRecord } from '../plugin-api/declared.js';
import type { PointerInput } from '../plugin-api/tools.js';
import type { OverlayGfx, ViewController } from '../tools/tool.js';
import type { Browser } from './browser.js';
import type { Panel, RibbonContext } from './ribbon.js';

/** A pointer event as these tools take it (src/plugin-api/tools.ts). */
type Pointer = PointerInput;
/** A plan view as these tools and the overlay use it (src/tools/tool.js): its record, scale, the elements under a point, the one under the pointer, and where the pointer is. */
type PlanCtl = ViewController;
/** What an overlay draws with (src/views/painter.js): polylines, circles, lines and text, in model mm. */
type Painter = OverlayGfx;
/** What Finish answers: the group and how many copies changed, or empty: true when no member is left. */
type Finished = { gid: string; left: string[]; instances: number; empty?: false } | { empty: true; gid?: never; left?: never; instances?: never };

const sel = (): string[] => [...app.selection].filter((id) => app.doc.el(id));
const typeName = (id: string | undefined): string => app.doc.type(id)?.name || 'Group';

// ---------------------------------------------------------------- commands
export async function createGroupCommand() {
  const ids = sel();
  if (!ids.length) { shell().toast(`Select the elements to group first, then Create Group${keyTip('GP')}.`, 'warn'); return; }
  const { ids: members, left } = M.groupableSet(ids);
  if (!members.length) { shell().toast('Those cannot go into a group: storeys, grids, annotation and links stay out.', 'warn'); return; }
  const name = await app.dialogs.prompt('Create Group', 'Name:', M.nextGroupName());
  if (!name) return;
  if (M.groupTypes().some((t) => t.name === name)) { shell().toast(`There is already a group called "${name}".`, 'err'); return; }
  const v = shell().activeView;
  let res!: ReturnType<typeof M.createGroup>;
  app.doc.run('Create Group', () => { res = M.createGroup(ids, { name, levelId: v?.kind === 'plan' ? v.view?.levelId ?? null : null }); });
  if (!res) return;
  shell().setSelection([res.group.id]);
  shell().setPrompt(`Group "${name}" created with ${members.length} element${members.length === 1 ? '' : 's'}. Copy it to make more copies; Edit Group${keyTip('EG')} changes them all.`);
  if (left.length) shell().toast(`${left.length} element${left.length === 1 ? ' was' : 's were'} left out: annotation, storeys, grids, links, and doors or windows without their wall cannot go into a group.`, 'warn');
}

export function editGroupCommand(gid?: string | null) {
  if (M.editingGroup()) { shell().toast('Finish or cancel the group you are editing first.', 'warn'); return; }
  gid = gid && app.doc.el(gid)?.cat === 'group' ? gid : M.selectedGroup([...app.selection]);
  if (!gid) { shell().toast('Select one group to edit.', 'warn'); return; }
  const ge = M.beginGroupEdit(gid);
  if (!ge) return;
  // another project opening ends the editing; views opened meanwhile get the frame too
  const offs = [app.bus?.on('docattach', () => M.endGroupEdit()), app.bus?.on('viewactivate', () => syncFrames())];
  ge.onEnd = () => { for (const off of offs) off?.(); refreshUI(); };
  shell().setTool(null);
  shell().setSelection([]);
  refreshUI();
  const n = M.instancesOf(ge.typeId).length;
  shell().setPrompt(`Editing group "${typeName(ge.typeId)}"${n > 1 ? ` (${n} copies follow when you finish)` : ''}: move, change or delete its members; Add and Remove on the ribbon; Finish (or Cancel) when done.`);
}

export function finishGroupCommand() {
  const ge = app.groupEdit;
  if (!ge) return;
  const res: Finished | null = M.finishGroupEdit();
  if (res?.empty) { shell().toast('A group needs at least one element: Add one, or Cancel.', 'warn'); return; }
  refreshUI();
  if (res) {
    shell().setSelection([res.gid]);
    shell().setPrompt(`Group "${typeName(ge.typeId)}" updated${res.instances > 1 ? `: all ${res.instances} copies changed` : ''}.`);
    if (res.left?.length) shell().toast(`${res.left.length} door(s) or window(s) left the group with their wall.`, 'warn');
  }
}

export function cancelGroupCommand() {
  const gid = M.cancelGroupEdit();
  refreshUI();
  if (gid && app.doc.el(gid)) shell().setSelection([gid]);
  shell().setPrompt('Group editing cancelled.');
}

export function ungroupCommand() {
  const groups = M.topUnits(sel()).filter((id) => app.doc.el(id)?.cat === 'group');
  if (!groups.length) { shell().toast('Select a group to ungroup.', 'warn'); return; }
  const kids: string[] = [];
  app.doc.run('Ungroup', () => { for (const g of groups) kids.push(...M.ungroup(g)); });
  shell().setSelection(kids);
  shell().setPrompt(`${groups.length === 1 ? 'Group' : `${groups.length} groups`} ungrouped: ${kids.length} element${kids.length === 1 ? '' : 's'}.`);
}

export function selectInstancesCommand(typeId?: string) {
  typeId = typeId || app.doc.el(M.selectedGroup([...app.selection]))?.typeId;
  if (!typeId) { shell().toast('Select a group first.', 'warn'); return; }
  const ids = M.instancesOf(typeId).map((g) => g.id);
  shell().setSelection(ids);
  shell().setPrompt(`${ids.length} cop${ids.length === 1 ? 'y' : 'ies'} of "${typeName(typeId)}" selected.`);
}

/** Add (Edit Group): selected elements outside the group join it, or pick them. */
export function groupAddCommand() {
  if (!M.editingGroup()) { shell().toast('Add works while editing a group (Edit Group, EG).', 'warn'); return; }
  shell().setTool(new GroupPickTool('add'));
}

/** Remove (Edit Group): the selected members leave the group, or pick them. */
export function groupRemoveCommand() {
  const ge = M.editingGroup();
  if (!ge) { shell().toast('Remove works while editing a group (Edit Group, EG).', 'warn'); return; }
  const ids = M.topUnits(sel()).filter((id) => app.doc.el(id)?.groupId === ge);
  if (ids.length) {
    app.doc.run('Remove from Group', () => M.removeFromGroup(ge, ids));
    shell().setSelection([]);
    return;
  }
  shell().setTool(new GroupPickTool('remove'));
}

export function placeGroupCommand(typeId?: string) {
  typeId = typeId || app.doc.el(M.selectedGroup([...app.selection]))?.typeId || M.groupTypes()[0]?.id;
  if (!typeId) { shell().toast(`There is no group to place yet: select elements and Create Group${keyTip('GP')}.`, 'warn'); return; }
  shell().setTool(new GroupPlaceTool(typeId));
}

// Views, ribbon, browser and Properties after editing starts or stops.
function refreshUI() {
  for (const c of shell().controllers?.values?.() || []) { c.invalidate?.(); c.schedule?.(true); }
  syncFrames();
  app.ribbon?.refreshContext();
  app.props?.refresh();
  app.browser?.refresh();
}

// A frame around each view while a group is edited (like Hide / Isolate Temporarily's).
function syncFrames() {
  const ge = M.editingGroup();
  for (const c of shell().controllers?.values?.() || []) {
    c.el?.querySelector?.('.group-edit-frame')?.remove();
    if (!ge || !c.el) continue;
    const f = document.createElement('div');
    f.className = 'group-edit-frame';
    const s = document.createElement('span');
    s.textContent = `Edit Group: ${typeName(app.groupEdit?.typeId)}`;
    f.append(s);
    c.el.appendChild(f);
  }
}

// ---------------------------------------------------------------- ribbon
/** The contextual tab while a group is edited: its Edit Group panel follows whatever else is on it. */
export function groupEditContext(ctx: RibbonContext | null, modifyPanels: readonly Panel[] | null | undefined): RibbonContext | null {
  if (!M.editingGroup()) return ctx;
  const panel = { title: 'Edit Group', context: true, items: ['groupAdd', 'groupRemove', 'finishGroup', 'cancelGroup'] };
  if (ctx) return { ...ctx, panels: [...ctx.panels, panel] };
  return { title: 'Editing Group', panels: [...(modifyPanels || []).slice(0, 4), panel] };
}

// ---------------------------------------------------------------- overlay
// Selected groups show a dashed outline and their origin; the group being edited is outlined in amber.
export function drawGroupOverlay(g: Painter, v: PlanCtl) {
  const d = app.doc;
  if (!d || v.kind !== 'plan') return;
  const ge = M.editingGroup();
  const show = new Set(M.topUnits([...app.selection]).filter((id) => d.el(id)?.cat === 'group'));
  if (ge) show.add(ge);
  for (const gid of show) {
    const bb = M.groupBBox(gid), grp = d.el(gid);
    if (!bb || !grp) continue;
    const pad = 8 / v.k;
    const color = gid === ge ? '#c98500' : '#1f6fe5';
    g.pl([[bb.minX - pad, bb.minY - pad], [bb.maxX + pad, bb.minY - pad], [bb.maxX + pad, bb.maxY + pad], [bb.minX - pad, bb.maxY + pad]], true, { dash: [7, 4], w: 1.3, color });
    const o = grp.p || [0, 0];
    const r = 7 / v.k;
    g.circle(o, 0, { px: 5, w: 1.5, color, fill: 'rgba(255,255,255,0.85)' });
    g.line(G.add(o, [-r * 1.6, 0]), G.add(o, [r * 1.6, 0]), { w: 1.3, color });
    g.line(G.add(o, [0, -r * 1.6]), G.add(o, [0, r * 1.6]), { w: 1.3, color });
    g.text([bb.minX - pad, bb.maxY + pad + 9 / v.k], typeName(grp.typeId), { px: 11, align: 'left', color, bg: 'rgba(255,255,255,0.85)' });
  }
}

// ---------------------------------------------------------------- tools
// Edit Group > Add / Remove: click elements to take into the group or out of it. Esc stops.
export class GroupPickTool extends Tool {
  declare cursor: string;
  declare inSections: boolean;
  declare label: string;
  declare mode: 'add' | 'remove';
  declare name: string;
  constructor(mode: 'add' | 'remove') {
    super();
    this.mode = mode;
    this.name = mode === 'add' ? 'groupAdd' : 'groupRemove';
    this.label = mode === 'add' ? 'Add to Group' : 'Remove from Group';
    this.cursor = 'pointer';
    this.inSections = true;
  }
  start() {
    if (!M.editingGroup()) { this.exit(); return; }
    this.setPrompt(this.mode === 'add' ? 'Click elements to add to the group (a wall brings its doors and windows). Esc when done.' : 'Click members to take out of the group (they stay in the model). Esc when done.');
  }
  wantsSnap() { return false; }
  pick(e: Pointer, v: PlanCtl): string | null {
    const ge = M.editingGroup();
    if (!ge) return null;
    for (const c of v.hitTest(e.sx, e.sy)) {
      const el = app.doc.el(c.id);
      if (!el || el.id === ge) continue;
      const inside = M.isInside(c.id, ge);
      if (this.mode === 'add' && !inside && M.canGroup(el)) return M.unitOf(c.id);
      if (this.mode === 'remove' && inside) return M.unitOf(c.id);
    }
    return null;
  }
  onMove(e: Pointer, v: PlanCtl) { const id = this.pick(e, v); if (v.hover !== id) { v.hover = id; this.redraw(); } }
  onDown(e: Pointer, v: PlanCtl) { const id = this.pick(e, v); if (id) this.apply([id]); }
  onPick3d(ids: string[]) {
    const ge = M.editingGroup();
    if (!ge) return;
    const pick = ids.map((id) => M.unitOf(id)).find((id) => app.doc.el(id) && (this.mode === 'add' ? !M.isInside(id, ge) && id !== ge : M.isInside(id, ge)));
    if (pick) this.apply([pick]);
  }
  apply(ids: string[]) {
    const ge = M.editingGroup();
    if (!ge) { this.exit(); return; }
    let n: string[] = [];
    app.doc.run(this.mode === 'add' ? 'Add to Group' : 'Remove from Group', () => { n = this.mode === 'add' ? M.addToGroup(ge, ids) : M.removeFromGroup(ge, ids); });
    if (!n.length && this.mode === 'add') shell().toast('That cannot go into this group (a door or window goes in with its wall).', 'warn');
    this.redraw();
  }
}

// Place a group type: the origin goes where you click; Space turns it 90°. Esc stops.
export class GroupPlaceTool extends Tool {
  declare label: string;
  declare name: string;
  declare rot: number;
  declare typeId: string;
  constructor(typeId: string) {
    super();
    this.typeId = typeId;
    this.name = 'placeGroup';
    this.label = 'Group'; // the ribbon says "Placing: Group"
    this.rot = 0;
  }
  start() {
    if (this.view?.kind !== 'plan') { shell().toast('Open a plan view to place a group.', 'warn'); this.exit(); return; }
    this.setPrompt(`Click to place "${typeName(this.typeId)}" (its origin). Space turns it 90°. Esc when done.`);
  }
  options() {
    return [
      opt.select('Group:', this.typeId, M.groupTypes().map((t) => [t.id, t.name]), (v: string) => { this.typeId = v; this.redraw(); }),
      opt.button('Rotate 90°', () => { this.rot += Math.PI / 2; this.redraw(); }),
    ];
  }
  onKey(ev: KeyboardEvent) { if (ev.key === ' ') { ev.preventDefault?.(); this.rot += Math.PI * 0.5; this.redraw(); return true; } return false; }
  onMove() { this.redraw(); }
  onDown(e: Pointer, v: PlanCtl) {
    const levelId = v.view?.levelId;
    if (!levelId) return;
    let id!: string | null;
    app.doc.run('Place Group', () => { id = M.placeGroup(this.typeId, e.p, levelId, { rot: this.rot }); });
    if (id) { shell().setSelection([id]); shell().setPrompt(`Placed "${typeName(this.typeId)}". Click to place another, Esc when done.`); }
  }
  drawOverlay(g: Painter, v: PlanCtl) {
    if (!v.cursor) return;
    for (const l of M.previewLines(this.typeId, v.cursor, this.rot)) {
      if (l.pts.length === 1) g.circle(l.pts[0], 0, { px: 4 });
      else g.pl(l.pts, l.closed, { w: 1.2, dash: [5, 3] });
    }
    g.circle(v.cursor, 0, { px: 5, w: 1.5 });
  }
}

// ---------------------------------------------------------------- Project Explorer
let browserHooked = false;
// the counts follow groups being made, copied and deleted (the browser otherwise redraws for views); the
// listener is made out here, so that it keeps nothing of the Project Explorer it was first drawn in (its project)
function hookBrowser() {
  if (browserHooked || !app.bus) return;
  browserHooked = true;
  app.bus.on('docchange', (evt: ChangeEvent) => { if (evt.changes?.some((c) => c.coll === 'types' || (c.before || c.after)?.cat === 'group')) app.browser?.refresh(); });
}
/** Groups: one node per group type with its count of placed groups. */
export function browserGroups(browser: Browser, match: (text: string) => boolean): HTMLLIElement {
  hookBrowser();
  const types = M.groupTypes().filter((t) => match(t.name));
  const root = browser.group('groups', 'Groups', 'folder');
  const mg = browser.group('groups:model', 'Model', 'folder');
  const counts = new Map<string, number>();
  for (const g of app.doc.byCat('group')) { const tid = g.typeId; if (tid) counts.set(tid, (counts.get(tid) || 0) + 1); }
  for (const t of types) {
    const li = document.createElement('li');
    const node = document.createElement('div');
    node.className = 'node';
    node.dataset.groupType = t.id;
    const n = counts.get(t.id) || 0;
    node.innerHTML = `<span class="tw"></span>${icon('group', 14)}<span></span><span class="gcount"></span>`;
    node.children[2].textContent = t.name;
    node.children[3].textContent = ` (${n})`;
    node.title = `${n} cop${n === 1 ? 'y' : 'ies'}. Double-click to select them. Right-click for Rename, Duplicate, Delete, Select All Copies and Place.`;
    node.ondblclick = () => selectInstancesCommand(t.id);
    node.oncontextmenu = (e) => { e.preventDefault(); groupTypeMenu(e, t); };
    li.append(node);
    mg.ul.append(li);
  }
  root.ul.append(mg.li);
  return root.li;
}

/** Rename a group type (browser, or F2 with a group selected). */
export async function renameGroupType(typeId: string) {
  const t = app.doc.type(typeId);
  if (!t) return;
  const name = await app.dialogs.prompt('Rename Group', 'Name:', t.name);
  if (!name || name === t.name) return;
  if (M.groupTypes().some((x) => x.name === name)) { shell().toast(`There is already a group called "${name}".`, 'err'); return; }
  app.doc.run('Rename Group', () => app.doc.patch('types', t.id, { name }));
}

function groupTypeMenu(e: MouseEvent, t: TypeRecord) {
  const n = M.instancesOf(t.id).length;
  shell().menu(e.clientX, e.clientY, [
    { label: 'Select All Copies', disabled: !n, run: () => selectInstancesCommand(t.id) },
    { label: 'Place', run: () => placeGroupCommand(t.id) },
    '-',
    { label: 'Rename...', run: () => renameGroupType(t.id) },
    { label: 'Duplicate...', run: async () => {
      const name = await app.dialogs.prompt('Duplicate Group', 'Name:', `${t.name} 2`);
      if (!name) return;
      let nt!: ReturnType<typeof M.duplicateGroupType>;
      app.doc.run('Duplicate Group', () => { nt = M.duplicateGroupType(t.id, name); });
      if (nt) shell().setPrompt(`"${nt.name}" made. Right-click it and Place to put a copy in.`);
    } },
    { label: 'Delete', run: async () => {
      if (n && !(await app.dialogs.confirm(`Delete "${t.name}" and its ${n} cop${n === 1 ? 'y' : 'ies'} (with their members)? This can be undone.`))) return;
      if (M.editingGroup() && app.groupEdit?.typeId === t.id) M.cancelGroupEdit();
      app.doc.run('Delete Group', () => M.deleteGroupType(t.id));
      refreshUI();
    } },
  ]);
}
