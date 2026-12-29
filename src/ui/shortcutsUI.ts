// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Keyboard Shortcuts: what each command's keys are, and other ones chosen for it (src/kernel/keymap.js says what a
// key may be and keeps them). It shows the letters of the way of typing in use (two letters, or one) and the keys
// held with Ctrl or Alt. Pressing a key's button asks for another in its place, + asks for one more; a key that is
// another command's is taken from it only by a button that says so. Styles: styles/app.css (.sc-*).
import { app, shell } from '../ctx.js';
import { caution, chordOf, chosenKeys, clash, KEY_KINDS, kindOf, readShortcuts, refusal, type KeyKind } from '../kernel/keymap.js';
import { keysOf, keyStyle, letterKind, setKeys, setShortcuts } from './controls.js';
import { confirm, modal } from './dialogs.js';
import { download, h, pickFile } from './widgets.js';
import type { Command } from '../kernel/commands.js';

/** The key being chosen: for a command, in place of one of its keys or ('') as one more. */
interface Asking { id: string; old: string }

/** What a file of shortcuts says it is. */
const FORMAT = 'keyboard-shortcuts';
const LARGEST = 1 << 20;

const C = () => app.commands;
const kinds = (): KeyKind[] => [letterKind(), 'chords'];
const nameOf = (id: string) => C().get(id)?.label ?? id;
const changed = (id: string) => kinds().some((k) => C().keysOf(id, k).join() !== C().defaultKeysOf(id, k).join());
const anyChosen = () => KEY_KINDS.some((k) => Object.keys(chosenKeys()[k] ?? {}).length);
/** The other commands that would lose a key of their own if `id` had this one. */
const losers = (key: string, id: string): string[] => {
  const kind = kindOf(key);
  return kind ? [...C().shortcutMap([kind])].filter(([k, other]) => other !== id && clash(kind, k, key)).map(([, other]) => other) : [];
};

/** The keys with one in place of another ('': one more). Letters that begin, or are begun by, the new one go. */
function replaced(id: string, kind: KeyKind, old: string, key: string): string[] {
  const list = C().keysOf(id, kind).filter((k) => k === old || !clash(kind, k, key));
  return kindOf(old) === kind && list.includes(old) ? list.map((k) => (k === old ? key : k)) : [...list, key];
}

/** Gives a command a key in place of another ('': one more), of another kind perhaps. Says what came of it. */
function give({ id, old }: Asking, key: string): string {
  const kind = kindOf(key), was = kindOf(old);
  if (!kind) return '';
  const lost = [...new Set(losers(key, id))];
  if (was && was !== kind) setKeys(id, was, C().keysOf(id, was).filter((k) => k !== old));
  setKeys(id, kind, replaced(id, kind, old, key));
  const now = lost.map((o) => { const left = keysOf(o); return left.length ? `${nameOf(o)} keeps ${left.join(', ')}.` : `${nameOf(o)} has no shortcut now.`; });
  return [`${key} runs ${nameOf(id)}.`, ...now].join(' ');
}

