// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A line with a handle at each end, as a phone has one to shorten a film: what is between the two stays, and either of
// them drawn inwards cuts from its side. What is left is moved along by a finger on it, as it is: a slice goes through the
// whole model so. The viewer's Cut has a line for each direction (src/ui/mobile/cut.js).
import { h } from '../widgets.js';

/** An end of the line: the low one (the bottom, or where the numbers begin), or the high one. */
export type End = 0 | 1;
/** A line across it: a storey's floor, or a line of the grid with its name. */
export interface Mark { at: number; name?: string }
export interface TrimOptions {
  /** It stands, with its low end at the bottom, or it lies. */
  upright: boolean;
  /** The first place on it and the last (mm), where a place is on it (0 to 1), and which place is there. */
  from: number;
  to: number;
  part(at: number): number;
  place(part: number): number;
  /** What an end is called, and what is said of where it is. */
  name(end: End): string;
  says(end: End, at: number): string;
  marks: readonly Mark[];
  /** An end is to go to a place: what it belongs to decides how far, and shows it. */
  move(end: End, at: number): void;
  /** Both are, with what is between them as long as it was. */
  slide(low: number, high: number): void;
}
export interface Trim {
  el: HTMLElement;
  /** Show the ends where they are (null: where the line ends). `swapped`: the high end of a line that lies is at the left. */
  show(ends: readonly [number | null, number | null], swapped?: boolean): void;
}

const GRAB = 26; // (CSS pixels: how long a handle is along the line, as in styles/viewer-tools.css)
const BESIDE = 14; // (and how far beside one a finger still has it)
const CATCH = 5; // (so near its own end a handle goes all the way)
const APART = 20, HALF = 6; // (names nearer to each other than this would run into one another, and half of one)
const STEP = 100, STRIDE = 1000; // (mm, by the arrow keys and by Page Up and Page Down)
const KEYS: { [key: string]: number | undefined } = {
  ArrowUp: STEP, ArrowRight: STEP, ArrowDown: -STEP, ArrowLeft: -STEP, PageUp: STRIDE, PageDown: -STRIDE, Home: -Infinity, End: Infinity,
};

