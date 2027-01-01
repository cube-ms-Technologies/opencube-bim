// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The viewer that phones and tablets start in (src/ui/device.js says which they are): a model to look at, with a
// finger, and nothing there that changes it. It is the editor's own views, drawing and import with another face over
// them: this puts that face on and takes it off again.
//
//   home.ts      the first page: the samples, a file, what was opened before        message.ts   "Made for laptops and desktops", once
//   stage.ts     a model over the whole screen, and the tools where they are liked  tools.ts     the tools, and details.ts what is tapped
//   touch.ts     what fingers do to a view                                          menu.ts      the menu, with the way to the full editor
//   guard.ts     what keeps a project from being changed                            open.ts      opening, and what the browser keeps
//
// The full editor is the second step: it is in the menu, and its own menu leads back here (src/builtin.js). Both ways
// happen in place, with the project that is open.
import { app, shell } from '../../ctx.js';
import { byId } from '../dom.js';
import { h } from '../widgets.js';
import { autosaveKey } from '../recent.js';
import { savePrefs } from '../theme.js';
import { endTour } from '../tour.js';
import { chooseEditor, setViewing, viewing } from '../device.js';
import { bareViews } from '../../views/grips3d.js';
import { startBack } from './back.js';
import { closeSheet, sheetOpen } from './sheet.js';
import { closeList, currentView, hideStage, say, showStage, stageShown, toolOn, useTool } from './stage.js';
import { hideHome, showHome } from './home.js';
import { tellOnce } from './message.js';
import { carryIn, carryOn, reopen } from './open.js';
import { lock } from './guard.js';
import { watchPage } from './touch.js';
import { endTools } from './tools.js';
import { viewGroups } from './views.js';
import type { AppContext } from '../../ctx.js';
import type { View3D } from '../../views/view3d.js';

/** The editor, for the first time it is asked for: it starts then (src/app.js). */
let first: (() => unknown) | null = null;
/** What takes the viewer off again. */
let offs: (() => void)[] = [];
/** The editor's panels and views as they were when the viewer was opened from it, and where they looked, for the project they were of. */
let arrangement: { doc: unknown; layout: ReturnType<ReturnType<typeof shell>['win']['snapshot']>; cams: AppContext['cams'] } | null = null;

const STYLES = ['viewer', 'viewer-tools', 'viewer-home'];
let styled: Promise<unknown> | null = null;
/** The viewer's own styles, loaded with it. */
const styles = () => (styled ||= Promise.all(STYLES.map((name) => new Promise((done, fail) => {
  const link = h('link', { rel: 'stylesheet', href: new URL(`../../../styles/${name}.css`, import.meta.url).href });
  link.onload = done;
  link.onerror = () => { link.remove(); fail(new Error('The viewer could not be loaded: check the connection.')); };
  document.head.append(link);
}))).catch((e) => { styled = null; throw e; })); // (asked for again, they are loaded again)

/** Start the app in the viewer. `edit` starts the editor, once it is asked for. */
export async function startViewer(edit: () => unknown): Promise<void> {
  first = edit;
  try { await enter(); } catch (e) { first = null; lift(); throw e; } // (the editor starts in its place, and is not to be locked)
}

let entering: Promise<void> | null = null;
/** From the editor to the viewer, with the project that is open. (Asked for again before it is there, it opens once.) */
export function enterViewer(): Promise<void> {
  entering ||= overTheEditor().finally(() => { entering = null; });
  return entering;
}

/** Whether this browser has all of the open project. (With its storage off, or gone while the page was open, it takes an autosave and keeps nothing.) */
const isKept = async () => (await app.files.autosaves()).some((a) => a.key === autosaveKey(app.doc.session)) && !app.files.autosavePending();

async function overTheEditor() {
  if (viewing()) return;
  await styles();
  // What was edited so far is kept as the editor keeps it, as from here on nothing is. (Edited again meanwhile, or gone on with in another
  // tab, which took this one's copy over: once more.)
  let kept = false;
  for (let i = 0; i < 4 && !kept; i++) {
    if (i || app.files.autosavePending()) await app.files.autosaveNow();
    kept = !app.doc?.dirty || (await isKept()); // (nothing comes between this answer and the viewer, not even an edit)
  }
  if (!kept) {
    shell().toast('The viewer was not opened, as this browser could not keep your last changes. Save the project to a file first.', 'warn');
    return;
  }
  arrangement = app.doc ? { doc: app.doc, layout: shell().win.snapshot(), cams: new Map(app.cams) } : null;
  if (shell().activeView?.temp) shell().setTemp(null); // (hidden for a while in the editor: the viewer says what is hidden in it)
  endTour(); // (its card would lie over the viewer, and speak of tools that are not there)
  chooseEditor(false);
  savePrefs();
  try { await enter(); } catch (e) { lift(); throw e; }
}

