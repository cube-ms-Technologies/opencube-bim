// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The command line (Settings > Command line, or CI): commands typed by name, shortcut or CAD alias
// (L, M, CO, E) and run with Enter or Space. While a tool runs it shows the tool's prompt and its
// options as choices [Draw/Height/Chain/Offset], and takes:
//   points      x,y  (absolute)   @dx,dy  (from the last point)   @length<angle   length<angle
//   lengths     a number alone goes that far the way the pointer points
//   options     a choice's name or its first letters, then its value: Height <3000>: 2700
// Enter or Space on an empty line ends the tool, or repeats the last command. F2 opens the history.
import { app, shell } from '../ctx.js';
import { fmtLen, parseLen, lengthProblem } from '../core/units.js';
import { runChord } from './controls.js';
import { icon } from './icons.js';
import { esc } from './widgets.js';
import type { Command } from '../kernel/commands.js';
import type { PointerInput } from '../plugin-api/tools.js';
import type { ViewController as ToolViewController } from '../tools/tool.js';
import { entryIn } from '../core/lists.js';
import { part } from './dom.js';

/** The view a typed point is given to, as the running tool takes it: a view tools work in (a plan, a section, a 3D view). */
/** A control of the options bar as the command line reads it (src/tools/tool.js, opt): its kind, its name or label, its value, a select's choices, and what it calls. */
export interface OptionItem {
  readonly kind: string;
  readonly name?: string;
  readonly label?: string;
  readonly value?: unknown;
  readonly options?: readonly (readonly [value: unknown, label: string])[];
  onChange?(value: unknown): void;
  onClick?(): void;
}
/** A choice by name, and its key: its shortest unique start, typed instead of the name (shortKeys). */
export interface Choice { name: string; key: string; value?: unknown }
/** A running tool's option as a choice of the command line (keywordsOf): its kind, the option, and the length or number a select brings with it. */
export interface Keyword extends Choice { kind: string; item: OptionItem; companion?: OptionItem | null }
/** A command matching what is typed (rankCommands): tier 0 is the best; via, the CAD name it was found by. */
export interface RankedCommand { cmd: Command; tier: number; via: string }
/** A question about one option: Height <3000>: (a select's values are its choices). */
interface Question { kind: string; k: { name: string }; item: OptionItem; companion?: OptionItem | null; choices?: Choice[] }
/** A suggestion as the line is typed: a command, or a choice. */
type Hit = ({ kind: 'cmd'; k?: undefined } & RankedCommand) | { kind: 'kw'; k: Choice; tier: number };
/** What the line runs or chooses: a suggestion, or a choice typed whole. */
type Taken = Hit | { kind: 'kw'; k: Choice };
/** A typed point (parsePoint): the point, or why the text is not one. */
export type TypedPoint = { p: number[]; error?: undefined } | { p?: undefined; error: string };

/** Letters and digits only, lower case: how typed names are compared ("Save As..." is "saveas"). */
export const compact = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Names common in CAD programs, for the commands that do the same here. None of them is one of
// the app's own shortcuts (tests/actions.mjs checks), so both keep working.
export const ALIASES: Record<string, string> = {
  L: 'dline', LINE: 'dline', PLINE: 'dline',
  M: 'move', CP: 'copy', MI: 'mirrorDraw', MIRROR: 'mirrorDraw',
  EX: 'trim', EXTEND: 'trim', O: 'offset', BREAK: 'split',
  E: 'delete', ERASE: 'delete', DEL: 'delete', U: 'undo',
  Z: 'zoomFit', ZOOM: 'zoomFit', DIST: 'measure', DIM: 'dim', DLI: 'dim',
  T: 'text', MTEXT: 'text', DTEXT: 'text', H: 'region', HATCH: 'region',
  LA: 'vg', LAYER: 'vg', QSAVE: 'save', SAVEAS: 'saveAs', PLOT: 'print',
  G: 'createGroup', GROUP: 'createGroup', X: 'ungroup', EXPLODE: 'ungroup',
  MATCHPROP: 'matchType', CH: 'props', PROPERTIES: 'props',
};

/**
 * Commands matching what is typed, best first, as { cmd, tier, via }: tier 0 is an exact name,
 * shortcut or CAD name; 1 starts with it; 2 has a word starting with it; 3 has it inside the name;
 * 4 has it in where the command is (its mode, tab and panel).
 */