/** The field a new key is pressed in, with its buttons. */
function recorder(ask: Asking, done: (said: string) => void): HTMLElement {
  const letters = letterKind(), note = h('div', { class: 'sc-note', id: 'sc-note', role: 'status' });
  const field = h('input', {
    type: 'text', class: 'sc-field', 'aria-label': `New shortcut for ${nameOf(ask.id)}`, 'aria-describedby': 'sc-note', placeholder: 'Press the keys',
    autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', maxlength: '20',
  });
  const set = h('button', { class: 'btn sm primary', type: 'button', onclick: () => { if (!set.disabled) done(give(ask, field.value)); } }, 'Set');
  /** The letters with one more, or it alone where one is all there is. (F and 8 typed are not the key F8.) */
  const letter = (now: string, k: string) => {
    if (letters !== 'pairs' || !/^[A-Z0-9]{1,2}$/.test(now) || kindOf(now) === 'chords') return k;
    return kindOf(now + k) === 'chords' ? now : now + k;
  };
  const say = () => {
    const key = field.value, no = key && refusal(key), wrong = no || (key && kindOf(key) !== letters && kindOf(key) !== 'chords' ? expected() : '');
    const lost = wrong || !key ? [] : [...new Set(losers(key, ask.id))];
    set.disabled = !key || !!wrong;
    set.textContent = lost.length ? 'Use it here' : 'Set';
    note.classList.toggle('bad', !!wrong && key.length > 1);
    note.textContent = wrong || (lost.length ? `${takes(key, lost)} ${caution(key)}` : caution(key)) || (key ? '' : expected());
  };
  field.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') return; // (on to the buttons)
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); done(''); return; }
    if (e.key === 'Enter') { e.preventDefault(); set.click(); return; }
    const chord = chordOf(e), now = field.value;
    if (chord) field.value = chord;
    else if (e.key === 'Backspace' || e.key === 'Delete') field.value = kindOf(now) === 'chords' ? '' : now.slice(0, -1);
    else if (/^[a-z0-9]$/i.test(e.key)) field.value = letter(now, e.key.toUpperCase());
    else if (e.key === 'Unidentified' || e.key === 'Process') return; // (a screen's keyboard: `input` has it)
    e.preventDefault();
    say();
  });
  field.addEventListener('input', () => { field.value = field.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(letters === 'pairs' ? -3 : -1); say(); });
  const buttons = [set];
  if (ask.old) buttons.push(h('button', { class: 'btn sm', type: 'button', onclick: () => done(remove(ask)) }, 'Remove'));
  buttons.push(h('button', { class: 'btn sm', type: 'button', onclick: () => done('') }, 'Cancel'));
  say();
  const leave = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); done(''); } };
  return h('div', { class: 'sc-ask', onkeydown: leave }, h('div', { class: 'sc-row' }, field, ...buttons), note);
}
const expected = () => `${letterKind() === 'single' ? 'One letter' : 'Two or three letters'}, a function key, or a key with Ctrl or Alt.`;
/** Whose the key is, and what becomes of it. */
function takes(key: string, lost: string[]): string {
  const names = lost.slice(0, 3).map(nameOf).join(', ') + (lost.length > 3 ? ` and ${lost.length - 3} more` : '');
  const same = lost.length === 1 && kinds().some((k) => C().keysOf(lost[0], k).includes(key));
  return same ? `${key} runs ${names}, which would lose it.` : `${names} would lose a shortcut that ${key} gets in the way of.`;
}
function remove({ id, old }: Asking): string {
  const kind = kindOf(old);
  if (!kind) return '';
  setKeys(id, kind, C().keysOf(id, kind).filter((k) => k !== old));
  return `${old} no longer runs ${nameOf(id)}.`;
}

/** The shortcuts chosen, as a file: to keep, or to use in another browser. */
function save(): void {
  void download('keyboard-shortcuts.json', `${JSON.stringify({ format: FORMAT, version: 1, ...chosenKeys() }, null, 2)}\n`, 'application/json');
}
/** Takes the shortcuts of a file in place of the ones chosen here. Says what came of it, or '' when nothing did. */
export async function takeFile(file: File): Promise<string> {
  let raw: unknown = null;
  if (file.size <= LARGEST) { try { raw = JSON.parse(await file.text()); } catch { /* (not JSON: said below) */ } }
  if ((raw as { format?: unknown } | null)?.format !== FORMAT) { shell().toast(`"${file.name}" is not a file of keyboard shortcuts.`, 'warn'); return ''; }
  const { shortcuts, left } = readShortcuts(raw);
  if (anyChosen() && !(await confirm('The shortcuts you chose here will be replaced by those of the file.', 'Import Shortcuts'))) return '';
  setShortcuts(shortcuts);
  const n = new Set(KEY_KINDS.flatMap((k) => Object.keys(shortcuts[k] ?? {}))).size;
  return `Imported shortcuts for ${n} command${n === 1 ? '' : 's'}.${left ? ` ${left} could not be used and ${left === 1 ? 'was' : 'were'} left out.` : ''}`;
}

/** How shortcuts are typed, under the list. */
function howTyped(): string {
  const style = keyStyle();
  const how = style === 'single' ? 'Type the letter anywhere in a view.'
    : `Type the two letters anywhere in a view${style === 'typed' ? ', then Enter' : ' (no Enter needed)'}.`;
  return `${how} Ctrl+K finds any command. Esc cancels; Enter repeats the last command; Tab cycles the selection; Space flips while placing.`
    + ' Ctrl is also Command on a Mac. File > Set Up the Interface changes how shortcuts are typed.';
}

/** The commands the list shows: those with a shortcut or that had one, or all that match what is typed. */
function listed(q: string, mine: boolean): Command[] {
  const has = (c: Command) => keysOf(c.id).length > 0;
  const text = (c: Command) => `${c.label} ${(c.also ?? []).join(' ')} ${keysOf(c.id).join(' ')} ${app.ribbon?.where?.(c.id) || c.path || ''}`.toLowerCase();
  // (a command that needs something picked first has nothing to run on from a key)
  return C().all().filter((c) => !C().stateOf(c.id).hidden && (has(c) || c.typed !== false)
    && (!mine || changed(c.id)) && (q ? text(c).includes(q) : has(c) || changed(c.id)))
    .sort((a, b) => Number(has(b) || changed(b.id)) - Number(has(a) || changed(a.id)) || a.label.localeCompare(b.label));
}

