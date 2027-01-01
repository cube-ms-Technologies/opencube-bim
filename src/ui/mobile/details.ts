// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The viewer's details: what a tap picks shows as selected, and a sheet says what it is (src/ui/mobile/facts.js), with
// buttons to hide it, to see it alone and to zoom to it. Pulled up, or with All details, it says all there is to read.
import { app, shell } from '../../ctx.js';
import { nested } from '../../kernel/api.js';
import { subRef } from '../../model/nested.js';
import { h } from '../widgets.js';
import { factsOf } from './facts.js';
import { hideElement, isolated, isolateElement, showEverything } from './hidden.js';
import { downIcon, hideIcon, isolateIcon, showIcon, zoomIcon } from './icons.js';
import { built } from './layers.js';
import { openSheet } from './sheet.js';
import { bringOut, fit } from './sight.js';
import { currentView, frameAgain, frameWhole, toolOn, useTool } from './stage.js';
import { onGlass } from './touch.js';
import type { ViewController } from '../../tools/tool.js';
import type { CanvasView } from '../../views/canvasView.js';
import type { View3D } from '../../views/view3d.js';
import type { Sheet } from './sheet.js';

/** What was picked: an element, or one inside it (a linked model's). */
interface Pick { id: string; sub: number | null }

const REACH = 9; // (CSS pixels round a tap in 3D where it met nothing: a railing or a pipe is thinner than a finger)
const TWICE = 350, NEAR = 30; // (ms after a tap, and CSS pixels from it: a second one there is for the view, not for the sheet that came up under it)
const ROUND = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);

/** What is under a tap: in a drawing, the nearest thing that is built, and the room where there is none near. */
function pickAt(v: ViewController, x: number, y: number): Pick | null {
  if (v.kind === '3d') {
    const view = v as unknown as View3D, reach = onGlass(REACH);
    let all = view.candidatesAt(x, y);
    for (const [dx, dy] of ROUND) { if (all.length) break; all = view.candidatesAt(x + dx * reach, y + dy * reach); }
    return deepest(all);
  }
  const flat = v as unknown as CanvasView;
  const thing = (it: { cat?: string }) => !!it.cat && it.cat !== 'room' && built(it.cat);
  const near = (tolPx: number, filter: (it: { cat?: string }) => boolean) => deepest(flat.candidates(x, y, { tolPx: onGlass(tolPx), filter }));
  return near(5, thing) || near(10, thing) || near(5, (it) => it.cat === 'room') || near(14, thing);
}
/** The first of what is under a tap, or what is inside it (in a linked model, the element that was tapped). */
function deepest(all: readonly { id: string; sub: number | null }[]): Pick | null {
  const first = all[0];
  if (!first) return null;
  const inner = nested.has(app.doc.el(first.id)?.cat as string) ? all.find((c) => c.id === first.id && c.sub != null) : null;
  return { id: first.id, sub: (inner || first).sub ?? null };
}

let open: { at: Pick; sheet: Sheet } | null = null;
// the tap that picked it, or the latest of those that came right after it: when the finger was lifted, by its own clock, and where in the window
let last = { t: -Infinity, x: 0, y: 0 };

/** What was tapped (CSS pixels from the view's corner): it is selected and its details open, or, where there is nothing, they close. */
export function tapped(x: number, y: number, t: number): void {
  const v = currentView(), at = v && pickAt(v, x, y);
  if (!v || !at) { closeDetails(); return; }
  show(at);
  const c = v.el.getBoundingClientRect();
  last = { t, x: x + c.left, y: y + c.top };
  bringOut(v, x, y);
}

/** Zoom to what was tapped twice, or to the whole model where there is nothing. */
export function zoomTo(x: number, y: number, t: number): void {
  const v = currentView();
  if (!v || toolOn()?.id === 'walk') return;
  // (the first of the two taps picked it, and may have brought it out from under the sheet, so that it is no longer at this spot)
  const second = t - last.t < TWICE;
  if (second) last.t = t; // (a third may come down on the sheet, which was not under this one yet)
  const at = open && second ? open.at : pickAt(v, x, y);
  if (at) fit(v, [at.id]); else frameWhole(true);
}
/** And to what has its details open. */
function zoomToOpen() {
  const v = currentView();
  if (v && open && toolOn()?.id !== 'walk') fit(v, [open.at.id]);
}

/** Close the details and let go of what is selected. */
export function closeDetails(): void {
  if (open) open.sheet.close();
  else if (app.selection.size && app.doc) shell().setSelection([]);
}

