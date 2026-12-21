// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Keynote List dialog: the project's keynotes as a tree, edited in place and read from or
// written to a tab-separated or CSV text file; and a new keynote legend. See ./keynotes.js.
import { app, actions } from '../../src/plugin.js';
import { saveFile, pickFileToOpen } from '../../src/plugin/io.js';
import { modal, dialogs } from '../../src/ui/dialogs.js';
import { keynoteList, keynoteUses, parseKeynoteText, keynoteFileText, compareKeys } from './keynotes.js';
import { shell } from '../../src/plugin/ui.js';
import type { Keynote } from './keynotes.js';
import { entryIn } from '../../src/plugin/model.js';

/** A key as the dialog edits it: what it was called when the dialog opened (orig, null for a new one), and the row's own id. */
interface EditRow extends Keynote { orig: string | null; rid: number }

const h: typeof dialogs.h = (...a) => dialogs.h(...a);
const stop = <E extends HTMLElement>(i: E) => { i.addEventListener('keydown', (e) => e.stopPropagation()); return i; };

/** Rows in tree order with their depth: a key's children follow it. */
export function treeOrder<R extends { key: string; parent?: string }>(rows: readonly R[]) {
  const keys = new Set(rows.map((r) => r.key));
  const kids = new Map<string, R[]>();
  const roots: R[] = [];
  for (const r of rows) {
    if (r.parent && keys.has(r.parent) && r.parent !== r.key) { entryIn(kids, r.parent, () => []).push(r); } else roots.push(r);
  }
  const out: { r: R; depth: number }[] = [];
  const seen = new Set<R>();
  const walk = (list: R[], depth: number) => {
    for (const r of [...list].sort((a, b) => compareKeys(a.key, b.key))) {
      if (seen.has(r)) continue;
      seen.add(r);
      out.push({ r, depth });
      walk(kids.get(r.key) || [], depth + 1);
    }
  };
  walk(roots, 0);
  for (const r of rows) if (!seen.has(r)) out.push({ r, depth: 0 }); // a loop of parents: shown at the top level
  return out;
}

