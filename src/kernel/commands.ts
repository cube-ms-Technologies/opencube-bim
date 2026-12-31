// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The command registry: what the ribbon, shortcuts, the command line and command search run.
// A command is { id, label, icon, run, keys, path, also, tip, creates, opens, typed, exports } (also:
// other names search finds it by; tip: a line the ribbon's tooltip adds). Plugins add
// theirs with api.commands.register(id, def); src/ui/commands.js adds the built-in ones.
import { app, shell } from '../ctx.js';
import { commandReason } from './permissions.js';
import { shortcuts, viewKinds } from './api.js';
import { defaultKeys, keysNow, type KeyKind } from './keymap.js';
import type { CommandDefinition, CommandState, CommandStateRequest, RegisteredCommand } from '../plugin-api/commands.js';
import type { PluginTool } from '../plugin-api/tools.js';
import { entryIn } from '../core/lists.js';

/** A command as the registry keeps it: its definition with its id, label and keys filled in, and any other field its definition has. */
export type Command = RegisteredCommand & { readonly [field: string]: unknown };

const C: Map<string, Command> = new Map();
/** The keys a command was registered with: its own, and those of shortcuts.register(keys, commandId). */
const given = (c: Command): string[] => [...(c.keys || []), ...shortcuts.entries().filter(([, id]) => id === c.id).map(([k]) => k)];

// States set from outside (setState): id -> { hidden, disabled, reason }.
const STATES: Map<string, CommandStateRequest[]> = new Map();