/** Take the viewer's layer off the page, and its locks off the project. */
function lift() {
  setViewing(false);
  for (const off of offs) off();
  offs = [];
}

async function enter() {
  await styles();
  const root = h('div', { id: 'mv', class: 'mv' });
  document.body.insertBefore(root, byId('menus'));
  // (to the edges of a screen with a notch: the styles keep what is touched clear of it)
  const page = document.querySelector<HTMLMetaElement>('meta[name="viewport"]'), was = page?.content;
  if (page) page.content = 'width=device-width, initial-scale=1, viewport-fit=cover';
  setViewing(true);
  bareViews(true);
  offs = [
    lock(),
    watchPage(),
    startBack({ any: () => sheetOpen() || stageShown(), one: back }),
    () => { bareViews(false); if (page && was) page.content = was; root.remove(); },
  ];
  if (app.doc) { carryIn(); oneView(); stage(root); } else if (await reopen()) stage(root); else home(root);
  document.body.classList.add('started');
  tellOnce(root).then(hint); // (over it, until it is read)
}

/** The phone's Back: the sheet, then the tool or its list, then the model. */
function back() {
  if (sheetOpen()) closeSheet();
  else if (toolOn()) useTool(null);
  else if (!closeList()) goHome();
}

function home(root: HTMLElement) {
  showHome(root, () => stage(root));
}

let hinted = false;
function stage(root: HTMLElement) {
  hideHome();
  aView();
  showStage(root, goHome);
  hint();
}

/** The first model, once nothing is over it: what the fingers do. */
function hint() {
  if (hinted || !stageShown() || !app.prefs.mobileTold) return;
  hinted = true;
  say(`Drag to ${currentView()?.kind === '3d' ? 'turn' : 'move'}, pinch to zoom, tap for details`);
}

/** To the first page. The model stays open behind it, to come back to. */
export function goHome(): void {
  const root = document.getElementById('mv');
  if (!root || !stageShown()) return;
  hideStage();
  home(root);
}

/** The editor had several views open, or none that says much on a small screen: the viewer shows one. */
function oneView() {
  const ui = shell();
  if (ui.activeView) ui.closeInactive();
  else ui.win.attach(app.doc, null);
  ui.win.render();
}

/** Another view where the one on screen is none to look at here: a schedule, which the editor had open, is a wide table to work in. */
function aView() {
  const can = viewGroups().flatMap(([, views]) => views.map((v) => v.view.id)), now = currentView()?.id, ui = shell();
  if (!can.length || (now && can.includes(now))) return;
  ui.openView(can[0]);
  ui.closeInactive();
}

/** The editor's views look from where they did before the viewer was opened over them. */
function looksBack(cams: AppContext['cams']) {
  for (const [id, cam] of cams) {
    app.cams.set(id, cam);
    const v = shell().controllers.get(id);
    if (v && 'pos' in cam) (v as unknown as View3D).restoreCam(cam); else if (v) Object.assign(v, cam);
  }
}

/** On to the full editor, with the project that is open. */
export async function leaveViewer(): Promise<void> {
  if (!viewing()) return;
  chooseEditor(true);
  savePrefs();
  hideStage();
  endTools();
  hideHome();
  lift();
  const ui = shell();
  if (app.doc) {
    carryOn();
    if (arrangement?.doc === app.doc) {
      looksBack(arrangement.cams);
      ui.win.attach(app.doc, arrangement.layout);
    }
  }
  arrangement = null;
  // the panels stood still while they were out of sight
  ui.win.render();
  for (const c of ui.controllers.values()) { c.resize?.(); c.invalidate?.(); }
  if (app.doc) {
    app.browser.refresh();
    app.props.refresh();
    app.ribbon.refreshContext();
    app.ribbon.refreshState();
    ui.updateTitle();
  }
  app.viewbar.refresh();
  const edit = first;
  first = null;
  if (edit) await edit();
  else if (!app.doc) app.commands.run('startScreen');
}