/** Views > Workspace > Keyboard Shortcuts (KS). */
export function shortcutsDialog(): void {
  let ask: Asking | null = null;
  const find = h('input', { type: 'text', class: 'sc-find', placeholder: 'Find a command or a shortcut', 'aria-label': 'Find a command or a shortcut' });
  const mine = h('input', { type: 'checkbox' }), rows = h('tbody'), said = h('div', { class: 'sc-said', role: 'status' });
  const focusOn = (id: string, key = '') => {
    const row = [...rows.querySelectorAll<HTMLElement>('tr')].find((r) => r.dataset.cmd === id);
    const to = row?.querySelector<HTMLElement>(ask ? '.sc-field' : `[data-key="${key}"]`) ?? row?.querySelector<HTMLElement>('button') ?? find;
    to.focus();
  };
  const start = (id: string, old: string) => { ask = { id, old }; said.textContent = ''; draw(); focusOn(id); };
  const finish = (id: string, text: string, key = '') => { ask = null; draw(); said.textContent = text; focusOn(id, key); };
  const keysCell = (c: Command) => {
    if (ask?.id === c.id) { const at = ask; return recorder(at, (text) => finish(c.id, text, at.old)); }
    const button = (cls: string, text: string, title: string, name: string, onclick: () => void, key?: string) =>
      h('button', { class: cls, type: 'button', 'data-key': key, title, 'aria-label': name, onclick }, text);
    const reset = () => {
      for (const k of kinds()) setKeys(c.id, k, null);
      finish(c.id, `${c.label} is as it came.`);
    };
    const came = kinds().flatMap((k) => C().defaultKeysOf(c.id, k)).join(', ') || 'no shortcut';
    return h('div', { class: 'sc-row' },
      ...keysOf(c.id).map((k) => button('sc-key', k, 'Change or remove', `${k}, change the shortcut for ${c.label}`, () => start(c.id, k), k)),
      button('sc-key sc-add', '+', 'Add a shortcut', `Add a shortcut for ${c.label}`, () => start(c.id, ''), ''),
      changed(c.id) ? button('sc-reset', 'Reset', `As it came: ${came}`, `Reset the shortcut for ${c.label}`, reset) : null);
  };
  const draw = () => {
    const list = listed(find.value.trim().toLowerCase(), mine.checked);
    rows.replaceChildren(...list.map((c) => h('tr', { 'data-cmd': c.id, class: changed(c.id) ? 'sc-own' : null },
      h('td', {}, c.label), h('td', {}, keysCell(c)), h('td', {}, app.ribbon?.where?.(c.id) || c.path || ''))));
    if (!list.length) rows.append(h('tr', {}, h('td', { colspan: '3' }, mine.checked ? 'Every shortcut here is as it came.' : 'No matching command.')));
  };
  find.oninput = mine.onchange = () => { ask = null; draw(); };
  find.onkeydown = (e) => { if (e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation(); };
  const over = (text: string) => { if (text) { ask = null; draw(); said.textContent = text; } };
  modal({
    title: 'Keyboard Shortcuts', width: 'min(760px, 94vw)',
    build: (b) => {
      b.append(h('div', { class: 'sc-top' }, find, h('label', {}, mine, 'Only my changes')),
        h('div', { class: 'sc-list', tabindex: '0', role: 'region', 'aria-label': 'Shortcuts' },
          h('table', { class: 'grid' }, h('thead', {}, h('tr', {}, h('th', {}, 'Command'), h('th', {}, 'Shortcut'), h('th', {}, 'Ribbon'))), rows)),
        said, h('div', { class: 'note' }, `Press a shortcut to change it, or + to add one. Find lists the commands that have none too. ${howTyped()}`));
      draw();
    },
    buttons: [
      { label: 'Reset All', left: true, run: () => { void resetAll().then(over); return false; } },
      { label: 'Import...', left: true, run: () => { void pickFile('.json').then((f) => (f ? takeFile(f) : '')).then(over); return false; } },
      { label: 'Export...', left: true, run: () => { save(); return false; } },
      { label: 'Close', primary: true },
    ],
  });
}

async function resetAll(): Promise<string> {
  if (!anyChosen()) return 'Every shortcut is as it came.';
  if (!(await confirm('Every shortcut you chose will go back to the one it came with, however shortcuts are typed.', 'Reset All Shortcuts'))) return '';
  setShortcuts({});
  return 'Every shortcut is as it came.';
}