export function rankCommands(q: unknown, cmds: Iterable<Command>, where: (id: string) => string = () => '',
  keysOf: (cmd: Command) => readonly string[] = (cmd) => cmd.keys || []): RankedCommand[] {
  const c = compact(q);
  if (!c) return [];
  const aliases: Map<string, string[]> = new Map();
  for (const [a, id] of Object.entries(ALIASES)) { entryIn(aliases, id, () => []).push(a); }
  const list = [...cmds], taken = list.some((cmd) => keysOf(cmd).some((k) => compact(k) === c)); // (a shortcut someone chose goes before a CAD name)
  const out: RankedCommand[] = [];
  for (const cmd of list) {
    if (cmd.typed === false) continue; // (it needs something picked first: a view, a sheet, a place)
    const label = compact(cmd.label), id = compact(cmd.id);
    const keys = keysOf(cmd).map(compact);
    const al = aliases.get(cmd.id) || [];
    const alc = al.map(compact);
    // other names of the command (Dash Patterns is also "Line Patterns"), matched as its name is
    const also = (cmd.also || []).map(compact);
    let tier = 9, via = '';
    const ai = alc.indexOf(c);
    if (keys.includes(c) || label === c || id === c || also.includes(c)) tier = 0;
    else if (ai >= 0 && !taken) { tier = 0; via = al[ai]; }
    else if (label.startsWith(c) || keys.some((k) => k.startsWith(c)) || id.startsWith(c) || also.some((a) => a.startsWith(c))) tier = 1;
    else if (alc.some((a) => a.startsWith(c))) { tier = 1; via = al[alc.findIndex((a) => a.startsWith(c))]; }
    else if ([cmd.label, ...(cmd.also || [])].some((n) => String(n).toLowerCase().split(/[^a-z0-9]+/).some((w) => w?.startsWith(c)))) tier = 2;
    // inside a name, or where it is: only for three letters or more, so "he" does not bring up Sheet
    else if (c.length >= 3 && (label.includes(c) || also.some((a) => a.includes(c)))) tier = 3;
    else if (c.length >= 4 && compact(`${cmd.path || ''} ${where(cmd.id) || ''}`).includes(c)) tier = 4;
    if (tier < 9) out.push({ cmd, tier, via });
  }
  // shorter names first within a tier, so "wall" puts Wall before Wall Opening
  return out.sort((a, b) => a.tier - b.tier || a.cmd.label.length - b.cmd.label.length);
}

// A tool option's label as a name: "✓ Finish" is Finish, "Angle (°):" is Angle.
const clean = (l: unknown) => String(l ?? '').replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s*\([^)]*\)/g, '').replace(/[\s:]+$/, '').trim();

/** Each name's shortest unique start (its key, typed instead of the name), lower case. */
export function shortKeys<K extends { name: string }>(list: K[]): (K & { key: string })[] {
  const cs = list.map((k) => compact(k.name));
  list.forEach((k, i) => {
    const c = cs[i];
    let n = 1;
    while (n < c.length && cs.some((o, j) => j !== i && o.startsWith(c.slice(0, n)))) n++;
    (k as K & { key: string }).key = c.slice(0, n);
  });
  return list as (K & { key: string })[];
}

/**
 * A running tool's options as the command line's choices: { name, key, kind, item, value?, companion? }.
 * A named select asks for one of its values; a short unnamed select (Depth / Height) offers each
 * value as a choice of its own; an unlabelled length or number right after a select is its companion
 * (Height: Fixed height and its length), typed in the select's own question.
 */
export function keywordsOf(items: readonly (OptionItem | null | undefined)[]): Keyword[] {
  const out: Omit<Keyword, 'key'>[] = [];
  const seen = new Set();
  const add = (k: Omit<Keyword, 'key'>) => { const c = compact(k.name); if (!c || seen.has(c)) return; seen.add(c); out.push(k); };
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!it || it.kind === 'sep' || it.kind === 'info') continue;
    const name = clean(it.name || it.label);
    if (it.kind === 'select') {
      const next = items[i + 1];
      const companion = next && !next.label && !next.name && (next.kind === 'len' || next.kind === 'num') ? next : null;
      if (!name && (it.options?.length || 0) <= 4) { for (const [v, l] of it.options || []) add({ name: clean(l) || String(l), kind: 'choice', item: it, value: v }); continue; }
      add({ name: name || 'Choice', kind: 'select', item: it, companion });
      continue;
    }
    if (!name) {
      if ((it.kind === 'len' || it.kind === 'num') && items[i - 1]?.kind === 'select') continue; // the select's companion
      if (it.kind === 'len' || it.kind === 'num' || it.kind === 'text') add({ name: 'Value', kind: it.kind, item: it });
      continue;
    }
    if (['button', 'check', 'len', 'num', 'text'].includes(it.kind)) add({ name, kind: it.kind, item: it });
  }
  return shortKeys(out);
}

/** The choice a typed word means: its whole name, its key, or the only name starting with it. */
export function matchWord<C extends Choice>(text: unknown, list: readonly C[]): C | null {
  const c = compact(text);
  if (!c) return null;
  const exact = list.find((k) => compact(k.name) === c) || list.find((k) => k.key === c);
  if (exact) return exact;
  const starts = list.filter((k) => compact(k.name).startsWith(c));
  return starts.length === 1 ? starts[0] : null;
}