function show(at: Pick) {
  if (open?.at.id === at.id && open.at.sub === at.sub) return;
  const facts = factsOf(at.id, at.sub);
  if (!facts) { closeDetails(); return; }
  if (!open) {
    const sheet = openSheet({
      title: facts.title, sub: facts.sub || ' ', cls: 'mv-details',
      onUp: () => tall(true),
      onDown: () => { const was = sheet.el.classList.contains('tall'); if (was) tall(false); return was; },
      onClose: () => { open = null; if (app.doc) shell().setSelection([]); frameAgain(); },
    });
    open = { at, sheet };
    // A second tap where the first was, which has the sheet under it by now, is for the view, and so is a third. (Told by
    // when it was made: a busy phone hears of it late, and of its click only once the next press has come. So each click
    // goes by its own press, and where a browser does not say which that is, by the latest. A key's click has none.)
    const second = new Map<number, boolean>();
    let latest = false;
    const taken = (e: PointerEvent | MouseEvent) => {
      const { pointerId } = e as PointerEvent;
      if (e.type === 'pointerdown') {
        latest = e.timeStamp - last.t < TWICE && Math.hypot(e.clientX - last.x, e.clientY - last.y) < onGlass(NEAR);
        second.set(pointerId, latest);
        if (!latest) last.t = -Infinity; // (after a press somewhere else none is)
      }
      if (!(second.get(pointerId) ?? (latest && !!e.detail))) return;
      e.preventDefault(); e.stopPropagation();
      if (e.type !== 'click') last.t = e.timeStamp; else { second.delete(pointerId); zoomToOpen(); }
    };
    for (const type of ['pointerdown', 'pointerup', 'click'] as const) sheet.el.addEventListener(type, taken, true);
  }
  const { el, body } = open.sheet;
  open.at = at;
  // (the sheet that is open says the other element's: it stays as it is, small or at its full height)
  const title = el.querySelector('.mv-title h2'), sub = el.querySelector('.mv-title p');
  if (title) title.textContent = facts.title;
  if (sub) sub.textContent = facts.sub || ' ';
  body.scrollTop = 0;
  const figures = facts.figures.map(([label, value]) => h('div', {}, h('dt', {}, label), h('dd', {}, value)));
  const acts = h('div', { class: 'mv-acts' });
  const more = h('button', { type: 'button', class: 'mv-more', onclick: () => tall(!el.classList.contains('tall')) });
  body.replaceChildren(
    ...(figures.length ? [h('dl', { class: 'mv-figs' }, ...figures)] : []), acts, more,
    h('div', { class: 'mv-all' }, ...facts.groups.map((g) => h('section', {}, h('h3', {}, g.title),
      h('dl', { class: 'mv-dl' }, ...g.rows.flatMap(([label, value]) => [h('dt', {}, label), h('dd', {}, value)]))))));
  actions(acts, at);
  tall(el.classList.contains('tall'));
  shell().setSelection([at.sub == null ? at.id : subRef(at.id, at.sub)], { member: true });
}

/** The sheet at its full height, with all there is to read, or small. */
function tall(on: boolean) {
  const el = open?.sheet.el, more = el?.querySelector('.mv-more');
  if (!open || !el || !more) return;
  el.classList.toggle('tall', on);
  more.setAttribute('aria-expanded', String(on));
  more.innerHTML = downIcon(22);
  more.prepend(h('span', {}, on ? 'Fewer details' : 'All details'));
  if (!on) open.sheet.body.scrollTop = 0;
}

/** Hide, Isolate and Zoom. (An element of a linked model is hidden with the whole of it, so it is only zoomed to.) */
function actions(box: HTMLElement, at: Pick) {
  const button = (picture: string, name: string, go: () => void) =>
    h('button', { type: 'button', class: 'mv-b', onclick: go, html: picture }, h('span', {}, name));
  const zoom = button(zoomIcon(22), 'Zoom', () => {
    if (toolOn()?.id === 'walk') useTool(null); // (from where they stood before they walked)
    const v = currentView();
    if (v) fit(v, [at.id]);
  });
  box.replaceChildren(...(at.sub == null ? [
    button(hideIcon(22), 'Hide', () => { closeDetails(); hideElement(at.id); }),
    isolated(at.id) ? button(showIcon(22), 'Show all', showEverything) : button(isolateIcon(22), 'Isolate', () => isolateElement(at.id)),
  ] : []), zoom);
}

// (isolated, or all shown again, from here or from the button over the view: the buttons say what they do now)
app.bus.on('mobile-hidden', () => {
  const box = open?.sheet.el.querySelector<HTMLElement>('.mv-acts');
  if (open && box) actions(box, open.at);
});
