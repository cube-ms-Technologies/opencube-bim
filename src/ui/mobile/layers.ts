// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The viewer's Layers: what the view on screen shows, by trade, each with a switch. A trade opens to the classes in it.
// The sheet leaves the model in sight, so what a switch does is seen as it is pressed (src/ui/mobile/hidden.js hides it).
import { app } from '../../ctx.js';
import { CATS, catLabel, catOf } from '../../model/categories.js';
import { elementShown } from '../../views/display.js';
import { icon } from '../icons.js';
import { h } from '../widgets.js';
import { hiddenLayers, hiddenText, lighten, setLayers, showEverything } from './hidden.js';
import { downIcon, layersIcon } from './icons.js';
import { openSheet } from './sheet.js';
import { makeRoom } from './sight.js';
import { currentView, useTool } from './stage.js';
import type { ViewController } from '../../tools/tool.js';
import type { MobileTool } from './types.js';

/** A trade: its name, its picture and which classes are in it. */
interface Trade { title: string; icon: string; has(cat: string): boolean }
/** A row of the list: a class and how many of it the view shows (null where that is not known). */
interface Layer { cat: string; n: number | null }

const OUTSIDE = new Set(['siteEl', 'planting', 'parking', 'entourage']);
/** What a class says of the trade it belongs to. */
const says = (c: string) => CATS[c] as { civil?: boolean; mep?: string; structural?: boolean } | undefined;
const outside = (c: string) => OUTSIDE.has(c) || !!says(c)?.civil;
/** Whether a class is something built, and not a note on a drawing. */
export const built = (c: string): boolean => ['model', 'inplace', 'imported'].includes(CATS[c]?.group || 'model');
// (the first that has a class takes it)
const TRADES: Trade[] = [
  { title: 'Services', icon: 'duct', has: (c) => !!says(c)?.mep },
  { title: 'Structure', icon: 'column', has: (c) => !!says(c)?.structural },
  { title: 'Site', icon: 'tree', has: outside },
  { title: 'Architecture', icon: 'wall', has: built },
  { title: 'Notes and grids', icon: 'tag', has: () => true },
];
const ORDER = ['Architecture', 'Structure', 'Services', 'Site', 'Notes and grids'];
// (nothing of these is seen in a 3D view: spaces, holes, and lines that say where a thing is)
const UNSEEN = new Set(['room', 'roomSep', 'opening', 'shaft', 'beamLayout', 'group']);

// how many of a class a drawing showed before it was switched off, by view and class
const counted = new Map<string, number>();

/** The classes that a view shows, or would without what is switched off, and how many elements of each. */
export function layersOf(v: ViewController): Layer[] {
  const n = new Map<string, number | null>(), view = v.view;
  const add = (cat: string | undefined) => { if (cat) n.set(cat, (n.get(cat) || 0) + 1); };
  if (!view) return [];
  if (v.kind === '3d') {
    for (const el of app.doc.elements()) {
      const cat = catOf(el);
      if (el.viewId || !cat || UNSEEN.has(cat) || !built(cat) || !elementShown(view, el)) continue;
      add(cat);
    }
  } else {
    for (const id of v.displayList?.()?.byId?.keys() || []) add(catOf(app.doc.el(id)));
    for (const [cat, count] of n) counted.set(`${v.id}|${cat}`, count || 0);
    for (const cat of hiddenLayers()) if (!n.has(cat) && CATS[cat]) n.set(cat, counted.get(`${v.id}|${cat}`) ?? null);
  }
  const order = Object.keys(CATS);
  return [...n].map(([cat, count]) => ({ cat, n: count })).sort((a, b) => order.indexOf(a.cat) - order.indexOf(b.cat));
}

/** Those classes by trade, in the order they are listed. */
export function tradesOf(layers: Layer[]): { trade: Trade; layers: Layer[] }[] {
  const by = new Map<Trade, Layer[]>(TRADES.map((t) => [t, []]));
  for (const l of layers) by.get(TRADES.find((t) => t.has(l.cat)) as Trade)?.push(l);
  return [...by].map(([trade, list]) => ({ trade, layers: list })).filter((g) => g.layers.length)
    .sort((a, b) => ORDER.indexOf(a.trade.title) - ORDER.indexOf(b.trade.title));
}