// choices matching what is typed, as suggestions ({ k, tier }), exact first
function rankWords<C extends Choice>(text: unknown, list: readonly C[]): { k: C; tier: number }[] {
  const c = compact(text);
  if (!c) return [];
  const out: { k: C; tier: number }[] = [];
  for (const k of list) {
    const n = compact(k.name);
    const tier = n === c || k.key === c ? 0 : n.startsWith(c) ? 1 : n.includes(c) ? 3 : 9;
    if (tier < 9) out.push({ k, tier });
  }
  return out.sort((a, b) => a.tier - b.tier);
}

/** The name with its key's letters marked, as HTML: <u>Wa</u>ll Axis. */
export function markKey(name: unknown, key: string): string {
  let left = key.length, out = '', open = false;
  for (const ch of String(name)) {
    if (left > 0 && /[a-z0-9]/i.test(ch)) { if (!open) { out += '<u>'; open = true; } out += esc(ch); left--; continue; }
    if (open && left === 0) { out += '</u>'; open = false; }
    out += esc(ch);
  }
  return open ? `${out}</u>` : out;
}

const round = (v: number) => Math.round(v * 1e6) / 1e6;
/**
 * A typed point: x,y, #x,y (both from the origin), @dx,dy (from the last point), @length<angle
 * and length<angle (degrees, counterclockwise from east), or @ alone (the last point). Lengths
 * are read as Length fields are (units, feet and inches, =sums). Returns { p }, { error } or
 * null when the text is not a point at all. A comma between two numbers is a point's (12000,4500 is
 * x 12000, y 4500), but where the text is a number with one or two digits after a decimal comma and a
 * unit after it, and nothing else (2,5 m), it is that length, as a Length field reads it, not a point.
 */
export function parsePoint(text: unknown, last: readonly number[] | null | undefined): TypedPoint | null {
  let s = String(text ?? '').trim();
  if (!s) return null;
  const hash = s.startsWith('#');
  if (hash) s = s.slice(1).trim();
  const rel = s.startsWith('@');
  if (rel) s = s.slice(1).trim();
  const noLast = { error: 'There is no last point yet: click one, or type x,y first.' };
  if (rel && !s) return last ? { p: [last[0], last[1]] } : noLast;
  let d: number[];
  if (s.includes('<')) {
    const [a, b] = s.split('<');
    const L = parseLen(a), deg = parseFloat(String(b).replace(/[°d]\s*$/i, ''));
    if (!Number.isFinite(L) || !Number.isFinite(deg)) return { error: `"${text}" is not a point: type a length and an angle, as @3000<90.` };
    const r = (deg * Math.PI) / 180;
    d = [L * Math.cos(r), L * Math.sin(r)];
  } else if (s.includes(',')) {
    // (2,5 m: a length with a decimal comma, as a Length field reads it; the caller reads it so. Not after #,
    // which is a point's, nor with three digits or more after the comma: 1,500 m and 12000,4500 mm stay points)
    if (!rel && !hash && /^[-+]?\d+,\d{1,2}\s*[a-z]+$/i.test(s) && Number.isFinite(parseLen(s))) return null;
    const parts = s.split(',');
    const xy = parts.slice(0, 2).map((t) => parseLen(t));
    if (parts.length > 3 || !xy.every(Number.isFinite)) return { error: `"${text}" is not a point: type x,y, as 12000,4500.` };
    d = xy;
  } else return rel ? { error: `"${text}" is not a point: type @dx,dy or @length<angle.` } : null;
  if (!rel) return { p: d.map(round) };
  if (!last) return noLast;
  return { p: [round(last[0] + d[0]), round(last[1] + d[1])] };
}

