// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// View Standards, Temporary Settings, Clip Zones and parts of plans in the app (the model is
// src/model/viewLinks.js): their commands, dialogs, Project Explorer entries, the view bar button,
// the right-click menu entries and the frame round a view whose Temporary Settings are on.
import { app, shell } from '../ctx.js';
import { keyNow, keyTip } from './controls.js';
import { modal, prompt, confirm, paramInput } from './dialogs.js';
import type { InputParam } from './dialogs.js';
import { viewParams } from '../model/params.js';
import { uniqueName } from '../model/ops.js';
import { fmtLen, parseLen } from '../core/units.js';
import { icon } from './icons.js';
import {
  STD_KINDS, STD_KIND_LABEL, settingsFor, defaultCarries, standards, stdKindOf, isStandard,
  newStandard, duplicateStandard, deleteStandard, applyStandard, assignStandard, followers, standardOf,
  clipZones, isClipZone, tieToZone, zoneCovers, canClip,
  partsOf, detachPart, tempOn, tempOff, canTemp, setSyncNotice, partShared,
} from '../model/viewLinks.js';
import { ClipZoneTool, PartTool, ViewClipTool } from '../tools/viewLinkTools.js';
import { selectedKind, viewKinds } from '../kernel/api.js';
import { esc, h, listbox } from './widgets.js';
import type { ClipZone, StdKind, ViewStandard } from '../model/viewLinks.js';
import type { ViewRec } from '../model/doc.js';
import type { ToastKind } from '../plugin-api/app.js';
import type { Browser, MenuItem } from './browser.js';

/** A plan's cut range (view.range): offsets from its storey, top null for the storey above. */
interface CutRange { top: number | null; cut: number; bottom: number; depth: number }
/** How commands.js defines a command (def(id, label, icon, run, extra)): run is given what its caller passes (a view's id). */
type DefineCommand = (id: string, label: string, icon: string, run: (arg?: unknown) => unknown, extra?: { keys?: string[]; path?: string }) => void;
/** The view bar as a button is put on it (src/ui/viewbar.js): its icon, its title, whether it shows as on, and what a click does. */
interface ViewBar { btn(icon: string, title: string, on: boolean, onClick: (e: MouseEvent) => void): HTMLElement }

// (shell.js imports this module, so its helpers are reached through app.ui)
const viewTitle = (v: ViewRec): string => app.ui?.viewTitle?.(v) || v.name;
const stop = <T extends HTMLElement>(el: T): T => { el.addEventListener('keydown', (e) => e.stopPropagation()); return el; };
const KIND_ONE: Record<StdKind, string> = { plan: 'Plan', section: 'Section', '3d': '3D View' };
const toast = (m: string, k?: ToastKind) => app.ui?.toast?.(m, k);

/** The view a command acts on: a view selected (in the Project Explorer or as a marker), or the active one. */
export function targetView(): ViewRec | null {
  for (const id of app.selection || []) {
    const v = app.doc.view(id);
    if (v && v.kind !== 'standard' && !viewKinds.get(v.kind)?.holds) return v; // (a sheet takes no View Standard)
    const pv = selectedKind(id)?.view?.(id); // something selected that stands for a view (a viewport on a sheet)
    if (pv) return pv;
  }
  return app.ui?.activeView?.view || null;
}
const viewArg = (id: unknown): ViewRec | null => { const v = typeof id === 'string' && app.doc.view(id); return v && !viewKinds.get(v.kind)?.holds ? v : targetView(); };
const kindName = (v: ViewRec | null | undefined) => {
  const k = stdKindOf(v);
  return v?.kind === 'section' && v.elevation ? 'Elevation' : (k && KIND_ONE[k]) || 'View';
};
const viewsOfKind = (kind: string): ViewRec[] => [...app.doc.c.views.values() as Iterable<ViewRec>].filter((v) => v.kind === kind).sort((a, b) => viewTitle(a).localeCompare(viewTitle(b), undefined, { numeric: true }));