// More services than this take most of a phone's memory for a model, and of the time it takes to draw, and few of them
// are seen from outside. The rest is to be something to look at by itself.
const MANY = 4000, ENOUGH = 200;
/** Start a model with very many services in it without them, in 3D: a button over the view says so, and shows them. Whether it did. */
export function startLight(v: ViewController): boolean {
  if (v.kind !== '3d') return false;
  const groups = tradesOf(layersOf(v)), sum = (l: Layer[]) => l.reduce((s, x) => s + (x.n || 0), 0);
  const services = groups.find((g) => g.trade.title === 'Services')?.layers;
  if (!services || sum(services) < MANY || sum(groups.flatMap((g) => g.layers)) - sum(services) < ENOUGH) return false;
  lighten(services.map((l) => l.cat));
  return true;
}

const count = (n: number | null) => (n == null ? '' : n.toLocaleString());

export const layersTool: MobileTool = {
  id: 'layers',
  label: 'Layers',
  icon: layersIcon,
  fits: () => true,
  start() {
    const v = currentView();
    const sheet = openSheet({ title: 'Layers', cls: 'mv-layers', onClose: () => useTool(null) });
    if (!v) return () => sheet.close();
    const groups = tradesOf(layersOf(v));
    const opened = new Set<string>(groups.length === 1 ? [groups[0].trade.title] : []);
    const line = h('div', { class: 'mv-lstate' }), list = h('div', { class: 'mv-llist' });
    const sw = (state: string, name: string, go: () => void) => h('button', {
      type: 'button', role: 'checkbox', class: 'mv-sw', 'aria-checked': state, 'aria-label': `Show ${name}`, onclick: go,
    }, h('i'));
    const draw = () => {
      const off = hiddenLayers(), text = hiddenText();
      const all = h('button', { type: 'button', class: 'mv-b mv-every', onclick: () => { showEverything(); draw(); } }, 'Show everything');
      all.disabled = !text;
      line.replaceChildren(h('span', { role: 'status' }, text || 'Everything is shown.'), all);
      const at = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.at : undefined;
      list.replaceChildren(...groups.map(({ trade, layers }) => {
        const on = layers.filter((l) => !off.has(l.cat)).length;
        const state = on === layers.length ? 'true' : on ? 'mixed' : 'false';
        const isOpen = opened.has(trade.title), total = layers.some((l) => l.n != null) ? layers.reduce((s, l) => s + (l.n || 0), 0) : null;
        const main = sw(state, trade.title, () => { setLayers(layers.map((l) => l.cat), state !== 'true'); draw(); });
        main.dataset.at = `sw:${trade.title}`;
        const head = h('div', { class: 'mv-trade', 'data-trade': trade.title },
          h('button', {
            type: 'button', class: `mv-tname${isOpen ? ' open' : ''}`, 'aria-expanded': String(isOpen), 'data-at': `open:${trade.title}`,
            onclick: () => { if (isOpen) opened.delete(trade.title); else opened.add(trade.title); draw(); },
          }, h('span', { class: 'ic', html: icon(trade.icon, 26) }), h('span', {}, h('b', {}, trade.title), h('small', {}, count(total))),
          h('span', { class: 'mv-down', html: downIcon(20) })), main);
        const rows = isOpen ? h('div', { class: 'mv-subs' }, ...layers.map((l) => {
          const shown = !off.has(l.cat), name = catLabel(l.cat);
          return h('button', {
            type: 'button', role: 'checkbox', class: 'mv-sub', 'aria-checked': String(shown), 'data-cat': l.cat, 'data-at': `cat:${l.cat}`,
            onclick: () => { setLayers([l.cat], !shown); draw(); },
          }, h('span', {}, name), h('small', {}, count(l.n)), h('span', { class: 'mv-sw', 'aria-hidden': 'true' }, h('i')));
        })) : null;
        return h('div', { class: 'mv-tgroup' }, head, rows);
      }));
      if (at) list.querySelector<HTMLElement>(`[data-at="${CSS.escape(at)}"]`)?.focus({ preventScroll: true });
    };
    draw();
    sheet.body.append(line, list);
    // (shown again from the button over the view)
    const off = app.bus.on('mobile-hidden', draw), back = makeRoom(v);
    return () => { off(); back(); sheet.close(); };
  },
};
