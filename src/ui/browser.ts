// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Project Explorer: views by type, schedules, sheets and objects/types.
import { app, shell } from '../ctx.js';
import { viewKinds, explorerItems } from '../kernel/api.js';
import { icon } from './icons.js';
import { viewIcon } from './shell.js';
import { explorerKinds, explorerLabel, explorerCompare } from './explorerKinds.js';
import { esc } from './widgets.js';
import { CATS, TYPE_CATS } from '../model/categories.js';
import { deleteView, uniqueName } from '../model/ops.js';
import { actions } from '../kernel/actions.js';
import { browserGroups } from './groups.js';
import { openingViewId, setOpeningView } from '../model/openingView.js';
import { withParts, standardsNode, explorerViewItems } from './viewLinks.js';
import type { LevelRec, TypeRec, ViewRec } from '../model/doc.js';
import { entryIn } from '../core/lists.js';
import { part } from './dom.js';

/** An entry of a right-click menu (app.ui.menu, src/ui/shell.js): what it says and does (key: its shortcut), or '-' for a line. */
export type MenuItem = { label: string; run(): unknown; key?: string; disabled?: boolean } | '-';
/** A heading of the tree: its item, and the list its children go in. */
export interface TreeGroup { li: HTMLLIElement; ul: HTMLUListElement }

/**
 * What a command does with a view, as the Project Explorer's menu offers it: [{ label, command, arg }].
 * The kernel's own entry (Export to CSV for a schedule, Export PDF for any other view, at order 20) and
 * what plugins add for the view's kind (views.explorerItem), lowest order first; an entry shows only when
 * its command is there.
 */
export function explorerCommands(v: ViewRec): { label: string; command: string; arg: unknown }[] {
  const own = v.kind === 'schedule' ? { label: 'Export to CSV...', command: 'exportSchedule' } : { label: 'Export PDF', command: 'exportPDF' };
  return [{ ...own, order: 20 }, ...explorerItems.of(v.kind)].sort((a, b) => (a.order ?? 100) - (b.order ?? 100))
    .filter((e) => app.commands.get(e.command)).map((e) => ({ label: e.label, command: e.command, arg: e.arg ? e.arg(v) : v.id }));
}

/** Says to assistive technology whether an item that holds others is open: each fold, by a key or the pointer, ends here. */
function sayFold(li: HTMLElement) {
  if (li.querySelector(':scope > ul')) part(li, ':scope > .node').setAttribute('aria-expanded', String(!li.classList.contains('closed')));
}

export class Browser {
  declare active: string | null;
  declare closed: Set<string>;
  declare el: HTMLElement;
  /** The plans whose parts are folded under them (src/ui/viewLinks.js withParts). */
  declare foldedParts?: Set<string>;
  declare frame?: number;
  declare openHolders: Set<string>;
  declare query: string;
  declare selectedView?: string;
  constructor(el: HTMLElement) {
    this.el = el;
    this.closed = new Set(['fam', ...TYPE_CATS.map((c) => `fam:${c}`)]);
    this.openHolders = new Set(); // the views (sheets) whose placed views are showing (each starts folded)
    this.active = null;
    this.query = '';
  }

  setActive(id: string | null) { this.active = id; this.refresh(); }

