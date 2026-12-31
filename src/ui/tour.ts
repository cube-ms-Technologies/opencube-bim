// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The tour: six short steps for someone who has not used the app before. The start screen offers it, and File > Take
// the Tour starts it at any time. It needs no project of its own: it runs in the one that is open, whatever is in it,
// and in a new one where none is. It draws first, so that the steps after have something to show in an empty project.
// Someone who has not set up the interface yet is asked to first (setUpOnFirst), and the steps follow what was chosen:
// they say where the tools are in that layout, and name the keys and the mouse button that work there.
//
// Each step lights the part of the window it is about, with a card beside it that says what to do there. The app
// works as always meanwhile: what the step says can be done, the card says so once it is, and Next goes on whether
// it was done or not. A step about a command the edition does not have is left out, and so are those that work in a
// plan where the project has none. What is done in it is the person's own work, and is undone like any other. The tour
// ends with its last step, with End Tour, with Escape while the card has the keyboard, or when another project or the
// start screen opens (src/ui/startScreen.js ends it). Styles: styles/start.css.
import { app, shell } from '../ctx.js';
import { firstViewId } from '../model/openingView.js';
import { byId } from './dom.js';
import { h } from './widgets.js';
import { keyStyle, keysOf, keyTip, orbitHelp, panHelp } from './controls.js';
import { setUpOnFirst } from './startScreen.js';

interface Step {
  title: string;
  text(): string;
  /** The command it is about: without it the step is left out. */
  command?: string;
  /** It works in a plan: without one it is left out. */
  plan?: boolean;
  /** Make what it is about show. */
  enter?(): void;
  /** What it lights: the card goes beside the first. */
  lit(): (Element | null | undefined)[];
  /** What the person has done of it since it came (`was`: how things were then), in a sentence, or ''. */
  done(was: Was): string;
}
/** How things were as a step came: the view open and what it looked at, and how many of a class there were. */
interface Was { view: string; look: string; walls: number; doors: number }

const view = () => shell().activeView;
const pane = () => view()?.el;
const frameOf = (id: string) => byId(id).closest('.lf');
/** A command's button, where the layout has it. */
const button = (command: string) => document.querySelector(['#ribbon', '#palette', '#ribbon-tabs'].map((at) => `${at} [data-cmd="${command}"]`).join());
/** Where a layout has its tools, in words. */
const PLACE = { palette: 'in the tools at the left', full: 'in the ribbon', minimal: 'in the row at the top' };
/** Where a command's button is, for a sentence that has named it: an icon without its name is told by its light. */
const placeOf = (command: string): string => {
  if (!button(command)) return '';
  const { layout } = app.ribbon;
  return app.ribbon.namesIn(layout) ? ` ${PLACE[layout]}` : `, the lit icon ${PLACE[layout]}`;
};
const count = (cat: string): number => app.doc?.byCat(cat).length ?? 0;
/** What a plan looks at: its middle and its scale, once it has been zoomed to fit. */
const look = () => { const v = view() as { cx?: number; cy?: number; k?: number; fitted?: boolean } | null; return v?.fitted ? [v.cx, v.cy, v.k].join() : ''; };
const now = (): Was => ({ view: view()?.id ?? '', look: look(), walls: count('wall'), doors: count('door') });
/** How a command is typed: with the command line on, Enter runs what was typed. */
const typed = (command: string): string => {
  const keys = keysOf(command)[0];
  return keys ? `, or type ${keys}${keyStyle() === 'typed' ? ' and press Enter' : ''}` : '';
};
/** In a narrow window the panels lie over the views: fold them away. */
const fold = () => { if (shell().win.narrow) shell().win.setDrawer(false); };
const views = () => [...(app.doc?.c.views.values() ?? [])];
const plans = () => views().filter((v) => v.kind === 'plan');
/** The view of the whole model, where the project has one. */
const whole = () => views().find((v) => v.kind === '3d');
/**
 * Show the plan to work in: the floor plan that is open (unless `back`: to the one drawn in), else the one the tour was
 * last in, else the one the project opens on, else its first.
 */
function toPlan(back = false) {
  fold();
  const all = plans(), floors = all.filter((v) => v.sub === 'floor');
  const known = [back ? '' : view()?.id, home, app.doc && firstViewId(app.doc)];
  const plan = known.map((id) => floors.find((v) => v.id === id)).find((v) => v) ?? floors[0] ?? all[0];
  if (!plan) return;
  home = plan.id;
  if (view()?.id !== home) shell().openView(home);
}
const drawing = (command: string) => () => {
  toPlan();
  shell().setTool(null);
  app.ribbon.showCommand(command);
  button(command)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); // (a row or a palette with more than there is room for)
};

