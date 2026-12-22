// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The command registry: what the ribbon, shortcuts, the command line and command search run.
// A command is { id, label, icon, run, keys, path, also, tip, creates, opens, typed, exports } (also:
// other names search finds it by; tip: a line the ribbon's tooltip adds). Plugins add
// theirs with api.commands.register(id, def); src/ui/commands.js adds the built-in ones.
import { app, shell } from '../ctx.js';
import { commandReason } from './permissions.js';
import { shortcuts, viewKinds } from './api.js';
                                                                                                                         
                                                         
import { entryIn } from '../core/lists.js';

/** A command as the registry keeps it: its definition with its id, label and keys filled in, and any other field its definition has. */
                                                                                

const C                       = new Map();

// States set from outside (setState): id -> { hidden, disabled, reason }.
const STATES                                     = new Map();

export const commands = {
  get: (id        ) => C.get(id),
  all: () => [...C.values()],
  /**
   * Add a command. Returns a function that takes it out again.
   * creates: the class of the elements it makes (it is off for users who may not make them; Create Same Type
   * on such an element runs it); opens: the kind of view it makes or opens (it is hidden while nothing shows
   * that kind: views.registerKind); typed: false keeps it out of the command line (it needs something picked
   * first: a view, a sheet, a place); exports: the format it writes, as About names it ('DXF').
   */
  register(id        , d                                                                            ) {
    if (!id || typeof d?.run !== 'function') throw new TypeError('commands.register: an id and run() are needed');
    if (C.has(id)) throw new Error(`commands: '${id}' is already registered`);
    const c          = { ...d, id, label: d.label || id, keys: d.keys || [] };
    C.set(id, c);
    return () => { if (C.get(id) === c) C.delete(id); };
  },
  /**
   * Hide or switch off a command: setState(id, { hidden, disabled, reason }). Returns a function
   * that takes the state back off. Anything may call it; the ribbon, menus, shortcuts and command
   * search all honour it.
   */
  setState(id        , state                     ) {
    const entry = { ...state };
    const list = entryIn(STATES, id, () => []);
    list.push(entry);
    app.ribbon?.refreshState?.();
    return () => { const i = list.indexOf(entry); if (i >= 0) list.splice(i, 1); app.ribbon?.refreshState?.(); };
  },
  /** { hidden, disabled, reason } of a command right now: what was set, and what the user may edit. */
  stateOf(id        )               {
    const out = { hidden: false, disabled: false, reason: '' };
    for (const st of STATES.get(id) || []) {
      if (st.hidden) out.hidden = true;
      if (st.disabled) { out.disabled = true; out.reason ||= st.reason || ''; }
    }
    // a command that makes or opens a view of a kind is hidden while nothing shows that kind
    const opens = C.get(id)?.opens;
    if (opens && !viewKinds.has(opens)) out.hidden = true;
    if (!out.disabled) {
      const why = commandReason(app.doc, C.get(id));
      if (why) { out.disabled = true; out.reason = why; }
    }
    return out;
  },
  run(id        , ...args           ) {
    const c = C.get(id);
    if (!c) { console.warn('unknown command', id); return; }
    // the same command again while its first run is still starting (its dialog not shown yet): a double
    // click, ignored (a second dialog over the first would undo, on its OK, what the first one did)
    const started = starting.get(id);
    if (started !== undefined && performance.now() - started < 600) return undefined;
    const st = this.stateOf(id);
    if (st.disabled || st.hidden) { if (st.reason) shell().toast?.(st.reason, 'warn'); return undefined; }
    shell().closeMenus?.();
    // in sketch mode, Modify commands act on the sketch lines
    if (app.tool?.sketchCommand?.(id)) return undefined;
    shell().pendingCommand = id;
    app.bus?.emit('command', { id, label: c.label }); // the tester kit's "last steps"
    let out         ;
    const failed = (err       ) => { console.error(err); shell().toast(`${c.label} failed: ${err.message}`, 'err'); app.bus?.emit('commandError', { err, label: c.label }); };
    try { out = c.run(...args); } catch (err) { failed(err         ); }
    // (a command that runs an action is asynchronous: its failure is said the same way)
    if (out && typeof (out                    ).then === 'function') {
      starting.set(id, performance.now());
      out = (out                    ).catch(failed).finally(() => starting.delete(id));
    }
    if (!['undo', 'redo', 'delete', 'save', 'zoomFit', 'select', 'copyClipboard', 'paste', 'typeProps', 'props'].includes(id)) shell().lastCommand = id;
    return out;
  },
  shortcutMap() {
    const m                      = new Map();
    for (const c of C.values()) for (const k of c.keys || []) m.set(k, c.id);
    for (const [k, id] of shortcuts.entries()) if (C.has(id)) m.set(k, id); // shortcuts.register(keys, commandId)
    return m;
  },
  search(q        ) {
    const out            = [];
    for (const c of C.values()) {
      // where it is in the ribbon too (mode, tab, panel), so "analyze" finds what that mode holds
      // and its other names (`also`: "Line Weights" finds Line Styles)
      const hay = `${c.label} ${(c.also || []).join(' ')} ${c.keys.join(' ')} ${c.path || ''} ${app.ribbon?.where?.(c.id) || ''}`.toLowerCase();
      if (hay.includes(q) || c.keys.some((k) => k.toLowerCase() === q)) out.push(c);
    }
    return out.sort((a, b) => (a.keys.some((k) => k.toLowerCase() === q) ? -1 : 0) - (b.keys.some((k) => k.toLowerCase() === q) ? -1 : 0));
  },
};

const starting                      = new Map(); // command id -> when a run of it that has not finished began

/** For commands whose code loads on first run. run = lazy(() => import('./ui.js'), 'openDialog', ...args): calls that export, and says so when it cannot start. */
// (a second run while the code is still loading is the same click twice: it does nothing, rather than
// open a second dialog over the first whose OK would undo what the first one did)
export const lazy =                   (load                                                         , fn   , ...args           ) => {
  let loading = false;
  return async () => {
    if (loading) return;
    loading = true;
    let m                                          ;
    try { m = await load(); } catch (err) { loading = false; console.error(err); shell().toast(`Could not start: ${(err         ).message}`, 'err'); app.bus?.emit('commandError', { err, label: fn }); return; }
    loading = false;
    try { await (m[fn]                                )(...args); } catch (err) { console.error(err); shell().toast(`Could not start: ${(err         ).message}`, 'err'); app.bus?.emit('commandError', { err, label: fn }); }
  };
};
/** run = lazyTool(() => import('./tool.js'), 'MyTool', ...args): starts that tool. */
export const lazyTool =                   (load                                                                , cls   , ...args           ) => async () => {
  const Made = (await load())[cls]                                       ; // (the arguments are the ones the command gives)
  shell().setTool(new Made(...args));
};
