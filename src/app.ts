// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The app: builds its context and its UI and opens a project, in the edition src/main.js read.
import { app, shell } from './ctx.js';
import { Regen } from './geometry/regen.js';
import { Scene3D } from './views/scene3d.js';
import { forgetProject } from './views/forget3d.js';
import { Shell } from './ui/shell.js';
import { CommandLine } from './ui/cmdline.js';
import { Props } from './ui/props.js';
import { Browser } from './ui/browser.js';
import { ViewBar } from './ui/viewbar.js';
import { LAYOUTS, Ribbon } from './ui/ribbon.js';
import { commands } from './ui/commands.js';
import { dialogs } from './ui/dialogs.js';
import { files } from './ui/files.js';
import { initTheme, PREFS_KEY, savePrefs } from './ui/theme.js';
import { startsInViewer } from './ui/device.js';
import { uiIcon } from './ui/brand.js';
import { askName, cleanName, paintAvatar, takeGivenName } from './ui/welcome.js';
import { carryLayouts } from './ui/layout/manager.js';
import { initMainMenu } from './ui/mainMenu.js';
import { newsSeen, showWhatsNew } from './ui/whatsnew.js';
import { asksSetup, editionStartsOnScreen, initStartScreen, startOnScreen, startsOnScreen } from './ui/startScreen.js';
import { initViewLinksUI } from './ui/viewLinks.js';
import { Doc } from './model/doc.js';
import { Presence } from './kernel/presence.js';
import { ChangeLog } from './kernel/changelog.js';
import { plugins } from './kernel/plugins.js';
import { loadEdition } from './kernel/editions.js';
import kernelOwn from './builtin.js';
import type { EditionManifest } from './kernel/editions.js';
import type { CommandHelpers } from './ctx.js';
import { byId } from './ui/dom.js';

declare global {
  interface Window {
    /**
     * The app's context (src/ctx.js), for debugging and automated tests: there only when the app is served from this
     * computer (127.0.0.1, localhost) or its address has ?debug. Not named app, so that a plugin that uses app without
     * importing it fails where it is written, not only where the global is not there.
     */
    opencubeApp?: typeof app;
  }
}

function loadPrefs() {
  try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch { return {}; }
}

// Who is using the app: the name they gave, kept in this browser, and an id for the documents this page makes
// (it starts every element id: src/model/doc.js newId). The id is made afresh each time the app starts and is
// not kept, so the ids in files made at different times in one browser do not tie them to each other or to it;
// one an earlier version kept is dropped.
function identity(prefs: { clientId?: string; user?: string }) {
  if ('clientId' in prefs) { delete prefs.clientId; savePrefs(); }
  const a = new Uint8Array(6);
  crypto.getRandomValues(a);
  const clientId = [...a].map((b) => (b % 36).toString(36)).join('');
  // no made-up default: the start screen asks for a name (doc.js records changes as 'Local user' until then)
  return { clientId, user: cleanName(prefs.user) };
}

function showUser() {
  const chip = byId('user-chip');
  const n = app.identity.user;
  paintAvatar(chip, n);
  chip.title = n ? `${n}: your name on your changes and new projects. Click to change it.` : 'Add your name';
  chip.setAttribute('aria-label', n ? `Profile: ${chip.textContent}, ${n}` : 'Add your name');
}

/** Take a name: the profile picture, the open project's changes, saved layouts and preferences. */
function setUser(n: string | null | undefined) {
  const old = app.identity.user;
  if (!n || n === old) return;
  carryLayouts(old, n);
  app.prefs.user = n;
  app.identity.user = n;
  app.presence?.set({ user: n });
  if (app.doc) app.doc.user = n;
  shell().win?.save?.(true);
  showUser();
  savePrefs();
}

/**
 * First visit (or no name kept), in an edition that does not start on the start screen, which has a field for it:
 * ask for one before anything else. Skipped by automated runs (?nostart).
 */
function askNameFirst() {
  if (app.identity.user || editionStartsOnScreen() || new URLSearchParams(location.search).has('nostart')) return Promise.resolve();
  // (askName gives the name typed, or null when the dialog is cancelled)
  return (askName({ first: true }) as Promise<string | null>).then(setUser);
}