// Typed text that is a point or a length rather than a name: "3d" is a name (3D View), "3m" a length
export const isValue = (s: string) => /^[@#=]/.test(s) || parsePoint(s, [0, 0]) !== null || Number.isFinite(parseLen(s));
// text that may still become a value (5' 6"), where Space is a space and not Enter
const startsLikeValue = (s: string) => /^[-+=#@\d.(]/.test(s);
// plans and 3D views share model coordinates; a section, a drafting view or a sheet has its own
const spaceOf = (v: { kind?: string; id?: string } | null | undefined) => (v?.kind === 'plan' || v?.kind === '3d' ? 'model' : `view:${v?.id}`);
const optionsOf = (t: { options?(): readonly (OptionItem | null | undefined)[] } | null | undefined) => { try { return t?.options?.() || []; } catch { return []; } };

export class CommandLine {
  // the line's parts (init makes them): the suggestions, the tool's name, the history, the typing, the
  // choices, the prompt and what follows it
  declare el: HTMLDivElement | undefined;
  declare ac: HTMLElement;
  declare chip: HTMLElement;
  declare hist: HTMLElement;
  declare input: HTMLInputElement;
  declare kwsEl: HTMLElement;
  declare promptEl: HTMLElement;
  declare tailEl: HTMLElement;
  declare entries: string[];
  declare entryAt: number;
  declare expanded: boolean;
  declare hi: number;
  declare histTimer: ReturnType<typeof setTimeout> | undefined;
  declare hits: Hit[];
  declare keepFocus: boolean | undefined;
  declare keywords: Keyword[];
  declare last: { p: number[]; space: string } | null;
  declare lines: { kind: string; text: string }[];
  declare optsDirty: boolean;
  declare seenPrompt: string | undefined;
  declare seenTool: unknown;
  declare sub: Question | null;
  constructor() {
    this.lines = [];      // history: { kind: cmd | in | prompt | msg | warn | err, text }
    this.entries = [];    // what was typed, for Up and Down
    this.entryAt = -1;
    this.hits = [];       // suggestions: { kind: cmd | kw, cmd? | k?, tier, via? }
    this.hi = -1;
    this.keywords = [];
    this.sub = null;      // a question about one option: Height <3000>:
    this.last = null;     // the last point picked or typed: { p, space }
    this.expanded = false;
  }

  get on(): boolean { return app.prefs?.cmdline !== false; }
  get busy(): boolean { return !!app.tool && app.tool.name !== 'select'; }

  init() {
    if (this.el || typeof document === 'undefined') return;
    const bar = document.getElementById('statusbar');
    if (!bar) return;
    const el = document.createElement('div');
    this.el = el;
    el.id = 'cmdline';
    el.className = 'cmdline';
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', 'Command line');
    el.innerHTML = `<div class="cl-hist" aria-live="polite"></div><div class="cl-ac" role="listbox" hidden></div>
      <button class="cl-hbtn" type="button" title="History (F2)" aria-label="History">${icon('cmdline', 18)}</button>
      <span class="cl-tool" hidden></span><span class="cl-prompt"></span><span class="cl-kws"></span><span class="cl-tail"></span>
      <input class="cl-input" type="text" autocomplete="off" spellcheck="false" aria-label="Command" placeholder="Type a command">
      <button class="cl-off" type="button" title="Turn the command line off (CI). Settings > Command line turns it on again." aria-label="Turn the command line off">&times;</button>`;
    bar.before(el);
    const q = <E extends HTMLElement = HTMLElement>(s: string) => part<E>(el, s);
    // .cl-tool: the running tool's name (not .cl-chip, which a panel's filters may use)
    this.hist = q('.cl-hist'); this.ac = q('.cl-ac'); this.chip = q('.cl-tool'); this.promptEl = q('.cl-prompt');
    this.kwsEl = q('.cl-kws'); this.tailEl = q('.cl-tail'); this.input = q('.cl-input');
    // buttons in the line keep the typing where it is
    el.addEventListener('mousedown', (e) => { if ((e.target as Element).closest('button, .cl-ac-item')) e.preventDefault(); });
    q('.cl-hbtn').onclick = () => this.toggleHistory();
    q('.cl-off').onclick = () => { this.setOn(false); shell().toast('Command line off. Settings > Command line, or CI, turns it on again.'); };
    this.kwsEl.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('.cl-kw');
      if (!b) return;
      const k = (this.sub?.choices || this.keywords)[Number(b.dataset.i)];
      if (k) { this.log('in', k.name); this.after(() => (this.sub ? this.choose(k) : this.useKeyword(k as Keyword))); }
    });
    this.ac.addEventListener('click', (e) => {
      const it = (e.target as Element).closest<HTMLElement>('.cl-ac-item');
      const h = it && this.hits[Number(it.dataset.i)];
      if (!h) return;
      this.input.value = '';
      this.closeAc();
      this.log('in', h.kind === 'cmd' ? h.cmd.label : h.k.name);
      this.after(() => this.take(h));
    });
    this.input.addEventListener('keydown', (e) => this.onKey(e));
    this.input.addEventListener('input', () => this.onInput());
    // what was half typed goes when the pointer works in a view, so Space or a letter starts afresh
    this.input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== this.input) { this.input.value = ''; this.closeAc(); } }, 150));
    // the shell's prompt, messages and Tool Options all pass through here
    const ui = shell();
    const setPrompt = ui.setPrompt.bind(ui);
    // a tool's prompt is on this line, so the status bar does not repeat it
    ui.setPrompt = (t: string) => { setPrompt(this.on && this.busy && t && t === app.tool.prompt ? ' ' : t); this.sync(); };
    const toast = ui.toast.bind(ui);
    ui.toast = (msg: string, kind = '') => { toast(msg, kind); this.log(kind === 'err' ? 'err' : kind === 'warn' ? 'warn' : 'msg', msg); };
    const refresh = ui.refreshOptions.bind(ui);
    ui.refreshOptions = () => { refresh(); this.optsDirty = true; this.sync(); };
    app.bus?.on?.('command', ({ label }) => this.log('cmd', label));
    app.bus?.on?.('pick', ({ p, view }) => { if (p) this.last = { p: [p[0], p[1]], space: spaceOf(view) }; });
    this.apply();
    this.sync();
  }

  setOn(on: boolean) {
    app.prefs.cmdline = !!on;
    if (!on) this.input?.blur();
    this.apply();
    app.bus?.emit?.('prefs'); // Settings shows the switch as it is now
  }

  apply() {
    if (!this.el) return;
    this.el.hidden = !this.on;
    document.body.classList.toggle('cl-on', this.on);
    // the views have less (or more) room now
    const fit = () => { for (const c of app.ui?.controllers?.values?.() || []) c.resize?.(); app.ui?.fitOptions?.(); };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fit); else fit();
  }

  toolName(t = app.tool) {
    const id = app.ui?.lastToolCmd;
    return (id && app.commands.get(id)?.label) || t?.label || t?.name || '';
  }

  // ---------------------------------------------------------------- the prompt line
  sync() {
    if (!this.el) return;
    const t = app.tool;
    if (t !== this.seenTool) { this.seenTool = t; this.sub = null; this.optsDirty = true; }
    const prompt = this.busy ? String(t.prompt || '') : '';
    if (prompt && prompt !== this.seenPrompt) this.log('prompt', prompt);
    if (prompt === this.seenPrompt && !this.optsDirty) return;
    this.seenPrompt = prompt;
    this.optsDirty = false;
    this.render();
  }

  render() {
    if (!this.el) return;
    const busy = this.busy;
    const name = busy ? this.toolName() : '';
    this.chip.textContent = name;
    this.chip.hidden = !name;
    this.keywords = busy ? keywordsOf(optionsOf(app.tool)) : [];
    const sub = this.sub;
    const text = sub ? sub.k.name : busy ? String(app.tool.prompt || '') : '';
    const kws = sub ? sub.choices || [] : this.keywords;
    this.promptEl.textContent = text;
    this.promptEl.title = text;
    this.kwsEl.innerHTML = kws.length ? `[${kws.map((k, i) => `<button type="button" class="cl-kw" data-i="${i}" title="${esc(k.name)} (${esc(k.key.toUpperCase())})">${markKey(k.name, k.key)}</button>`).join('/')}]` : '';
    this.tailEl.textContent = sub ? `<${this.current(sub)}>:` : '';
    this.el.classList.toggle('cl-asking', !!sub);
    this.input.placeholder = sub ? (sub.kind === 'select' ? (sub.companion ? 'A choice, or a value' : 'A choice') : sub.kind === 'len' ? 'A length' : sub.kind === 'num' ? 'A number' : 'Text')
      : busy ? 'A point (x,y  @dx,dy  @length<angle), a length or a choice' : 'Type a command';
  }

  // an option's value now, as the question shows it: Height <3000>:
  current(sub: Question): string {
    const it = sub.item;
    if (sub.kind === 'select') {
      const l = (it.options || []).find(([v]) => String(v) === String(it.value ?? ''))?.[1] ?? '';
      return sub.companion && sub.companion.value != null ? `${l}, ${sub.companion.kind === 'len' ? fmtLen(sub.companion.value as number) : sub.companion.value}` : l;
    }
    return sub.kind === 'len' ? fmtLen(it.value as number) : String(it.value ?? '');
  }

  // ---------------------------------------------------------------- history
  log(kind: string, text: unknown) {
    const s = String(text ?? '').replace(/\s+/g, ' ').trim();
    if (!s) return;
    const prev = this.lines[this.lines.length - 1];
    if (prev && prev.kind === kind && prev.text === s && kind === 'prompt') return;
    this.lines.push({ kind, text: s });
    if (this.lines.length > 300) this.lines.splice(0, this.lines.length - 300);
    this.renderHist(kind !== 'prompt'); // prompts are kept, but only what was done shows for a moment
  }

  say(text: unknown, kind = 'msg') { this.log(kind, text); }

  renderHist(fresh: boolean) {
    const h = this.hist;
    if (!h) return;
    const lines = this.expanded ? this.lines : this.lines.slice(-3);
    const mark: Record<string, string> = { cmd: '<b class="cl-mk">&rsaquo;</b>', in: '<span class="cl-mk">&raquo;</span>' };
    h.innerHTML = lines.map((l) => `<div class="cl-line cl-h-${l.kind}">${mark[l.kind] || ''}${esc(l.text)}</div>`).join('') || '<div class="cl-line cl-h-msg">Nothing yet.</div>';
    h.classList.toggle('open', this.expanded);
    if (this.expanded) h.scrollTop = h.scrollHeight;
    if (fresh && !this.expanded) {
      h.classList.add('recent');
      clearTimeout(this.histTimer);
      this.histTimer = setTimeout(() => h.classList.remove('recent'), 6000);
    }
  }

  toggleHistory(open = !this.expanded) {
    this.expanded = open;
    this.el?.querySelector('.cl-hbtn')?.classList.toggle('on', open);
    this.renderHist(false);
    if (!open) this.hist?.classList.remove('recent');
  }

  // ---------------------------------------------------------------- typing
  /** A key pressed while no field has the focus (Shell.onKey): letters and figures start a line here. */
  takeKey(e: KeyboardEvent): boolean {
    if (!this.on || !this.el || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return false;
    e.preventDefault();
    if (e.key === ' ') { this.submit(); return true; } // Space is Enter
    this.input.focus();
    this.input.value += e.key;
    this.onInput();
    return true;
  }

  onKey(e: KeyboardEvent) {
    e.stopPropagation();
    const k = e.key, inp = this.input;
    if (k === 'Escape') {
      e.preventDefault();
      if (!this.ac.hidden) { this.closeAc(); return; }
      if (inp.value) { inp.value = ''; return; }
      if (this.sub) { this.sub = null; this.render(); return; }
      inp.blur();
      shell().escape();
      return;
    }
    if (k === 'ArrowDown' || k === 'ArrowUp') {
      e.preventDefault();
      const d = k === 'ArrowDown' ? 1 : -1;
      if (!this.ac.hidden && this.hits.length) { this.hi = (this.hi + d + this.hits.length) % this.hits.length; this.renderAc(); return; }
      // earlier lines, as in a terminal
      if (!this.entries.length) return;
      this.entryAt = this.entryAt < 0 ? (d < 0 ? this.entries.length - 1 : -1) : this.entryAt + d;
      if (this.entryAt >= this.entries.length) this.entryAt = -1;
      inp.value = this.entryAt >= 0 ? this.entries[this.entryAt] : '';
      return;
    }
    if (k === 'Tab' && this.hits.length && !this.ac.hidden) { e.preventDefault(); this.hi = (this.hi + (e.shiftKey ? -1 : 1) + this.hits.length) % this.hits.length; this.renderAc(); return; }
    if (k === 'Enter' || (k === ' ' && this.spaceIsEnter())) { e.preventDefault(); this.submit(); return; }
    if (k === 'F2') { e.preventDefault(); this.toggleHistory(); return; }
    // Undo, Save and the other keys held with Ctrl or Alt still reach the app from an empty line, but for the ones that edit text
    if (!inp.value && !((e.ctrlKey || e.metaKey) && /^[acvx]$/i.test(k))) runChord(e);
  }

  // Space runs what is typed, except inside text and lengths (5' 6")
  spaceIsEnter(): boolean {
    if (this.sub && this.sub.kind !== 'select') return false;
    const v = this.input.value.trim();
    return !v || !startsLikeValue(v);
  }

  onInput() {
    this.entryAt = -1;
    const v = this.input.value;
    // Shortcuts run as soon as they are typed (Settings > Command line): WA, DR, ... as with the line off
    if (app.prefs?.cmdlineInstant && !this.sub && /^[a-z0-9]{2,3}$/i.test(v)) {
      const sc = app.commands.shortcutMap(['pairs']);
      const K = v.toUpperCase(), cmd = sc.get(K);
      if (cmd && ![...sc.keys()].some((s) => s.length > K.length && s.startsWith(K))) {
        this.input.value = '';
        this.closeAc();
        this.log('in', K);
        this.after(() => app.commands.run(cmd));
        return;
      }
    }
    this.suggest();
  }

  suggest() {
    const s = this.input.value.trim();
    this.hits = [];
    this.hi = -1;
    if (!s || isValue(s) || (this.sub && this.sub.kind !== 'select')) { this.closeAc(); return; }
    if (this.sub) this.hits = rankWords(s, this.sub.choices ?? []).slice(0, 12).map((h): Hit => ({ kind: 'kw', ...h }));
    else {
      const kw = this.busy ? rankWords(s, this.keywords).map((h): Hit => ({ kind: 'kw', ...h })) : [];
      const where = (id: string) => app.ribbon?.where?.(id) || '';
      const keys = (c: Command) => app.commands.keysOf(c.id, 'pairs');
      const cmds = rankCommands(s, app.commands.all(), where, keys).slice(0, 9 - Math.min(kw.length, 4)).map((h): Hit => ({ kind: 'cmd', ...h }));
      this.hits = [...kw.slice(0, 4), ...cmds].sort((a, b) => a.tier - b.tier);
    }
    // a close match is ready for Enter; loose ones wait to be picked
    this.hi = this.hits.length && this.hits[0].tier <= 1 ? 0 : -1;
    this.renderAc();
  }

  renderAc() {
    const ac = this.ac;
    if (!this.hits.length || document.activeElement !== this.input) { ac.hidden = true; return; }
    ac.innerHTML = this.hits.map((h, i) => {
      if (h.kind === 'kw') return `<div class="cl-ac-item${i === this.hi ? ' on' : ''}" data-i="${i}" role="option"><span class="cl-ac-ic cl-ac-opt">&hellip;</span><span class="cl-ac-name">${markKey(h.k.name, h.k.key)}</span><span class="cl-ac-where">${this.sub ? 'Choice' : 'Option'}</span></div>`;
      const c = h.cmd;
      const where = app.ribbon?.where?.(c.id) || c.path || '';
      const keys = [...(h.via ? [h.via] : []), ...app.commands.keysOf(c.id, 'pairs').slice(0, 1)];
      return `<div class="cl-ac-item${i === this.hi ? ' on' : ''}" data-i="${i}" role="option"><span class="cl-ac-ic">${icon(c.icon, 16)}</span><span class="cl-ac-name">${esc(c.label)}</span><span class="cl-ac-where">${esc(where)}</span>${keys.map((k) => `<kbd>${esc(k)}</kbd>`).join('')}</div>`;
    }).join('');
    // over the typing, kept inside the window (nothing may scroll the window sideways)
    ac.hidden = false;
    ac.style.left = `${Math.max(4, Math.min(this.input.offsetLeft, (this.el?.clientWidth ?? 0) - ac.offsetWidth - 4))}px`;
    // the chosen one in sight inside the list only
    const on = ac.querySelector<HTMLElement>('.on');
    if (on) {
      if (on.offsetTop < ac.scrollTop) ac.scrollTop = on.offsetTop;
      else if (on.offsetTop + on.offsetHeight > ac.scrollTop + ac.clientHeight) ac.scrollTop = on.offsetTop + on.offsetHeight - ac.clientHeight;
    }
  }

  closeAc() { if (this.ac) this.ac.hidden = true; }

  // Run something from the line, then keep the typing here while a tool is asking for more.
  after(fn: () => unknown) {
    try { fn(); } catch (err) { console.error(err); this.say(`That did not work: ${(err as Error).message}`, 'err'); }
    this.render();
    const modal = document.querySelector('.modal-back');
    if (!modal && (this.sub || (this.busy && this.keepFocus))) this.input.focus();
    else this.input.blur();
    this.keepFocus = false;
  }

  remember(s: string) {
    if (this.entries[this.entries.length - 1] !== s) this.entries.push(s);
    if (this.entries.length > 50) this.entries.shift();
  }

  /** Enter (or Space) on the line. */
  submit() {
    const s = this.input.value.trim();
    this.input.value = '';
    this.closeAc();
    const pick = this.hi >= 0 ? this.hits[this.hi] : null;
    this.hits = [];
    this.hi = -1;
    if (this.sub) { this.after(() => this.answer(s, pick)); return; }
    if (!s) {
      const last = shell().lastCommand;
      if (this.busy) this.after(() => this.finishTool());
      else if (last) this.after(() => app.commands.run(last));
      else this.input.blur();
      return;
    }
    this.remember(s);
    this.log('in', s);
    if (isValue(s)) {
      if (!this.busy) { this.say('No tool is asking for a point or a length. Start one first (WA, MV, ...).', 'warn'); return; }
      const pt = parsePoint(s, this.last?.space === spaceOf(shell().activeView) ? this.last.p : null);
      if (pt?.error) { this.say(pt.error, 'warn'); return; }
      this.keepFocus = true;
      if (pt) { const at = pt.p; if (at) this.after(() => this.point(at)); return; }
      const mm = parseLen(s);
      if (Number.isFinite(mm)) { this.after(() => this.length(mm)); return; }
      this.say(`"${s}" is not a point or a length.`, 'warn');
      return;
    }
    const busy = this.busy;
    const word = busy ? matchWord(s, this.keywords) : null;
    const hit: Taken | null = pick || (word ? { kind: 'kw', k: word } : null);
    if (hit) { this.keepFocus = hit.kind === 'kw'; this.after(() => this.take(hit)); return; }
    this.say(`Unknown command "${s}". Pick one from the list as you type, or search with Ctrl+K.`, 'warn');
  }

  take(h: Taken) {
    if (h.kind === 'cmd') app.commands.run(h.cmd.id);
    else if (this.sub) this.choose(h.k);
    else this.useKeyword(h.k as Keyword);
  }

  /** Enter on an empty line while a tool runs: the tool's own Enter (finish a sketch, ...), or the end of it. */
  finishTool() {
    const t = app.tool;
    if (!t || t.name === 'select') return;
    const ev = typeof KeyboardEvent === 'function' ? new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }) : { key: 'Enter', preventDefault() {} };
    if (t.onKey?.(ev as KeyboardEvent)) { shell().activeView?.schedule?.(); return; }
    if (t.isSketch) { this.say('Finish (✓) or cancel (✗) the sketch on its tab.', 'warn'); return; }
    shell().setTool(null);
  }

  /** A typed point, given to the tool as a click there (no snapping: the point is exact). */
  point(p: number[]) {
    const v = shell().activeView, t = app.tool;
    if (!v) { this.say('Open a view first.', 'warn'); return; }
    let ev: { sx: number; sy: number; hitRaw?: null; hitId?: null; hitZ?: null };
    if (v.kind === '3d') {
      if (!t.in3d) { this.say(`${this.toolName()} takes typed points in plans.`, 'warn'); return; }
      ev = { sx: v.lastSx ?? 0, sy: v.lastSy ?? 0, hitRaw: null, hitId: null, hitZ: null };
    } else if (typeof v.toScreen === 'function') {
      const [sx, sy] = v.toScreen(p);
      ev = { sx, sy };
    } else { this.say('This view takes no points.', 'warn'); return; }
    Object.assign(ev, { view: v, x: p[0], y: p[1], raw: p, p, button: 0, shift: false, ctrl: false, alt: false, native: null, typed: true });
    // the pointer stays where it is, so the rubber band runs from the typed point to it
    if (!v.cursor) v.cursor = p;
    v.snapInfo = null;
    t.onMove?.(ev as PointerInput, v as ToolViewController);
    t.onDown?.(ev as PointerInput, v as ToolViewController);
    t.onUp?.(ev as PointerInput, v as ToolViewController);
    this.last = { p: [p[0], p[1]], space: spaceOf(v) };
    v.schedule?.(true);
  }

  /** A length alone: that far the way the pointer points, as a length typed in the view. */
  length(mm: number) {
    const v = shell().activeView, t = app.tool;
    if (!(t.acceptsLength && t.onLength)) { this.say(`${this.toolName()} takes a point here (x,y or @dx,dy), not a length.`, 'warn'); return; }
    if (!(mm > 0)) { this.say('Type a length above zero.', 'warn'); return; }
    const from = Array.isArray(t.start0) ? t.start0 : null;
    if (!v?.cursor || (from && Math.hypot(v.cursor[0] - from[0], v.cursor[1] - from[1]) < 1e-6)) { this.say('Point the way with the pointer in the view, then type the length.', 'warn'); return; }
    t.onLength(mm);
    if (Array.isArray(t.start0)) this.last = { p: [t.start0[0], t.start0[1]], space: spaceOf(v) }; // a chain goes on from its end
    v.schedule?.(true);
  }

  // ---------------------------------------------------------------- options
  useKeyword(k: Keyword) {
    const it = k.item;
    if (k.kind === 'button') it.onClick?.();
    else if (k.kind === 'check') { it.onChange?.(!it.value); this.say(`${k.name}: ${it.value ? 'off' : 'on'}`); }
    else if (k.kind === 'choice') it.onChange?.(k.value);
    else if (k.kind === 'select') this.sub = { kind: 'select', k, item: it, companion: k.companion, choices: shortKeys((it.options || []).map(([v, l]) => ({ name: clean(l) || String(l), value: v }))) };
    else this.sub = { kind: k.kind, k, item: it };
    if (!this.sub) shell().refreshOptions();
    this.optsDirty = true;
  }

  choose(c: Choice) {
    const sub = this.sub;
    if (!sub) return;
    this.sub = null;
    sub.item.onChange?.(c.value);
    shell().refreshOptions();
    // a value that brings a length with it (Height: Fixed height) asks for that length next
    if (!sub.companion) {
      const again = keywordsOf(optionsOf(app.tool)).find((k) => k.kind === 'select' && k.name === sub.k.name);
      if (again?.companion) this.sub = { kind: again.companion.kind, k: { name: sub.k.name }, item: again.companion };
    }
    this.optsDirty = true;
  }

  // the answer to an option's question; nothing typed keeps the value
  answer(s: string, pick: Hit | null) {
    const sub = this.sub;
    if (!sub) return;
    if (!s && !pick) { this.sub = null; this.optsDirty = true; return; }
    if (s) { this.remember(s); this.log('in', s); }
    if (sub.kind === 'select') {
      const choices = sub.choices ?? [];
      const c = pick?.k || matchWord(s, choices) || choices.find((x) => compact(x.value) === compact(s));
      if (c) { this.choose(c); return; }
      const comp = sub.companion;
      const v = comp ? (comp.kind === 'len' ? parseLen(s) : parseFloat(s)) : NaN;
      if (comp && Number.isFinite(v)) { comp.onChange?.(v); this.sub = null; shell().refreshOptions(); return; }
      this.say(`"${s}" is not one of the choices.`, 'warn');
      return;
    }
    let v: string | number = s;
    if (sub.kind === 'len') v = parseLen(s);
    else if (sub.kind === 'num') v = parseFloat(s);
    if (sub.kind !== 'text' && !Number.isFinite(v)) {
      this.say((sub.kind === 'len' && lengthProblem(s)) || `"${s}" is not a ${sub.kind === 'len' ? 'length' : 'number'}.`, 'warn');
      return;
    }
    this.sub = null;
    sub.item.onChange?.(v);
    shell().refreshOptions();
  }
}