const STEPS: Step[] = [
  {
    title: 'Draw a wall',
    command: 'wall',
    plan: true,
    text: () => `Choose Wall${placeOf('wall')}${typed('wall')}. Then click in the plan where it starts and where it ends.`,
    enter: drawing('wall'),
    lit: () => [button('wall'), pane()],
    done: (was) => (count('wall') > was.walls ? `You drew a wall. Escape puts the tool away, and Undo${keyTip('Ctrl+Z')} takes it out again.` : ''),
  },
  {
    title: 'Add a door',
    command: 'door',
    plan: true,
    text: () => (count('wall') ? `Choose Door${placeOf('door')}${typed('door')}. Then click on a wall: the opening is cut for you.`
      : 'A door goes in a wall, and this project has none yet. Go back to draw one, or go on without.'),
    enter: drawing('door'),
    lit: () => [button('door'), pane()],
    done: (was) => (count('door') > was.doors ? 'You added a door. If the wall moves, the door goes with it.' : ''),
  },
  {
    title: 'Look around the plan',
    plan: true,
    text: panHelp,
    enter: () => { shell().setTool(null); toPlan(); },
    lit: () => [pane()],
    done: (was) => (was.look && view()?.id === was.view && look() !== was.look ? 'That is how you move in every drawing.' : ''),
  },
  {
    title: 'Open another view',
    text: () => {
      const all = whole()?.name;
      return `Every plan, section and 3D view of the project is listed here. Double-click one to open it${all ? `: ${all} shows the whole model` : ''}.`;
    },
    enter: () => {
      shell().setTool(null);
      shell().win.show('browser');
      const id = whole()?.id;
      if (id) byId('browser').querySelector(`[data-view="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' }); // (its place in a long list)
    },
    lit: () => [frameOf('browser'), pane()],
    done: (was) => {
      const v = view();
      if (!v?.view || v.id === was.view) return '';
      return `You opened ${shell().viewTitle(v.view)}.${v.kind === '3d' ? ` ${orbitHelp()}` : ''}`;
    },
  },
  {
    title: 'Change anything',
    text: () => 'Click what you drew, or anything else in the view. Its type, sizes and materials appear here, and the model follows what you change.',
    enter: () => { toPlan(true); shell().setTool(null); shell().setSelection([]); shell().win.show('properties'); },
    lit: () => [frameOf('properties'), pane()],
    done: () => (app.selection.size ? `These are its properties. Undo${keyTip('Ctrl+Z')} takes back any change.` : ''),
  },
  {
    title: 'Save your work',
    text: () => `Your project is kept in this browser as you go. Save writes it to a file (${app.files.saveFormat().ext}) that is yours to keep and to share.${
      own && lastStep() !== before ? ` What you did in the tour is part of it now: Undo${keyTip('Ctrl+Z')} takes it out again, one step at a time.` : ''}`,
    enter: () => { fold(); shell().setTool(null); },
    lit: () => [byId('save-btn')],
    done: () => '',
  },
];

const steps = () => STEPS.filter((s) => (!s.command || app.commands.get(s.command)) && (!s.plan || !app.doc || plans().length));
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];
/** How long the tour is, in words ("six short steps"): in the open project, or in a new one where none is. */
export function tourSteps(): string {
  const n = steps().length;
  return `${WORDS[n] ?? n} short steps`;
}

let end: (() => void) | null = null;
let home = ''; // (the plan it was last in)
let own = false; // (it runs in a project that was open already)
let before: unknown; // (the last thing done in the project before it)
const lastStep = () => app.doc?.undoStack.at(-1);

/** Give the tour in the open project, which stays as it is, or in a new one where none is open. */
export async function takeTour(): Promise<void> {
  endTour();
  own = !!app.doc;
  if (!own) await app.files.newProject('Tour project');
  // (a moment after the dialog has closed, which gives the focus back to what had it)
  setUpOnFirst(null, () => setTimeout(() => {
    if (!app.doc) return;
    endTour();
    home = '';
    before = lastStep();
    begin();
  }));
}
export function endTour(): void { end?.(); }

const GAP = 14;
interface Box { x: number; y: number; w: number; h: number }
function boxOf(e: Element | null | undefined): Box | null {
  if (!e || e.ownerDocument !== document) return null; // (a view in a window of its own)
  const r = e.getBoundingClientRect();
  // (a tool scrolled out of its row or palette is not to be seen)
  const o = e.closest('#palette, .rmin-tools, #ribbon')?.getBoundingClientRect() ?? { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  const x = Math.max(0, o.left, r.left), y = Math.max(0, o.top, r.top);
  const w = Math.min(innerWidth, o.right, r.right) - x, hh = Math.min(innerHeight, o.bottom, r.bottom) - y;
  return w > 4 && hh > 4 ? { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(hh) } : null;
}
const placed = (b: Box) => ({ left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` });
const along = (a: number, aw: number, b: number, bw: number) => Math.max(0, Math.min(a + aw, b + bw) - Math.max(a, b));
const common = (a: Box, b: Box) => along(a.x, a.w, b.x, b.w) * along(a.y, a.h, b.y, b.h);

/** Where a card of this size goes: beside the first of the boxes, where it covers the least part of them (of the first most of all). */
export function besides(boxes: readonly Box[], w: number, hh: number, W = innerWidth, H = innerHeight): { x: number; y: number } {
  const [b] = boxes;
  if (!b) return { x: W - w - GAP, y: H - hh - GAP };
  const at = (x: number, y: number) => ({ x: Math.max(GAP, Math.min(x, W - w - GAP)), y: Math.max(GAP, Math.min(y, H - hh - GAP)) });
  const places = [
    at(b.x - w - GAP, b.y), at(b.x + b.w + GAP, b.y), at(b.x, b.y + b.h + GAP), at(GAP, b.y + b.h + GAP),
    at(b.x + b.w - w, b.y + b.h + GAP), at(b.x, b.y - hh - GAP), at(b.x + b.w - w - GAP, b.y + GAP),
  ];
  const covers = (p: { x: number; y: number }) => boxes.reduce((n, o, i) => n + common({ ...p, w, h: hh }, o) / (o.w * o.h) * (i ? 1 : 4), 0);
  return places.reduce((best, p) => (covers(p) < covers(best) ? p : best));
}

function begin(): void {
  const list = steps();
  let at = 0, was = now(), drawn = '';
  const nth = h('p', { class: 'tr-n' }), title = h('h2', { id: 'tour-title' }), said = h('p', { id: 'tour-text' }), did = h('p', { class: 'tr-did' });
  const leave = h('button', { type: 'button', class: 'ss-more tr-end', onclick: () => endTour() }, 'End tour');
  const back = h('button', { type: 'button', class: 'btn', onclick: () => go(at - 1) }, 'Back');
  const next = h('button', { type: 'button', class: 'btn primary', onclick: () => (leave.hidden ? endTour() : go(at + 1)) });
  const card = h('section', { class: 'tr-card', role: 'dialog', 'aria-labelledby': 'tour-title', 'aria-describedby': 'tour-text' },
    h('div', { class: 'tr-said', 'aria-live': 'polite' }, nth, title, said, did),
    h('div', { class: 'tr-acts' }, leave, back, next));
  const dim = h('div', { class: 'tr-dim' }), rings = h('div', { class: 'tr-rings' });
  const root = h('div', { id: 'tour' }, dim, rings, card);

  function go(to: number) {
    at = to;
    const s = list[at];
    s.enter?.();
    was = now();
    nth.textContent = `Step ${at + 1} of ${list.length}`;
    title.textContent = s.title;
    did.textContent = '';
    back.hidden = !at;
    leave.hidden = at === list.length - 1; // (Done is the same)
    next.textContent = leave.hidden ? 'Done' : 'Next';
    draw();
  }
  /** The light and the card where the window has things now, and what has been done of the step. */
  function draw() {
    const s = list[at];
    was.look ||= look(); // (the view zooms to fit a moment after it opens)
    const text = s.text(), done = s.done(was); // (what it says may depend on what has been drawn)
    if (said.textContent !== text) said.textContent = text;
    if (did.textContent !== done) did.textContent = done;
    // (what lies under the first, as a view does under a panel in a narrow window, is not lit)
    const boxes = s.lit().map(boxOf).filter((b): b is Box => !!b).filter((b, i, all) => !i || !common(b, all[0]));
    const place = besides(boxes, card.offsetWidth, card.offsetHeight);
    const key = JSON.stringify([boxes, place, innerWidth, innerHeight]);
    if (key === drawn) return;
    drawn = key;
    dim.hidden = !boxes.length;
    dim.style.clipPath = `path(evenodd, "M0 0H${innerWidth}V${innerHeight}H0Z${boxes.map((b) => `M${b.x} ${b.y}h${b.w}v${b.h}h${-b.w}Z`).join('')}")`;
    rings.replaceChildren(...boxes.map((b) => h('div', { style: placed(b) })));
    Object.assign(card.style, { left: `${place.x}px`, top: `${place.y}px` });
  }

  // (Escape puts a tool away while the pointer works in the plan: it ends the tour only from the card's own buttons)
  card.onkeydown = (e) => {
    if (e.key !== 'Escape' || !(e.target as Element).matches(':focus-visible')) return;
    e.preventDefault();
    e.stopPropagation();
    endTour();
  };
  document.body.insertBefore(root, byId('menus'));
  const timer = setInterval(draw, 200);
  addEventListener('resize', draw);
  const off = app.bus.on('docattach', () => endTour());
  end = () => {
    end = null;
    clearInterval(timer);
    removeEventListener('resize', draw);
    off();
    root.remove();
  };
  go(0);
  next.focus();
}