// ---------------------------------------------------------------- View Standards: the manager
/** The project's View Standards: name, which settings each carries and their values, the views that follow it. */
export function standardsDialog(selectId: string | null = null) {
  const doc = app.doc;
  let cur = selectId && isStandard(doc.view(selectId)) ? selectId : standards(doc)[0]?.id || null;
  let host: HTMLDivElement | null;
  const btn = (label: string, fn: () => unknown, dis?: boolean, title?: string) => { const b = h('button', { class: 'btn', title: title || null, onclick: fn }, label); b.disabled = !!dis; return b; };
  const draw = () => {
    if (!host) return;
    host.innerHTML = '';
    const list = standards(doc);
    if (!cur || !isStandard(doc.view(cur))) cur = list[0]?.id || null;
    const std = (cur ? doc.view(cur) : null) as ViewStandard | null;
    // the list, by the views they are for
    const listEl = h('div', { style: 'border:1px solid var(--border,#ccd);border-radius:6px;overflow:auto;height:300px;padding:4px 0' });
    const rows: HTMLElement[] = [];
    let picked: HTMLElement | null = null;
    for (const k of STD_KINDS) {
      const of = list.filter((s) => s.forKind === k);
      if (!of.length) continue;
      // (each kind's standards a group of the list, named by its heading)
      const headId = `vstd-kind-${k}`;
      const group = h('div', { role: 'group', 'aria-labelledby': headId });
      listEl.append(group);
      group.append(h('div', { id: headId, style: 'font-size:11px;font-weight:700;color:var(--muted);padding:6px 10px 2px;text-transform:uppercase;letter-spacing:.04em' }, STD_KIND_LABEL[k]));
      for (const s of of) {
        const n = followers(doc, s.id).length;
        const row = h('div', {
          style: `display:flex;gap:6px;align-items:center;padding:4px 10px;cursor:pointer;${s.id === cur ? 'background:var(--accent-bg,#e6f0fb);font-weight:600' : ''}`,
          onclick: () => { cur = s.id; draw(); },
        }, h('span', { style: 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, s.name), h('span', { style: 'color:var(--muted);font-size:11px' }, n ? String(n) : ''));
        row.title = n ? `${n} view${n === 1 ? '' : 's'} follow it` : 'No view follows it';
        rows.push(row);
        if (s.id === cur) picked = row;
        group.append(row);
      }
    }
    listbox(listEl, 'View Standards', rows, picked);
    if (!list.length) listEl.append(h('div', { class: 'note', style: 'padding:10px' }, 'No View Standards yet. Set a view up the way you want, then New from View.'));
    const av = targetView();
    // what a button does to the standard shown (it is off where there is none)
    const onStd = (fn: (s: ViewStandard) => unknown) => () => (std ? fn(std) : undefined);
    const left = h('div', { style: 'flex:0 0 230px;display:flex;flex-direction:column;gap:6px;min-width:0' }, listEl,
      h('div', { style: 'display:flex;flex-wrap:wrap;gap:4px' },
        btn('New from View...', () => newStandardDialog(av, (id) => { cur = id; draw(); }), !stdKindOf(av), av && stdKindOf(av) ? `Make one from "${av.name}"` : 'Open a plan, section, elevation or 3D view first'),
        btn('Duplicate', onStd(async (st) => {
          const used = new Set(standards(doc).map((s) => s.name));
          const n = await prompt('Duplicate View Standard', 'Name:', uniqueName(`${st.name} 2`, used));
          if (n) doc.run('Duplicate View Standard', () => { cur = duplicateStandard(doc, st.id, n)?.id ?? cur; });
          draw();
        }), !std),
        btn('Rename...', onStd(async (st) => { const n = await prompt('Rename View Standard', 'Name:', st.name); if (n) doc.run('Rename View Standard', () => doc.patch('views', st.id, { name: n })); draw(); }), !std),
        btn('Delete', onStd(async (st) => {
          const n = followers(doc, st.id).length;
          if (!(await confirm(n ? `${n} view${n === 1 ? '' : 's'} follow "${st.name}". They keep the settings they have now. Delete it?` : `Delete "${st.name}"?`))) return;
          doc.run('Delete View Standard', () => deleteStandard(doc, st.id));
          cur = null; draw();
        }), !std)));
    host.append(left);
    const right = h('div', { style: 'flex:1;min-width:0;display:flex;flex-direction:column;gap:8px' });
    host.append(right);
    if (!std) { right.append(h('div', { class: 'note' }, 'A View Standard keeps a view\'s settings under a name: Graphic Settings, filters, scale, Level of Detail, visual style, Plan Cut Range, Colour Fill and more. Give them to other views once, or let views follow it so later changes to it reach every one.')); return; }
    const fol = followers(doc, std.id);
    right.append(
      h('div', { style: 'display:flex;align-items:baseline;gap:8px' }, h('b', { style: 'font-size:14px' }, std.name), h('span', { style: 'color:var(--muted)' }, `for ${STD_KIND_LABEL[std.forKind]}`)),
      h('div', { class: 'note' }, 'Tick what it carries: those settings go to the views you apply it to, and stay set (read-only) in views that follow it. Changes here reach every view that follows it at once.'),
    );
    const tbl = h('table', { class: 'grid', style: 'width:100%' }, h('tr', {}, h('th', { style: 'width:70px' }, 'Carries'), h('th', {}, 'Setting'), h('th', {}, 'Value')));
    const fake = { ...std, kind: std.forKind, levelId: undefined };
    const ctx = { doc, regen: app.regen, defaultSectionBox: () => null };
    const params = viewParams(fake);
    for (const s of settingsFor(std.forKind)) {
      const on = (std.carries || []).includes(s.key);
      const chk = h('input', { type: 'checkbox', 'aria-label': `Carries ${s.label}` });
      chk.checked = on;
      chk.onchange = () => {
        const carries = settingsFor(std.forKind).map((x) => x.key).filter((k) => (k === s.key ? chk.checked : (std.carries || []).includes(k)));
        doc.run('View Standard Settings', () => doc.patch('views', std.id, { carries }));
        draw();
      };
      let value: HTMLElement;
      if (s.key === 'vg') value = btn('Graphic Settings...', () => app.dialogs.visibilityGraphics(std.id));
      else if (s.key === 'filters') value = h('span', {}, btn('Filters...', () => app.dialogs.visibilityGraphics(std.id, { tab: 'filters' })), h('span', { style: 'color:var(--muted);margin-left:6px' }, `${(std.vgFilters || []).length} in it`));
      else if (s.key === 'range') {
        value = h('span', {}, btn('Edit...', () => rangeDialog(std.id)), h('span', { style: 'color:var(--muted);margin-left:6px' }, rangeText(std.range)));
      }
      else {
        const p = params.find((x) => x.key === s.props[0]);
        value = p ? paramInput(p as InputParam, p.get?.(fake, ctx), (val) => { const patch = p.set?.(val, fake, ctx); if (patch) doc.run('Edit View Standard', () => doc.patch('views', std.id, patch)); draw(); }, { ctx }) : h('span', {}, '');
      }
      // (a field of the value named by its setting; a setting the standard does not carry is said in muted text)
      const field = value.matches('input, select, textarea') ? value : value.querySelector('input, select, textarea');
      if (field && !field.hasAttribute('aria-label')) field.setAttribute('aria-label', s.label);
      tbl.append(h('tr', {}, h('td', { style: 'text-align:center' }, chk), h('td', { style: on ? '' : 'color:var(--muted)' }, s.label), h('td', {}, value)));
    }
    right.append(h('div', { style: 'max-height:250px;overflow:auto' }, tbl));
    right.append(h('div', { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap' },
      h('span', { style: 'flex:1;min-width:0;color:var(--muted)' }, fol.length ? `Followed by ${fol.map((v) => v.name).join(', ')}` : 'No view follows it yet.'),
      btn('Apply to Views...', () => applyStandardDialog(av && stdKindOf(av) === std.forKind ? av : null, std.id))));
  };
  const off = app.bus?.on?.('docchange', () => draw());
  modal({
    title: 'View Standards', width: 'min(820px, 96vw)',
    build: (b) => { host = h('div', { style: 'display:flex;gap:14px;align-items:flex-start' }); b.append(host); draw(); },
    buttons: [{ label: 'Close', primary: true }],
    onClose: () => { off?.(); host = null; },
  });
}

const rangeText = (r: CutRange | null | undefined) => (r ? `cut ${fmtLen(r.cut)}, top ${r.top == null ? 'storey above' : fmtLen(r.top)}, bottom ${fmtLen(r.bottom ?? 0)}` : 'the plan\'s own');

// A standard's Plan Cut Range (offsets from each plan's storey).
function rangeDialog(stdId: string) {
  const std = app.doc.view(stdId);
  if (!std) return;
  const r: CutRange = { top: 2300, cut: 1200, bottom: 0, depth: 0, ...(std.range || {}) };
  const f: { [key: string]: HTMLInputElement } = {};
  modal({
    title: `Plan Cut Range for ${std.name}`, width: 440,
    build: (b) => {
      b.append(h('div', { class: 'note' }, 'Offsets from the storey of each plan that takes this standard.'));
      for (const [k, label] of [['top', 'Top:'], ['cut', 'Cut plane:'], ['bottom', 'Bottom:'], ['depth', 'Depth limit:']] as const) {
        f[k] = stop(h('input', { type: 'text', value: r[k] == null ? '' : fmtLen(r[k]) }));
        const kids = [h('label', {}, label), f[k]];
        if (k === 'top') {
          f.above = h('input', { type: 'checkbox' });
          f.above.checked = r.top == null;
          f.top.disabled = f.above.checked;
          f.above.onchange = () => { f.top.disabled = f.above.checked; };
          kids.push(h('label', { style: 'width:auto' }, f.above, ' Storey Above'));
        }
        b.append(h('div', { class: 'row' }, ...kids));
      }
    },
    buttons: [
      {
        label: 'OK', primary: true, run: () => {
          const out = {} as CutRange;
          for (const k of ['top', 'cut', 'bottom', 'depth'] as const) {
            if (k === 'top' && f.above.checked) { out.top = null; continue; }
            const v = parseLen(f[k].value);
            if (!Number.isFinite(v)) { toast(`Enter a valid ${k} offset.`, 'err'); return false; }
            out[k] = v;
          }
          if (out.top != null && out.cut > out.top) { toast('The cut plane must be below the top of the range.', 'err'); return false; }
          if (out.bottom > out.cut) { toast('The bottom must be below the cut plane.', 'err'); return false; }
          if (out.depth > out.bottom) out.depth = out.bottom;
          app.doc.run('Plan Cut Range', () => app.doc.patch('views', stdId, { range: out }));
          return true;
        },
      },
      { label: 'Cancel' },
    ],
  });
}

/** A new View Standard from a view: its name and what it carries; the view can follow it at once. */
export function newStandardDialog(v: ViewRec | null, onMade: ((id: string) => void) | null = null) {
  const kind = stdKindOf(v);
  if (!kind || !v) { toast('Open a plan, section, elevation or 3D view to make a View Standard from it.', 'warn'); return; }
  const doc = app.doc;
  const used = new Set(standards(doc).map((s) => s.name));
  let name: HTMLInputElement, follow: HTMLInputElement;
  const checks = new Map<string, HTMLInputElement>();
  modal({
    title: 'New View Standard from View', width: 460,
    build: (b) => {
      name = stop(h('input', { type: 'text', value: uniqueName(`${v.name} Standard`, used) }));
      b.append(h('div', { class: 'row' }, h('label', {}, 'Name:'), name),
        h('div', { class: 'note' }, `From the ${kindName(v).toLowerCase()} "${v.name}", for ${STD_KIND_LABEL[kind].toLowerCase()}. It carries:`));
      const box = h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:2px 12px;margin:4px 0 8px' });
      for (const s of settingsFor(kind)) {
        const c = h('input', { type: 'checkbox' });
        c.checked = defaultCarries(kind).includes(s.key);
        checks.set(s.key, c);
        box.append(h('label', { style: 'display:flex;gap:6px;align-items:center;width:auto' }, c, s.label));
      }
      follow = h('input', { type: 'checkbox' });
      follow.checked = true;
      b.append(box, h('label', { style: 'display:flex;gap:6px;align-items:center;width:auto' }, follow, `"${v.name}" follows it`));
    },
    buttons: [
      {
        label: 'Create', primary: true, run: () => {
          const n = name.value.trim();
          if (!n) { toast('Give it a name.', 'err'); return false; }
          const carries = [...checks].filter(([, c]) => c.checked).map(([k]) => k);
          let s!: ViewRec;
          doc.run('New View Standard', () => { s = newStandard(doc, doc.view(v.id) || v, n, carries); if (follow.checked) assignStandard(doc, [v.id], s.id); });
          toast(`View Standard "${n}" made from "${v.name}"${follow.checked ? ', which follows it' : ''}. Apply View Standard gives it to other views.`);
          onMade?.(s.id);
          return true;
        },
      },
      { label: 'Cancel' },
    ],
  });
}

/** Gives a standard to views: once, or to follow. v: the view to tick first; stdId: the standard to start on. */
export function applyStandardDialog(v: ViewRec | null = null, stdId: string | null = null) {
  const doc = app.doc;
  const all = standards(doc);
  if (!all.length) { toast('There are no View Standards yet: set a view up, then New View Standard from View.', 'warn'); return; }
  let std: ViewStandard = (stdId && doc.view(stdId) as ViewStandard | undefined) || (v && standardOf(doc, v)) || (v && all.find((s) => s.forKind === stdKindOf(v))) || all[0];
  const ticked = new Set<string>(v ? [v.id] : []);
  let mode = 'follow', listHost: HTMLDivElement, sel: HTMLSelectElement;
  const drawList = () => {
    listHost.innerHTML = '';
    for (const x of viewsOfKind(std.forKind)) {
      const c = h('input', { type: 'checkbox' });
      c.checked = ticked.has(x.id);
      c.onchange = () => { if (c.checked) ticked.add(x.id); else ticked.delete(x.id); };
      const now = x.standard && doc.view(x.standard);
      const note = [x.partOf ? `part of ${doc.view(x.partOf)?.name || ''}` : '', now ? `follows ${now.name}` : '', x.tempKeep ? 'Temporary Settings on' : ''].filter(Boolean).join(', ');
      listHost.append(h('label', { style: 'display:flex;gap:6px;align-items:center;width:auto;padding:2px 0' }, c, viewTitle(x), note ? h('span', { style: 'color:var(--muted);font-size:11px' }, `(${note})`) : ''));
    }
  };
  modal({
    title: 'Apply View Standard', width: 520,
    build: (b) => {
      sel = h('select', { style: 'flex:1' });
      for (const k of STD_KINDS) {
        const of = all.filter((s) => s.forKind === k);
        if (of.length) sel.append(h('optgroup', { label: STD_KIND_LABEL[k] }, of.map((s) => h('option', { value: s.id }, s.name))));
      }
      sel.value = std.id;
      sel.onchange = () => { std = doc.view(sel.value) as ViewStandard; ticked.clear(); drawList(); };
      listHost = h('div', { style: 'max-height:260px;overflow:auto;border:1px solid var(--border,#ccd);border-radius:6px;padding:6px 10px;margin:6px 0' });
      const radio = (val: string, label: string, hint: string) => {
        const r = h('input', { type: 'radio', name: 'vl-mode' });
        r.checked = mode === val;
        r.onchange = () => { mode = val; };
        return h('label', { style: 'display:flex;gap:6px;align-items:flex-start;width:auto;margin:3px 0' }, r, h('span', {}, h('b', {}, label), h('br'), h('span', { style: 'color:var(--muted)' }, hint)));
      };
      b.append(h('div', { class: 'row' }, h('label', {}, 'Standard:'), sel), h('div', { class: 'note' }, 'Views it can go to:'), listHost,
        radio('follow', 'Follow it', 'The views keep its settings: they show read-only in their Properties, and later changes to the standard reach them.'),
        radio('once', 'Apply once', 'The views take its settings now and stay free to change (a view that followed another standard stops following it).'));
      drawList();
    },
    buttons: [
      {
        label: 'Apply', primary: true, run: () => {
          const ids = [...ticked];
          if (!ids.length) { toast('Tick the views to apply it to.', 'warn'); return false; }
          let n = 0;
          doc.run(mode === 'follow' ? 'Follow View Standard' : 'Apply View Standard', () => { n = mode === 'follow' ? assignStandard(doc, ids, std.id) : applyStandard(doc, std.id, ids); });
          toast(`${n} view${n === 1 ? '' : 's'} ${mode === 'follow' ? 'now follow' : 'took the settings of'} "${std.name}".`);
          return true;
        },
      },
      { label: 'Cancel' },
    ],
  });
}

// ---------------------------------------------------------------- Temporary Settings
/** Switches a view's Temporary Settings on, or off (back to what it was). */
export function toggleTemp(v: ViewRec | null | undefined) {
  if (!canTemp(v)) { toast('Temporary Settings are for plans, sections, elevations and 3D views.', 'warn'); return; }
  if (v.tempKeep) {
    app.doc.run('Temporary Settings Off', () => tempOff(app.doc, v.id));
    toast(`Temporary Settings off: "${v.name}" is back as it was.`);
  } else {
    app.doc.run('Temporary Settings On', () => tempOn(app.doc, v.id));
    toast(`Temporary Settings on for "${v.name}": change its graphics freely. Switching them off${keyTip('TV')} puts every setting back.`);
  }
}

/** Temporary Settings that start from a View Standard's settings. */
export function tempFromStandard(v: ViewRec | null | undefined) {
  if (!canTemp(v)) { toast('Temporary Settings are for plans, sections, elevations and 3D views.', 'warn'); return; }
  const list = standards(app.doc, v.kind as StdKind);
  if (!list.length) { toast(`There is no View Standard for ${STD_KIND_LABEL[v.kind as StdKind].toLowerCase()} yet.`, 'warn'); return; }
  let sel: HTMLSelectElement;
  modal({
    title: 'Temporary Settings from a Standard', width: 420,
    build: (b) => {
      sel = h('select', { style: 'flex:1' }, list.map((s) => h('option', { value: s.id }, s.name)));
      b.append(h('div', { class: 'row' }, h('label', {}, 'Standard:'), sel),
        h('div', { class: 'note' }, `"${v.name}" takes the standard's settings for now. Switching Temporary Settings off puts the view back as it was${v.tempKeep ? ' before they were switched on' : ''}.`));
    },
    buttons: [
      { label: 'OK', primary: true, run: () => { app.doc.run('Temporary Settings On', () => tempOn(app.doc, v.id, sel.value)); return true; } },
      { label: 'Cancel' },
    ],
  });
}

// ---------------------------------------------------------------- Clip Zones
const selectedZone = (): ClipZone | null => [...(app.selection || [])].map((id) => app.doc.el(id)).find(isClipZone) || null;

/** Which plans and 3D views a Clip Zone clips: ticked ones are tied to it. */
export function zoneViewsDialog(z: ClipZone | null) {
  const doc = app.doc;
  if (!z) {
    const all = clipZones(doc);
    if (!all.length) { toast('Draw a Clip Zone in a plan first (Views > Clipping > Clip Zone).', 'warn'); return; }
    z = all[0] as ClipZone;
  }
  let zone = z, host: HTMLDivElement, sel: HTMLSelectElement;
  const ticks = new Map<string, HTMLInputElement>();
  const draw = () => {
    host.innerHTML = '';
    ticks.clear();
    for (const kind of ['plan', '3d']) {
      const list = viewsOfKind(kind);
      if (!list.length) continue;
      host.append(h('div', { style: 'font-weight:700;margin:6px 0 2px' }, kind === 'plan' ? 'Plans' : '3D Views'));
      for (const v of list) {
        const c = h('input', { type: 'checkbox' });
        c.checked = v.clipZone === zone.id;
        ticks.set(v.id, c);
        const other = v.clipZone && v.clipZone !== zone.id ? doc.el(v.clipZone) : null;
        const out = kind === 'plan' && !zoneCovers(zone, doc.elev(v.levelId) + (v.range?.cut ?? 1200));
        const note = [other ? `now ${other.name}` : '', out ? 'storey outside its height' : '', v.tempKeep ? 'Temporary Settings on' : ''].filter(Boolean).join(', ');
        host.append(h('label', { style: 'display:flex;gap:6px;align-items:center;width:auto;padding:1px 0' }, c, viewTitle(v), note ? h('span', { style: 'color:var(--muted);font-size:11px' }, `(${note})`) : ''));
      }
    }
  };
  modal({
    title: 'Clip Views to Zone', width: 500,
    build: (b) => {
      sel = h('select', { style: 'flex:1' }, clipZones(doc).map((x) => h('option', { value: x.id }, x.name)));
      sel.value = zone.id;
      sel.onchange = () => { zone = doc.el(sel.value) as ClipZone; draw(); };
      host = h('div', { style: 'max-height:300px;overflow:auto;border:1px solid var(--border,#ccd);border-radius:6px;padding:4px 10px;margin:6px 0' });
      b.append(h('div', { class: 'row' }, h('label', {}, 'Clip Zone:'), sel), host,
        h('div', { class: 'note' }, 'A ticked plan is clipped to the zone; a ticked 3D view has it as its Clipping Box. Moving or resizing the zone moves them all.'));
      draw();
    },
    buttons: [
      {
        label: 'OK', primary: true, run: () => {
          const on = [...ticks].filter(([, c]) => c.checked).map(([id]) => id);
          const off = [...ticks].filter(([id, c]) => !c.checked && doc.view(id)?.clipZone === zone.id).map(([id]) => id);
          const tie = on.filter((id) => { const cv = doc.view(id); return !!cv && cv.clipZone !== zone.id; });
          doc.run('Clip Views to Zone', () => { tieToZone(doc, tie, zone.id); tieToZone(doc, off, null); });
          return true;
        },
      },
      { label: 'Cancel' },
    ],
  });
}

// ---------------------------------------------------------------- parts
/** Duplicate as Part: the plan opens (if it is not the active view) and its part's area is drawn in it. */
export function startPart(v: ViewRec | null | undefined) {
  if (v?.kind !== 'plan') { toast('Duplicate as Part makes parts of plans: open or pick a plan.', 'warn'); return; }
  const parent = v.partOf ? app.doc.view(v.partOf) || v : v;
  if (shell().activeView?.id !== parent.id) shell().openView(parent.id);
  shell().setTool(new PartTool());
}

/** Detach Part: the part becomes an ordinary plan, with or without copies of the annotations it showed. */
export function detachDialog(v: ViewRec | null | undefined) {
  if (!v?.partOf) { toast('Pick a part of a plan (made with Duplicate as Part) to detach.', 'warn'); return; }
  const doc = app.doc;
  const parent = doc.view(v.partOf);
  const n = [...doc.elements()].filter((e) => e.viewId === parent?.id && partShared(e.cat, doc)).length;
  const go = (keep: boolean) => {
    let c = 0;
    doc.run('Detach Part', () => { c = detachPart(doc, v.id, keep); });
    toast(`"${v.name}" is an ordinary plan now${c ? `, with its own copies of ${c} annotation${c === 1 ? '' : 's'}` : ''}.`);
  };
  modal({
    title: 'Detach Part', width: 460,
    build: (b) => b.append(h('p', {}, `"${v.name}" stops being a part of "${parent?.name || ''}": it keeps the settings it has, and they no longer change with "${parent?.name || ''}".`),
      n ? h('p', { class: 'note' }, `It shows ${n} annotation${n === 1 ? '' : 's'} of "${parent?.name || ''}". Copy them into it?`) : ''),
    buttons: n
      ? [{ label: 'Detach, Copy Annotations', primary: true, run: () => go(true) }, { label: 'Detach Only', run: () => go(false) }, { label: 'Cancel' }]
      : [{ label: 'Detach', primary: true, run: () => go(false) }, { label: 'Cancel' }],
  });
}

// ---------------------------------------------------------------- commands (src/ui/commands.js)
/** Registers the commands with commands.js's def(id, label, icon, run, extra). */
export function defineViewCommands(def: DefineCommand) {
  def('viewStandards', 'View Standards', 'viewstd', () => standardsDialog(targetView()?.standard), { keys: ['VS'], path: 'Views > Standards' });
  def('newViewStandard', 'New View Standard from View', 'viewstdnew', (id) => newStandardDialog(viewArg(id)), { path: 'Views > Standards' });
  def('applyViewStandard', 'Apply View Standard', 'viewstdapply', (id) => applyStandardDialog(stdKindOf(viewArg(id)) ? viewArg(id) : null), { path: 'Views > Standards' });
  def('tempSettings', 'Temporary Settings', 'tempview', (id) => toggleTemp(viewArg(id)), { keys: ['TV'], path: 'Views > Standards' });
  def('tempSettingsStd', 'Temporary Settings from a Standard', 'tempviewstd', (id) => tempFromStandard(viewArg(id)), { path: 'Views > Standards' });
  def('clipZone', 'Clip Zone', 'clipzone', () => shell().setTool(new ClipZoneTool()), { keys: ['CZ'], path: 'Views > Clipping' });
  def('clipViewsToZone', 'Clip Views to Zone', 'clipviews', () => zoneViewsDialog(selectedZone()), { path: 'Views > Clipping' });
  def('drawViewClipping', 'Draw View Clipping', 'viewclip', () => shell().setTool(new ViewClipTool()), { path: 'Views > Clipping' });
  def('duplicatePart', 'Duplicate as Part', 'viewpart', (id) => startPart(viewArg(id)), { keys: ['DP'], path: 'Views > New Views' });
  def('detachPart', 'Detach Part', 'detachpart', (id) => detachDialog(viewArg(id)), { path: 'Views > New Views' });
}

// ---------------------------------------------------------------- Project Explorer (src/ui/browser.js)
/** Right-click entries for a view in the Project Explorer. */
export function explorerViewItems(browser: Browser, v: ViewRec): MenuItem[] {
  const items: (MenuItem | null)[] = [];
  const run = (id: string) => () => app.commands.run(id, v.id);
  if (v.kind === 'plan') {
    items.push({ label: 'Duplicate as Part', key: keyNow('DP'), run: run('duplicatePart') });
    if (v.partOf) items.push({ label: 'Detach Part...', run: run('detachPart') });
  }
  if (stdKindOf(v)) {
    items.push('-',
      { label: 'New View Standard from This View...', run: run('newViewStandard') },
      { label: 'Apply View Standard...', run: run('applyViewStandard') },
      v.standard ? { label: 'Stop Following Its Standard', run: () => app.doc.run('Stop Following', () => assignStandard(app.doc, [v.id], null)) } : null,
      { label: v.tempKeep ? 'Temporary Settings: Switch Off' : 'Temporary Settings: Switch On', key: keyNow('TV'), run: run('tempSettings') });
  }
  if (canClip(v) && clipZones(app.doc).length) {
    items.push(v.clipZone
      ? { label: 'Untie from Its Clip Zone', run: () => app.doc.run('Untie from Clip Zone', () => tieToZone(app.doc, [v.id], null)) }
      : { label: 'Clip to a Clip Zone...', run: () => zoneViewsDialog(null) });
  }
  void browser;
  return items.filter(Boolean) as MenuItem[];
}

/** A plan's entry with its parts folded under it. */
export function withParts(browser: Browser, li: HTMLLIElement, v: ViewRec): HTMLLIElement {
  const parts = v.kind === 'plan' ? partsOf(app.doc, v.id) : [];
  if (!parts.length) return li;
  const ul = document.createElement('ul');
  for (const p of parts) ul.append(browser.viewItem(p));
  li.append(ul);
  // a plan's parts show under it until its arrow folds them
  browser.foldedParts ||= new Set();
  const folded = browser.foldedParts;
  browser.foldable(li, () => !folded.has(v.id) || !!browser.query, (open) => { if (open) folded.delete(v.id); else folded.add(v.id); });
  const tw = li.querySelector<HTMLElement>(':scope > .node > .tw');
  if (tw) {
    const fix = () => { tw.title = li.classList.contains('closed') ? 'Show its parts' : 'Hide its parts'; };
    fix();
    tw.addEventListener('click', fix);
  }
  return li;
}

/** The View Standards heading in the Project Explorer (null with none). */
export function standardsNode(browser: Browser, match: (text: string) => boolean): HTMLLIElement | null {
  const list = standards(app.doc).filter((s) => match(s.name));
  if (!list.length) return null;
  const g = browser.group('standards', 'View Standards', 'folder');
  for (const s of list) {
    const li = document.createElement('li');
    const node = document.createElement('div');
    node.className = 'node';
    const n = followers(app.doc, s.id).length;
    node.innerHTML = `<span class="tw"></span>${icon('viewstd', 14)}<span>${esc(s.name)}</span><span class="gcount">${n ? ` (${n})` : ''}</span>`;
    node.title = `For ${STD_KIND_LABEL[s.forKind].toLowerCase()}. ${n ? `${n} view${n === 1 ? '' : 's'} follow it.` : 'No view follows it.'} Double-click to edit; right-click for more.`;
    node.ondblclick = () => standardsDialog(s.id);
    node.oncontextmenu = (e) => {
      e.preventDefault();
      shell().menu(e.clientX, e.clientY, [
        { label: 'Edit...', run: () => standardsDialog(s.id) },
        { label: 'Apply to Views...', run: () => applyStandardDialog(null, s.id) },
        { label: 'Rename...', run: async () => { const nm = await prompt('Rename View Standard', 'Name:', s.name); if (nm) app.doc.run('Rename View Standard', () => app.doc.patch('views', s.id, { name: nm })); } },
        { label: 'Duplicate...', run: async () => { const used = new Set(standards(app.doc).map((x) => x.name)); const nm = await prompt('Duplicate View Standard', 'Name:', uniqueName(`${s.name} 2`, used)); if (nm) app.doc.run('Duplicate View Standard', () => duplicateStandard(app.doc, s.id, nm)); } },
        { label: 'Delete', run: async () => { if (await confirm(n ? `${n} view${n === 1 ? '' : 's'} follow "${s.name}"; they keep the settings they have now. Delete it?` : `Delete "${s.name}"?`)) app.doc.run('Delete View Standard', () => deleteStandard(app.doc, s.id)); } },
      ]);
    };
    li.append(node);
    g.ul.append(li);
  }
  return g.li;
}

// ---------------------------------------------------------------- a view's right-click menu and the view bar
/** Entries for a view's right-click menu (nothing selected). */
export function viewMenuItems(cv: { view?: ViewRec } | null | undefined): MenuItem[] {
  const v = cv?.view;
  if (!canTemp(v)) return [];
  return [{ label: v.tempKeep ? 'Temporary Settings: Switch Off' : 'Temporary Settings', key: keyNow('TV'),
    run: () => app.commands.run('tempSettings', v.id) }];
}

/** The view bar's Temporary Settings button (src/ui/viewbar.js). */
export function tempBarButton(bar: ViewBar, v: ViewRec | null | undefined) {
  if (!canTemp(v)) return null;
  return bar.btn('tempview', v.tempKeep ? 'Temporary Settings are on: click to switch them off or start from a standard' : `Temporary Settings${keyTip('TV')}: try changes, then put the view back`, !!v.tempKeep, (e) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    shell().menu(r.left, r.top - 96, [
      v.tempKeep ? { label: 'Switch Off (Put Back)', key: keyNow('TV'), run: () => app.commands.run('tempSettings', v.id) } : { label: 'Switch On', key: keyNow('TV'), run: () => app.commands.run('tempSettings', v.id) },
      { label: 'From a Standard...', disabled: !standards(app.doc, v.kind as StdKind).length, run: () => app.commands.run('tempSettingsStd', v.id) },
      { label: 'New View Standard from View...', run: () => app.commands.run('newViewStandard', v.id) },
    ]);
  });
}

// ---------------------------------------------------------------- the frame round a view with Temporary Settings on
function syncFrames() {
  const ctl = app.ui?.controllers;
  if (!ctl) return;
  for (const c of ctl.values()) {
    const v = c.view;
    let f = c.el?.querySelector<HTMLElement>(':scope > .tempset-frame');
    if (!v?.tempKeep) { f?.remove(); continue; }
    if (!f) {
      f = document.createElement('div');
      f.className = 'tempset-frame';
      f.style.cssText = 'position:absolute;inset:0;border:2px dashed #845ef7;box-shadow:inset 0 0 0 3px rgba(132,94,247,.16);pointer-events:none;z-index:2';
      const s = document.createElement('span');
      s.style.cssText = 'position:absolute;left:50%;top:6px;transform:translateX(-50%);color:#fff;background:#7048e8;font-size:12px;font-weight:700;padding:2px 11px;border-radius:999px;white-space:nowrap';
      f.append(s);
      c.el.append(f);
    }
    const std = v.tempStd ? app.doc.view(v.tempStd) : null;
    if (f.firstChild) f.firstChild.textContent = `Temporary Settings${std ? `: ${std.name}` : ''} (TV puts the view back)`;
  }
}

let ready = false;
/** Called once at start (src/main.js): the frames, and a word when an edit was put back. */
export function initViewLinksUI() {
  if (ready || !app.bus) return;
  ready = true;
  for (const ev of ['docchange', 'docattach', 'viewactivate']) app.bus.on(ev, () => requestAnimationFrame(syncFrames));
  setSyncNotice((msg) => toast(msg, 'warn'));
}