function boot() {
  // nobody has used the app in this browser before: nothing in What's new is new to them
  let firstRun = false;
  try { firstRun = localStorage.getItem(PREFS_KEY) === null; } catch { /* storage unavailable */ }
  app.prefs = loadPrefs();
  // the name the page gives (<meta name="opencube-user">), where the site that serves the app knows it: read once
  // it is known whether anyone was here before, which the settings say; layouts saved under the name before come along
  const before = app.prefs.user, given = document.querySelector<HTMLMetaElement>('meta[name="opencube-user"]')?.content;
  if (takeGivenName(app.prefs, given)) { carryLayouts(before, app.prefs.user); savePrefs(); }
  // someone new starts in the first of the layouts, with its tools named, which is what the setup then has chosen;
  // whoever was here before keeps theirs
  if (firstRun && asksSetup()) {
    const { id } = LAYOUTS[0];
    app.prefs.uiMode ??= id;
    app.prefs.toolNames ??= { [id]: true };
  }
  app.identity = identity(app.prefs);
  app.snaps = { enabled: true, end: true, mid: true, int: true, center: true, perp: true, near: true, angle: true, length: true, ...(app.prefs.snaps || {}) };
  app.toolTypes = {};
  app.toolMemory = {};
  app.cams = new Map();
  app.navMode = null;
  app.thinLines = false;
  app.snapOverride = null;
  app.selection = new Set();
  // ?strict: the document's records are frozen, so code that changes one directly throws where it happens
  Doc.strict = new URLSearchParams(location.search).has('strict');
  // who else is here and what they are doing (nobody, until a presence provider is set), and who changed what
  app.presence = new Presence({ id: `${app.identity.clientId}.${Date.now().toString(36)}`, user: app.identity.user });
  app.presence.on(() => { for (const c of app.ui?.controllers?.values?.() || []) c.schedule?.(); });
  app.bus.on('selection', (sel) => app.presence.set({ selection: [...sel].filter((id) => typeof id === 'string').slice(0, 500) }));
  app.bus.on('docattach', (doc) => { app.changelog?.dispose(); app.changelog = new ChangeLog(doc); });
  app.regen = new Regen(null);
  // an element whose geometry fails is not drawn, or only in part: said once for those that fail together (Model Checks lists them)
  let failedNow: Set<string> | null = null;
  app.regen.onFailure = (id) => {
    if (failedNow) { failedNow.add(id); return; }
    failedNow = new Set([id]);
    setTimeout(() => {
      const n = failedNow?.size || 0;
      failedNow = null;
      app.ui?.toast?.(`${n === 1 ? 'An element' : `${n} elements`} could not be drawn, or only in part. Model Checks (File > Checks) lists ${n === 1 ? 'it' : 'them'} with the reason.`, 'warn');
    }, 0);
  };
  app.scene3d = new Scene3D();
  app.bus.on('docattach', () => forgetProject(app.scene3d)); // (what it kept of the project before, GPU buffers with it)
  app.commands = commands as typeof commands & CommandHelpers; // (src/ui/commands.js has added the interface's helpers)
  app.dialogs = dialogs;
  app.files = files;
  app.bus.on('docattach', () => files.letGo());
  app.store = files.store;
  app.ui = new Shell();
  app.props = new Props(byId('properties'));
  app.browser = new Browser(byId('browser'));
  app.viewbar = new ViewBar(byId('viewbar'));
  app.ribbon = new Ribbon(byId('ribbon-tabs'), byId('ribbon'), byId('palette'));
  app.ui.init();
  initViewLinksUI(); // the frame of a view with Temporary Settings on; a word when a View Standard or Clip Zone puts an edit back
  initTheme();
  app.ribbon.render();
  // the command line under the views (Settings > Command line, CI): commands, points, lengths, options
  app.cmdline = new CommandLine();
  app.cmdline.init();
  // project window header and portal bar
  initMainMenu(byId('file-btn'));
  byId('save-btn').innerHTML = `${uiIcon('save', 16)}<span>Save</span>`;
  byId('save-btn').onclick = () => commands.run('save');
  byId('help-btn').innerHTML = uiIcon('help', 19);
  byId('help-btn').onclick = () => commands.run('shortcuts');
  showUser();
  byId('user-chip').onclick = async () => setUser((await askName({ current: app.identity.user })) as string | null);
  setInterval(savePrefs, 10000);
  window.addEventListener('beforeunload', savePrefs);
  if (/^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname) || new URLSearchParams(location.search).has('debug')) window.opencubeApp = app;
  // a failure nothing else caught (an action a click started and nobody awaits) is said, not lost;
  // the console keeps the details
  window.addEventListener('unhandledrejection', (ev) => {
    const e = ev.reason;
    app.ui?.toast?.(e?.message || String(e ?? 'Something went wrong.'), e?.code === 'refused' ? 'warn' : 'err');
  });
  if (firstRun) newsSeen(); // (now: they may leave the start screen, or load it again, before a project opens)
  initStartScreen({ setUser, savePrefs });
  // the editor: on the start screen, until a project is opened from it, or in a project at once (src/ui/startScreen.js
  // says which), or in the one the viewer has open
  const edit = async () => {
    document.body.classList.add('started'); // (a phone or a tablet shows a mark until then: styles/start.css)
    const named = askNameFirst(); // over the project as it opens; the guide and What's new wait for it
    if (!app.doc) await (startsOnScreen() ? startOnScreen() : files.startup());
    await named;
    app.bus.emit('ready', { firstRun }); // a project is open
    showWhatsNew();
  };
  // a phone or a tablet starts in the viewer, which goes on to the editor where that is asked for; without its code
  // (the connection lost, most often), in the editor
  if (startsInViewer()) {
    import('./ui/mobile/viewer.js').then((viewer) => viewer.startViewer(edit)).catch((e) => {
      console.error(e);
      app.ui?.toast('The viewer for phones and tablets could not be loaded. Check the connection, then load the page again.', 'err');
      return edit();
    });
  } else edit();
}

/**
 * Start the app in an edition (src/main.js reads its manifest). The kernel registers first, then the
 * manifest's plugins in dependency order; a plugin that cannot load, or whose `requires` the
 * manifest does not list, stops start-up with an error naming what is missing (src/kernel/editions.js).
 */
export async function start(manifest: EditionManifest) {
  plugins.register(kernelOwn);
  await loadEdition(manifest, { base: new URL('../plugins/', import.meta.url), first: [kernelOwn.id] });
  boot();
}