export const commands = {
  /** Where it is set, the only commands that run (the viewer on phones and tablets: src/ui/mobile/guard.js); any other does nothing. */
  only: null as ((id: string) => boolean) | null,
  get: (id: string) => C.get(id),
  all: () => [...C.values()],
  /**
   * Add a command. Returns a function that takes it out again.
   * creates: the class of the elements it makes (it is off for users who may not make them; Create Same Type
   * on such an element runs it); opens: the kind of view it makes or opens (it is hidden while nothing shows
   * that kind: views.registerKind); typed: false keeps it out of the command line (it needs something picked
   * first: a view, a sheet, a place); exports: the format it writes, as About names it ('DXF').
   */
  register(id: string, d: CommandDefinition & { plugin?: string; readonly [field: string]: unknown }) {
    if (!id || typeof d?.run !== 'function') throw new TypeError('commands.register: an id and run() are needed');
    if (C.has(id)) throw new Error(`commands: '${id}' is already registered`);
    const c: Command = { ...d, id, label: d.label || id, keys: d.keys || [] };
    C.set(id, c);
    return () => { if (C.get(id) === c) C.delete(id); };
  },
  /**
   * Hide or switch off a command: setState(id, { hidden, disabled, reason }). Returns a function
   * that takes the state back off. Anything may call it; the ribbon, menus, shortcuts and command
   * search all honour it.
   */
  setState(id: string, state: CommandStateRequest) {
    const entry = { ...state };
    const list = entryIn(STATES, id, () => []);
    list.push(entry);
    app.ribbon?.refreshState?.();
    return () => { const i = list.indexOf(entry); if (i >= 0) list.splice(i, 1); app.ribbon?.refreshState?.(); };
  },
  /** { hidden, disabled, reason } of a command right now: what was set, and what the user may edit. */
  stateOf(id: string): CommandState {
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
  run(id: string, ...args: unknown[]) {
    const c = C.get(id);
    if (!c) { console.warn('unknown command', id); return; }
    if (this.only && !this.only(id)) return undefined;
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
    let out: unknown;
    const failed = (err: Error) => { console.error(err); shell().toast(`${c.label} failed: ${err.message}`, 'err'); app.bus?.emit('commandError', { err, label: c.label }); };
    try { out = c.run(...args); } catch (err) { failed(err as Error); }
    // (a command that runs an action is asynchronous: its failure is said the same way)
    if (out && typeof (out as Promise<unknown>).then === 'function') {
      starting.set(id, performance.now());
      out = (out as Promise<unknown>).catch(failed).finally(() => starting.delete(id));
    }
    if (!['undo', 'redo', 'delete', 'save', 'zoomFit', 'select', 'copyClipboard', 'paste', 'typeProps', 'props'].includes(id)) shell().lastCommand = id;
    return out;
  },
  /** The keys of a kind that run a command now: the ones chosen for it, or the ones it comes with (src/kernel/keymap.js). */
  keysOf(id: string, kind: KeyKind): string[] {
    const c = C.get(id);
    return c ? keysNow(id, kind, given(c), (other) => C.has(other)) : [];
  },
  /** The keys of a kind that a command comes with. */
  defaultKeysOf(id: string, kind: KeyKind): string[] {
    const c = C.get(id);
    return c ? defaultKeys(id, kind, given(c)) : [];
  },
  /** Which command each key runs now: the letters typed one after another, and the function keys and those held with Ctrl or Alt. */
  shortcutMap(kinds: readonly KeyKind[] = ['pairs', 'chords']) {
    const m: Map<string, string> = new Map();
    for (const kind of kinds) for (const id of C.keys()) for (const k of this.keysOf(id, kind)) m.set(k, id);
    // (where two commands come with one key, it is the one of shortcuts.register(keys, commandId))
    for (const [k, id] of shortcuts.entries()) if (kinds.some((kind) => this.keysOf(id, kind).includes(k))) m.set(k, id);
    return m;
  },
  search(q: string) {
    const out: Command[] = [];
    const keys = new Map([...C.keys()].map((id) => [id, [...this.keysOf(id, 'pairs'), ...this.keysOf(id, 'chords')]]));
    const exact = (c: Command) => !!keys.get(c.id)?.some((k) => k.toLowerCase() === q);
    for (const c of C.values()) {
      // where it is in the ribbon too (mode, tab, panel), so "analyze" finds what that mode holds
      // and its other names (`also`: "Line Weights" finds Line Styles)
      const hay = `${c.label} ${(c.also || []).join(' ')} ${keys.get(c.id)?.join(' ')} ${c.path || ''} ${app.ribbon?.where?.(c.id) || ''}`.toLowerCase();
      if (hay.includes(q)) out.push(c);
    }
    return out.sort((a, b) => (exact(a) ? -1 : 0) - (exact(b) ? -1 : 0));
  },
};

const starting: Map<string, number> = new Map(); // command id -> when a run of it that has not finished began

/** For commands whose code loads on first run. run = lazy(() => import('./ui.js'), 'openDialog', ...args): calls that export, and says so when it cannot start. */
// (a second run while the code is still loading is the same click twice: it does nothing, rather than
// open a second dialog over the first whose OK would undo what the first one did)
export const lazy = <K extends string>(load: () => Promise<Record<K, (...args: never[]) => unknown>>, fn: K, ...args: unknown[]) => {
  let loading = false;
  return async () => {
    if (loading) return;
    loading = true;
    let m: Record<K, (...args: never[]) => unknown>;
    try { m = await load(); } catch (err) { loading = false; console.error(err); shell().toast(`Could not start: ${(err as Error).message}`, 'err'); app.bus?.emit('commandError', { err, label: fn }); return; }
    loading = false;
    try { await (m[fn] as (...a: unknown[]) => unknown)(...args); } catch (err) { console.error(err); shell().toast(`Could not start: ${(err as Error).message}`, 'err'); app.bus?.emit('commandError', { err, label: fn }); }
  };
};
/** run = lazyTool(() => import('./tool.js'), 'MyTool', ...args): starts that tool. */
export const lazyTool = <K extends string>(load: () => Promise<Record<K, new (...args: never[]) => PluginTool>>, cls: K, ...args: unknown[]) => async () => {
  const Made = (await load())[cls] as new (...a: unknown[]) => PluginTool; // (the arguments are the ones the command gives)
  shell().setTool(new Made(...args));
};