export function keynoteListDialog() {
  let rid = 0;
  let rows: EditRow[] = keynoteList(app.doc).map((k) => ({ ...k, orig: k.key, rid: rid++ }));
  const uses = keynoteUses(app.doc);
  let selRid: number | null = null, q = '', body: HTMLElement | null = null, count: HTMLElement | null = null;

  const draw = () => {
    const B = body, C = count;
    if (!B || !C) return;
    B.innerHTML = '';
    const ql = q.trim().toLowerCase();
    const keys = rows.map((r) => r.key).filter(Boolean).sort(compareKeys);
    const dup = new Set(keys.filter((k, i) => keys.indexOf(k) !== i));
    let shown = 0;
    for (const { r, depth } of treeOrder(rows)) {
      if (ql && !`${r.key} ${r.text}`.toLowerCase().includes(ql)) continue;
      shown++;
      const key = stop(h('input', { type: 'text', value: r.key, placeholder: 'Key', style: `width:100%;${dup.has(r.key) ? 'outline:1.5px solid var(--danger,#c4342a)' : ''}` }));
      key.onchange = () => {
        const old = r.key, nk = key.value.trim();
        r.key = nk;
        let moved = false;
        for (const o of rows) if (o.parent === old && old) { o.parent = nk; moved = true; } // its children stay under it
        if (moved) draw();
      };
      const text = stop(h('input', { type: 'text', value: r.text, placeholder: 'Text', style: 'width:100%' }));
      text.oninput = () => { r.text = text.value; };
      const par = h('select', { style: 'width:100%', 'aria-label': `${r.key || 'New keynote'}: grouped under` });
      par.append(h('option', { value: '' }, '(none)'));
      for (const k of keys) if (k !== r.key) par.append(h('option', { value: k }, k));
      par.value = r.parent || '';
      par.onchange = () => { r.parent = par.value; draw(); };
      const n = (uses as Map<string | null, number>).get(r.orig) || 0;
      // a click on a row, or the focus coming to one of its fields, marks it (for New Under Selected and Delete)
      // without rebuilding the inputs
      const pick = () => { selRid = r.rid; for (const x of B.children) (x as HTMLElement).style.background = ''; tr.style.background = 'var(--accent-bg, var(--hover))'; };
      const tr = h('tr', { style: r.rid === selRid ? 'background:var(--accent-bg, var(--hover))' : '', onclick: pick, onfocusin: pick },
        h('td', { style: `padding-left:${4 + depth * 16}px` }, key),
        h('td', {}, text),
        h('td', {}, par),
        h('td', { style: 'text-align:right;color:var(--muted)', title: 'Elements, types, materials and keynotes that use it' }, n ? String(n) : ''));
      B.append(tr);
    }
    if (!rows.length) B.append(h('tr', {}, h('td', { colspan: 4, class: 'note', style: 'padding:10px' }, 'No keynotes yet: add them one by one, or import a text file with a key, its text and the key it is grouped under on each line.')));
    C.textContent = `${rows.length} keynote${rows.length === 1 ? '' : 's'}${ql ? `, ${shown} shown` : ''}${dup.size ? ` · repeated keys: ${[...dup].join(', ')}` : ''}`;
  };

  const add = (under: boolean) => {
    const parent = under ? rows.find((r) => r.rid === selRid)?.key || '' : '';
    const base = parent ? `${parent}.` : '';
    let i = 1;
    while (rows.some((r) => r.key === `${base}${i}`)) i++;
    const r: EditRow = { key: `${base}${i}`, text: '', parent, orig: null, rid: rid++ };
    rows.push(r);
    selRid = r.rid;
    draw();
  };
  const remove = () => {
    const r = rows.find((x) => x.rid === selRid);
    if (!r) { shell().toast('Click a keynote first.', 'warn'); return; }
    for (const o of rows) if (o.parent === r.key) o.parent = r.parent || ''; // its children move up
    rows = rows.filter((x) => x !== r);
    selRid = null;
    draw();
  };
  const importFile = async () => {
    let picked: { file: File } | null | undefined;
    try { picked = await pickFileToOpen({ types: [{ description: 'Keynote list (text, CSV)', accept: { 'text/plain': ['.txt', '.tsv', '.csv'] } }], accept: '.txt,.tsv,.csv,text/plain' }) as { file: File } | null; } catch (e) { shell().toast(`Could not open the file: ${(e as Error).message}`, 'err'); return; }
    if (!picked?.file) return;
    const file = picked.file, list = parseKeynoteText(await file.text());
    if (!list.length) { shell().toast('No keynotes found: each line needs a key, then its text (tabs or commas between).', 'warn'); return; }
    const apply = (replace: boolean) => {
      if (replace) rows = list.map((k) => ({ ...k, orig: rows.find((r) => r.orig === k.key)?.orig ?? null, rid: rid++ }));
      else for (const k of list) { const r = rows.find((x) => x.key === k.key); if (r) { r.text = k.text; r.parent = k.parent; } else rows.push({ ...k, orig: null, rid: rid++ }); }
      draw();
      shell().toast(`${list.length} keynotes read from ${file.name}.`);
    };
    if (!rows.length) { apply(true); return; }
    modal({
      title: 'Import Keynotes', width: 460,
      build: (b) => b.append(h('p', { class: 'dlg-note' }, `${picked.file.name} has ${list.length} keynotes. Replace the list with them, or add them to it (keys already in the list take the file's text)?`)),
      buttons: [{ label: 'Add to the List', primary: true, run: () => apply(false) }, { label: 'Replace the List', run: () => apply(true) }, { label: 'Cancel' }],
    });
  };
  const exportFile = () => {
    const list = rows.filter((r) => r.key.trim()).map((r) => ({ key: r.key.trim(), text: r.text, parent: r.parent })).sort((a, b) => compareKeys(a.key, b.key));
    saveFile(`${(app.doc.info?.name || 'Project').replace(/[\\/:*?"<>|]+/g, '')} Keynotes.txt`, keynoteFileText(list), 'text/plain;charset=utf-8');
  };

  modal({
    title: 'Keynote List', width: 'min(860px, 94vw)',
    build: (b) => {
      const search = stop(h('input', { type: 'search', class: 'dlg-search', placeholder: 'Search keys and text', style: 'flex:1' }));
      search.oninput = () => { q = search.value; draw(); };
      b.append(
        h('p', { class: 'dlg-note' }, 'Keynotes name what is drawn by a short key. Give elements, types and materials a Keynote in their properties, then tag them with Keynote Tag; Free Keynote places any key from this list. A legend of keynotes lists the keys used.'),
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' },
          h('button', { class: 'btn', onclick: () => add(false) }, 'New Keynote'),
          h('button', { class: 'btn', onclick: () => { if (selRid == null) { shell().toast('Click the keynote to add under first.', 'warn'); return; } add(true); } }, 'New Under Selected'),
          h('button', { class: 'btn', onclick: remove }, 'Delete'),
          h('button', { class: 'btn', onclick: importFile, title: 'A text file: on each line a key, its text and (optionally) the key it is grouped under, separated by tabs or commas' }, 'Import...'),
          h('button', { class: 'btn', onclick: exportFile }, 'Export...'),
          search));
      body = h('tbody');
      const table = h('table', { class: 'grid', style: 'width:100%;table-layout:fixed' },
        h('colgroup', {}, h('col', { style: 'width:22%' }), h('col', { style: 'width:52%' }), h('col', { style: 'width:18%' }), h('col', { style: 'width:8%' })),
        h('thead', {}, h('tr', {}, h('th', {}, 'Key'), h('th', {}, 'Text'), h('th', {}, 'Grouped Under'), h('th', {}, 'Used'))), body);
      const cnt = h('div', { class: 'note', style: 'margin-top:6px' });
      count = cnt;
      b.append(h('div', { style: 'max-height:52vh;overflow:auto;margin-top:8px;border:1px solid var(--border);background:var(--surface)' }, table), cnt);
      draw();
    },
    buttons: [
      {
        label: 'OK', primary: true,
        run: () => {
          const keys = rows.map((r) => r.key.trim());
          if (keys.some((k) => !k)) { shell().toast('Every keynote needs a key (or delete the empty ones).', 'err'); return false; }
          const dup = keys.filter((k, i) => keys.indexOf(k) !== i);
          if (dup.length) { shell().toast(`Each key can be used once: ${[...new Set(dup)].join(', ')}`, 'err'); return false; }
          const renames: { [old: string]: string } = {};
          for (const r of rows) if (r.orig && r.orig !== r.key.trim()) renames[r.orig] = r.key.trim();
          // (the action annotate.setKeynotes: ./actions.js)
          return actions.run('annotate.setKeynotes', { keys: rows.map((r) => ({ key: r.key, text: r.text || '', parent: r.parent || '' })), renames }).then(() => true, (e) => { shell().toast(e.message, 'err'); return false; });
        },
      },
      { label: 'Cancel' },
    ],
  });
}

/** A new legend listing the keynotes used (Properties: Keynotes Listed, all in the project or on its sheets). */
export async function newKeynoteLegend() {
  const m = await import('./draftingUI.js');
  m.newLegend('keynotes');
}