  refresh() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.render(); });
  }

  render() {
    const doc = app.doc;
    if (!doc) return;
    const scroll = this.el.querySelector('.dock-body')?.scrollTop || 0;
    this.el.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'dock-head';
    head.innerHTML = `<span>Project Explorer - ${esc(doc.info.name || 'Project')}</span>`;
    const body = document.createElement('div');
    body.className = 'dock-body';
    const search = document.createElement('input');
    search.className = 'browser-search';
    search.placeholder = 'Search views and types';
    search.setAttribute('aria-label', 'Search views and types');
    search.value = this.query;
    search.oninput = () => { this.query = search.value; this.render(); this.el.querySelector<HTMLElement>('.browser-search')?.focus(); };
    search.onkeydown = (e) => e.stopPropagation();
    body.append(search);
    const tree = document.createElement('ul');
    tree.className = 'tree';
    const views = [...doc.c.views.values() as Iterable<ViewRec>].filter((v) => viewKinds.has(v.kind)); // (only kinds a loaded module can show)
    const lvOrder = new Map<string, number>(doc.levels().map((l: LevelRec, i: number) => [l.id, i]));
    const byLevel = (a: ViewRec, b: ViewRec) => (lvOrder.get(a.levelId ?? '') ?? 0) - (lvOrder.get(b.levelId ?? '') ?? 0) || a.name.localeCompare(b.name);
    const q = this.query.toLowerCase();
    const match = (s: unknown) => !q || String(s).toLowerCase().includes(q);
    const det = views.filter((v) => v.callout);
    const main = views.filter((v) => !v.callout && !v.partOf); // a plan's parts show under it (withParts)
    const viewGroups: [title: string, views: ViewRec[]][] = [
      ['Floor Plans', main.filter((v) => v.kind === 'plan' && v.sub === 'floor').sort(byLevel)],
      ['Ceiling Plans', main.filter((v) => v.kind === 'plan' && v.sub === 'ceiling').sort(byLevel)],
      ['Structural Plans', main.filter((v) => v.kind === 'plan' && v.sub === 'structural').sort(byLevel)],
      ['Site Plans', main.filter((v) => v.kind === 'plan' && v.sub === 'site').sort(byLevel)],
      ['Mechanical Plans', main.filter((v) => v.kind === 'plan' && v.sub === 'mechanical').sort(byLevel)],
      ['Plumbing Plans', main.filter((v) => v.kind === 'plan' && v.sub === 'plumbing').sort(byLevel)],
      ['Electrical Plans', main.filter((v) => v.kind === 'plan' && v.sub === 'electrical').sort(byLevel)],
      ['3D Views', main.filter((v) => v.kind === '3d')],
      ['Elevations', main.filter((v) => v.kind === 'section' && v.elevation)],
      ['Sections', main.filter((v) => v.kind === 'section' && !v.elevation)],
      ['Detail Views', det.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))],
      ['2D Views', main.filter((v) => v.kind === 'drafting').sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))],
      ['Legends', main.filter((v) => v.kind === 'legend').sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))],
    ];
    const viewsNode = this.group('views', 'Views', 'folder');
    for (const [title, list] of viewGroups) {
      const items = list.filter((v) => match(v.name));
      if (!items.length) continue;
      const g = this.group(`vg:${title}`, title, viewIcon(items[0])); // a group shows the icon of its views
      for (const v of items) g.ul.append(withParts(this, this.viewItem(v), v));
      viewsNode.ul.append(g.li);
    }
    tree.append(viewsNode.li);
    const stdNode = standardsNode(this, match); // View Standards (src/ui/viewLinks.js)
    if (stdNode) tree.append(stdNode);
    const scheds = views.filter((v) => v.kind === 'schedule' && match(v.name));
    const sNode = this.group('schedules', 'Schedules', 'folder');
    for (const v of scheds.sort((a, b) => a.name.localeCompare(b.name))) sNode.ul.append(this.viewItem(v));
    if (viewKinds.has('schedule')) tree.append(sNode.li); // (listed while the kind of view is there)
    // the kinds of view that have a heading of their own (a plugin's: sheets), listed while the kind is there
    for (const [kind, def] of explorerKinds()) {
      const { folder, one } = def.explorer;
      const label = explorerLabel(def);
      const list = views.filter((v) => v.kind === kind && match(label(v))).sort(explorerCompare(def));
      const node = this.group(folder.toLowerCase(), folder, 'folder');
      if (def.holds) {
        part<HTMLElement>(node.li, ':scope > .node').oncontextmenu = (e) => {
          e.preventDefault();
          shell().menu(e.clientX, e.clientY, [
            { label: `Show the Views on Every ${one}`, run: () => this.foldHolders(kind, true) },
            { label: `Fold Every ${one}`, run: () => this.foldHolders(kind, false) },
          ]);
        };
      }
      for (const s of list) {
        const li = this.viewItem(s, label(s));
        const placed = (def.holds?.(s, doc) || []).map((id) => doc.view(id)).filter(Boolean) as ViewRec[];
        if (placed.length) {
          // the views placed on it fold under it: its arrow opens and closes them
          const ul = document.createElement('ul');
          for (const v of placed) ul.append(this.viewItem(v));
          li.append(ul);
          this.foldable(li, () => this.openHolders.has(s.id) || !!q, (open) => { if (open) this.openHolders.add(s.id); else this.openHolders.delete(s.id); });
        }
        node.ul.append(li);
      }
      tree.append(node.li);
    }
    const fam = this.group('fam', 'Object Types', 'folder');
    for (const cat of TYPE_CATS) {
      const types = (doc.typesOf(cat) as TypeRec[]).filter((t) => match(`${t.family} ${t.name}`));
      if (!types.length) continue;
      const cg = this.group(`fam:${cat}`, CATS[cat].label, 'familycat');
      const fams = new Map<string, TypeRec[]>();
      for (const t of types) { entryIn(fams, t.family ?? '', () => []).push(t); }
      for (const [f, list] of fams) {
        const fg = this.group(`fam:${cat}:${f}`, f, 'family');
        for (const t of list) fg.ul.append(this.typeItem(t));
        cg.ul.append(fg.li);
      }
      fam.ul.append(cg.li);
    }
    tree.append(fam.li);
    tree.append(browserGroups(this, match)); // Groups and their types
    body.append(tree);
    this.el.append(head, body);
    body.scrollTop = scroll;
    this.treeKeys(tree);
  }

  /** Makes a view item with children fold: `isOpen()` says how it starts, `set(open)` remembers a change. */
  foldable(li: HTMLLIElement, isOpen: () => boolean, set: (open: boolean) => void) {
    const tw = part<HTMLElement>(li, ':scope > .node > .tw');
    tw.setAttribute('aria-hidden', 'true'); // (the item says itself whether it is open: sayFold)
    const show = (open: boolean) => {
      li.classList.toggle('closed', !open);
      tw.textContent = open ? '▼' : '▶'; tw.title = open ? 'Hide its views' : 'Show its views';
      sayFold(li);
    };
    show(isOpen());
    tw.onclick = (e) => { e.stopPropagation(); const open = li.classList.contains('closed'); set(open); show(open); };
    tw.ondblclick = (e) => e.stopPropagation();
  }

  // The tree from the keyboard: a tree of tree items, one of them in the Tab order (the open view's, or
  // the first); the arrows move between the items shown, Right opens a group and Left folds it (or goes up
  // to it), Enter opens a view (what a double click does), Space selects, and the context menu key, or
  // Shift+F10, brings up an item's menu.
  treeKeys(tree: HTMLUListElement) {
    tree.setAttribute('role', 'tree');
    tree.setAttribute('aria-label', 'Project Explorer');
    // (each li only holds a tree item and its group, so it is none to assistive technology, and the tree
    // item and the group of its children are what a screen reader reads)
    for (const li of tree.querySelectorAll('li')) li.setAttribute('role', 'none');
    for (const ul of tree.querySelectorAll('ul')) ul.setAttribute('role', 'group');
    const nodes = [...tree.querySelectorAll<HTMLElement>('.node')];
    const groupOf = (n: HTMLElement) => !!n.parentElement?.querySelector(':scope > ul');
    for (const n of nodes) {
      n.setAttribute('role', 'treeitem');
      n.tabIndex = -1;
      if (n.parentElement) sayFold(n.parentElement);
    }
    const first = nodes.find((n) => n.classList.contains('active')) || nodes[0];
    if (first) first.tabIndex = 0;
    tree.addEventListener('keydown', (e) => {
      const n = (e.target as HTMLElement).closest?.<HTMLElement>('.node');
      if (!n || !tree.contains(n)) return;
      const shown = nodes.filter((x) => x.getClientRects().length);
      const i = shown.indexOf(n);
      const to = (x: HTMLElement | null | undefined) => { if (!x) return; n.tabIndex = -1; x.tabIndex = 0; x.focus(); };
      const li = n.parentElement;
      if (!li) return;
      const group = groupOf(n), open = group && !li.classList.contains('closed');
      const toggle = () => n.click();
      let done = true;
      if (e.key === 'ArrowDown') to(shown[i + 1]);
      else if (e.key === 'ArrowUp') to(shown[i - 1]);
      else if (e.key === 'Home') to(shown[0]);
      else if (e.key === 'End') to(shown[shown.length - 1]);
      else if (e.key === 'ArrowRight') { if (group && !open) toggle(); else if (open) to(shown[i + 1]); }
      else if (e.key === 'ArrowLeft') { if (open) toggle(); else to(li.parentElement?.closest('li')?.querySelector(':scope > .node')); }
      else if (e.key === 'Enter') n.dispatchEvent(new MouseEvent(n.ondblclick ? 'dblclick' : 'click', { bubbles: true }));
      else if (e.key === ' ') n.click();
      else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) { const r = n.getBoundingClientRect(); n.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 24, clientY: r.bottom })); }
      else done = false;
      if (done) { e.preventDefault(); e.stopPropagation(); }
    });
  }

  /** Opens or folds every view of a kind that views are placed on (its heading's right-click menu: every sheet). */
  foldHolders(kind: string, open: boolean) {
    const others = [...this.openHolders].filter((id) => app.doc.view(id)?.kind !== kind);
    const these = open ? [...app.doc.c.views.values() as Iterable<ViewRec>].filter((v) => v.kind === kind).map((v) => v.id) : [];
    this.openHolders = new Set([...others, ...these]);
    this.render();
  }

  group(key: string, label: string, ic: string): TreeGroup {
    const li = document.createElement('li');
    if (!key.includes(':')) li.classList.add('tree-sec'); // a top-level group is a section heading
    if (this.closed.has(key) && !this.query) li.classList.add('closed');
    const node = document.createElement('div');
    node.className = 'node';
    node.innerHTML = `<span class="tw" aria-hidden="true">${li.classList.contains('closed') ? '▶' : '▼'}</span>${icon(ic, 14)}<span>${esc(label)}</span>`;
    node.onclick = () => {
      li.classList.toggle('closed');
      if (li.classList.contains('closed')) this.closed.add(key); else this.closed.delete(key);
      part(node, '.tw').textContent = li.classList.contains('closed') ? '▶' : '▼';
      sayFold(li);
    };
    const ul = document.createElement('ul');
    li.append(node, ul);
    return { li, ul };
  }

  viewItem(v: ViewRec, label?: string): HTMLLIElement {
    const li = document.createElement('li');
    const node = document.createElement('div');
    node.className = `node${v.id === this.active ? ' active' : ''}`;
    const opening = openingViewId(app.doc) === v.id;
    node.innerHTML = `<span class="tw"></span>${icon(viewIcon(v), 14)}<span>${esc(label || v.name)}</span>${opening ? '<span class="tree-badge" title="The project opens on this view (its Opening View)">Opens first</span>' : ''}`;
    node.draggable = !viewKinds.get(v.kind)?.holds; // (a view is dragged onto a sheet, and a sheet onto none)
    node.ondragstart = (e) => { const dt = e.dataTransfer; if (dt) { dt.setData('text/plain', `view:${v.id}`); dt.effectAllowed = 'copy'; } };
    node.onclick = () => { shell().setSelection([]); this.selectedView = v.id; app.props.refresh(); };
    node.ondblclick = () => shell().openView(v.id);
    node.oncontextmenu = (e) => { e.preventDefault(); this.viewMenu(e, v); };
    li.append(node);
    return li;
  }

  typeItem(t: TypeRec): HTMLLIElement {
    const li = document.createElement('li');
    const node = document.createElement('div');
    node.className = 'node';
    node.innerHTML = `<span class="tw"></span>${icon('objtype', 14)}<span>${esc(t.name)}</span>`;
    node.title = 'Double-click: Type Settings. Right-click for more.';
    node.onclick = () => { if (app.tool?.typeCat === t.cat) shell().setToolType(t.cat, t.id); };
    node.ondblclick = () => app.dialogs.typeProperties(t.id);
    node.oncontextmenu = (e) => {
      e.preventDefault();
      shell().menu(e.clientX, e.clientY, [
        { label: 'Type Settings...', run: () => app.dialogs.typeProperties(t.id) },
        { label: 'Place This Type', run: () => { app.toolTypes[t.cat] = t.id; app.commands.runForCat(t.cat); } },
        { label: 'Select Same Type: in Project', run: () => shell().setSelection([...app.doc.elements()].filter((e) => e.typeId === t.id).map((e) => e.id)) },
        { label: 'Duplicate...', run: () => this.duplicateType(t) },
        { label: 'Rename...', run: async () => { const n = await app.dialogs.prompt('Rename Type', 'Name:', t.name); if (n) app.doc.run('Rename Type', () => app.doc.patch('types', t.id, { name: n })); } },
        { label: 'Delete', run: () => this.deleteType(t) },
      ]);
    };
    li.append(node);
    return li;
  }

  async duplicateType(t: TypeRec) {
    const used = new Set((app.doc.typesOf(t.cat) as TypeRec[]).map((x) => x.name));
    const n = await app.dialogs.prompt('Duplicate Type', 'Name:', uniqueName(`${t.name} 2`, used));
    if (!n) return;
    app.doc.run('Duplicate Type', () => app.doc.add('types', { ...structuredClone(t), id: undefined, name: n }));
  }

  deleteType(t: TypeRec) {
    const users = [...app.doc.elements()].filter((e) => e.typeId === t.id);
    if (users.length) { shell().toast(`${users.length} element(s) use this type. Change them first.`, 'err'); return; }
    if (app.doc.typesOf(t.cat).length <= 1) { shell().toast('The last type of a layer cannot be deleted.', 'err'); return; }
    app.doc.run('Delete Type', () => app.doc.remove('types', t.id));
  }

  viewMenu(e: MouseEvent, v: ViewRec) {
    const opening = openingViewId(app.doc) === v.id;
    const items: MenuItem[] = [
      { label: 'Open', run: () => shell().openView(v.id) },
      opening ? { label: 'Clear Opening View', run: () => this.setOpening(null) } : { label: 'Set as Opening View', run: () => this.setOpening(v) },
      '-',
    ];
    if (v.kind === 'plan' || v.kind === 'section' || v.kind === '3d' || v.kind === 'drafting') {
      items.push({ label: 'Duplicate View', run: () => this.duplicateView(v, false) });
      items.push({ label: 'Duplicate with Annotations', run: () => this.duplicateView(v, true) });
      items.push(...explorerViewItems(this, v)); // Duplicate as Part, View Standards, Temporary Settings, Clip Zones
    }
    if (v.kind === 'legend') items.push({ label: 'Duplicate Legend', run: () => this.duplicateView(v, true) });
    // what a command does with this view (explorerCommands above); a sheet's end with a line
    const own = explorerCommands(v).map((e) => ({ label: e.label, run: () => app.commands.run(e.command, e.arg) }));
    if (!viewKinds.get(v.kind)?.holds) items.push(...own);
    else if (own.length) items.push(...own, '-');
    items.push(
      { label: 'Rename...', run: async () => { const n = await app.dialogs.prompt('Rename View', 'Name:', v.name); if (n) app.doc.run('Rename View', () => app.doc.patch('views', v.id, { name: n })); } },
      { label: 'Delete', run: () => this.deleteViewConfirm(v) },
    );
    shell().menu(e.clientX, e.clientY, items);
  }

  /** The view the project opens on (null: its first floor plan). */
  setOpening(v: ViewRec | null) {
    app.doc.run('Opening View', () => setOpeningView(app.doc, v?.id || null));
    const def = v && viewKinds.get(v.kind);
    const named = v && (def?.explorer ? `${def.explorer.one.toLowerCase()} ${explorerLabel(def)(v)}` : `"${v.name}"`);
    shell().setPrompt(v ? `The project now opens on ${named} (its Opening View). Save to keep it in the file.` : 'No Opening View: the project opens on its first floor plan.');
  }

  async deleteViewConfirm(v: ViewRec) {
    const count = [...app.doc.elements()].filter((x) => x.viewId === v.id).length;
    if (!viewKinds.get(v.kind)?.holds && count && !(await app.dialogs.confirm(`Deleting "${v.name}" also deletes its ${count} annotation(s). Continue?`))) return;
    app.doc.run('Delete View', () => deleteView(v.id));
  }

  // (the action views.duplicate: src/model/actions.js)
  async duplicateView(v: ViewRec, detailing: boolean) {
    const { viewId } = await actions.run('views.duplicate', { view: v.id, annotations: !!detailing });
    shell().openView(viewId);
  }
}