export function trim(o: TrimOptions): Trim {
  let at: [number, number] = [o.from, o.to], swapped = false;
  const way = o.upright ? 'vertical' : 'horizontal';
  // (the handles are told by where they are on the screen: the first is at the left, or at the bottom)
  const ends = [0, 1].map((i) => {
    const text = h('span', { class: 'mv-slabel' });
    return { el: h('div', { class: `mv-handle ${i ? 'last' : 'first'}`, role: 'slider', tabindex: '0', 'aria-orientation': way }, text), text };
  });
  const keep = h('div', { class: 'mv-keep' }, ...ends.map((e) => e.el));
  const marks = o.marks.map((m) => ({ ...m, el: h('i', { class: 'mv-mark', 'aria-hidden': 'true' }, m.name ? h('b', {}, m.name) : null) }));
  const el = h('div', { class: `mv-trim ${o.upright ? 'up' : 'flat'}` }, keep, ...marks.map((m) => m.el));

  /** Where a place is on the screen, from the first handle's side (0) to the last one's (1), and back. */
  const seen = (mm: number) => (swapped ? 1 - o.part(mm) : o.part(mm));
  const placed = (p: number) => o.place(swapped ? 1 - p : p);
  /** Which end of the line a handle is. */
  const endOf = (i: number): End => ((i === 1) !== swapped ? 1 : 0);

  const show = (to: readonly [number | null, number | null], swap = false) => {
    at = [to[0] ?? o.from, to[1] ?? o.to];
    swapped = swap;
    const [a, b] = [0, 1].map((i) => seen(at[endOf(i)]));
    keep.style.setProperty('--a', String(a));
    keep.style.setProperty('--b', String(b));
    for (const [i, e] of ends.entries()) {
      const end = endOf(i), is = o.says(end, at[end]);
      e.el.classList.toggle('cut', to[end] != null);
      if (e.text.textContent !== is) e.text.textContent = is;
      e.el.setAttribute('aria-label', o.name(end));
      for (const [k, v] of [['min', o.from], ['max', o.to], ['now', at[end]]] as const) e.el.setAttribute(`aria-value${k}`, String(Math.round(v)));
      e.el.setAttribute('aria-valuetext', to[end] == null ? 'Nothing cut away' : is);
    }
    // (a name that would run into the one before it, or that a handle would cover in part, is left out)
    const long = (o.upright ? el.clientHeight : el.clientWidth) - 2 * GRAB, under = [a * long - GRAB, b * long];
    let last = -Infinity;
    for (const m of [...marks].sort((x, y) => seen(x.at) - seen(y.at))) {
      const p = seen(m.at), x = p * long, near = x - last < APART;
      m.el.style.setProperty('--at', String(p));
      m.el.classList.toggle('bare', near || under.some((u) => x > u - HALF && x < u + GRAB + HALF));
      m.el.classList.toggle('gone', p < a || p > b);
      if (!near) last = x;
    }
  };

  // a handle goes with the finger from where it was taken, and what is between them too, once there is less of it than all.
  // A press elsewhere brings the nearer handle there first. (A handle is on the far side of where the model is cut.)
  type Held = { id: number; i: number; by: number } | { id: number; i: null; x: number; was: [number, number] };
  let held: Held | null = null;
  const along = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    return { x: o.upright ? r.bottom - e.clientY : e.clientX - r.left, long: Math.max(1, (o.upright ? r.height : r.width) - 2 * GRAB) };
  };
  const within = (p: number) => Math.min(1, Math.max(0, p));
  const follow = (e: PointerEvent) => {
    if (held?.id !== e.pointerId) return;
    const { x, long } = along(e);
    if (held.i == null) {
      const [low, high] = held.was, by = placed(within((x - GRAB) / long)) - placed(within((held.x - GRAB) / long));
      const far = Math.min(o.to - high, Math.max(o.from - low, by));
      o.slide(low + far, high + far);
      return;
    }
    const { i } = held, p = (x - held.by - GRAB) / long, left = (i ? 1 - p : p) * long;
    o.move(endOf(i), placed(left < CATCH ? i : within(p)));
  };
  el.addEventListener('pointerdown', (e) => {
    if (e.button || held) return;
    e.preventDefault();
    e.stopPropagation();
    const { x, long } = along(e), [a, b] = [0, 1].map((i) => GRAB + seen(at[endOf(i)]) * long), near = Math.min(BESIDE, (b - a) / 3);
    const i = x - a < b - x ? 0 : 1, out = i ? x - b : a - x;
    el.setPointerCapture(e.pointerId);
    if (out < -near && b - a < long - 1) {
      held = { id: e.pointerId, i: null, x, was: at };
      keep.classList.add('held');
      return;
    }
    const taken = out >= -near && out < GRAB + BESIDE;
    held = { id: e.pointerId, i, by: taken ? x - (i ? b : a) : (i ? GRAB : -GRAB) / 2 };
    ends[i].el.classList.add('held');
    ends[i].el.focus({ preventScroll: true });
    if (!taken) follow(e);
  });
  el.addEventListener('pointermove', follow);
  const drop = (e: PointerEvent) => {
    if (held?.id !== e.pointerId) return;
    held = null;
    for (const c of [keep, ...ends.map((x) => x.el)]) c.classList.remove('held');
  };
  el.addEventListener('pointerup', drop);
  el.addEventListener('pointercancel', drop);
  for (const [i, e] of ends.entries()) {
    e.el.addEventListener('keydown', (k) => {
      const by = KEYS[k.key];
      if (!by) return;
      k.preventDefault();
      o.move(endOf(i), at[endOf(i)] + (swapped ? -by : by));
    });
  }
  return { el, show };
}
