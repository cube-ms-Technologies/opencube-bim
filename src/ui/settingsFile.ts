// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// How the interface is set up, as a JSON file: to keep, or to use in another browser. It holds the preferences listed
// here and the shortcuts chosen (src/kernel/keymap.js); File > Set Up the Interface writes and reads both, Keyboard
// Shortcuts the shortcuts alone. Who the user is and where the panels are stay out of it. A file may come from anyone:
// only what is listed is read, and only a value that it can have.
import { app, shell } from '../ctx.js';
import { chosenKeys, KEY_KINDS, readShortcuts, type Shortcuts } from '../kernel/keymap.js';
import { setCommandLine, setShortcuts } from './controls.js';
import { confirm } from './dialogs.js';
import { applyTheme } from './theme.js';
import { download, pickFile } from './widgets.js';
import type { Prefs, SnapSettings } from '../ctx.js';

const FORMAT = 'interface-settings', VERSION = 1, LARGEST = 1 << 20;

const yes = (v: unknown) => typeof v === 'boolean';
const one = (...of: string[]) => (v: unknown) => of.includes(v as string);
const set = (...of: string[]) => (v: unknown) =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([k, x]) => of.includes(k) && yes(x));
const SNAPS: SnapSettings = { enabled: true, end: true, mid: true, int: true, center: true, perp: true, near: true, angle: true, length: true };
/** The preferences a file holds, and what each may be. */
const HELD: { readonly [key in keyof Prefs]?: (v: unknown) => boolean } = {
  theme: one('system', 'light', 'dark'),
  uiMode: one('minimal', 'full', 'palette'), toolNames: set('full', 'palette', 'minimal'), startScreen: yes,
  cmdline: yes, cmdlineInstant: yes, oneLetter: yes, mouse: one('pan', 'orbit', 'trackpad'),
  hoverCard: yes, hoverHighlight: yes, snaps: set(...Object.keys(SNAPS)),
  selPinned: yes, selLinks: yes, selBackground: yes, selPdfs: yes, walkMinimap: yes, walkTwoPoint: yes,
  walkPerson: (v) => typeof v === 'string' && /^[\w-]{1,40}$/.test(v),
};
const KEYS = Object.keys(HELD) as (keyof Prefs)[];

export const anyShortcuts = (s: Shortcuts = chosenKeys()): boolean => KEY_KINDS.some((k) => Object.keys(s[k] ?? {}).length);

/** What a file holds: the preferences, where it has any, and the shortcuts, where it has them; how many of its values could not be used. */
export interface SettingsFile { preferences?: Partial<Prefs>; shortcuts?: Shortcuts; left: number }

/** Reads a file's text. Throws, with why, when it is not one of these files. */
export function readSettings(text: string): SettingsFile {
  let raw: { [k: string]: unknown } | null = null;
  try { raw = JSON.parse(text); } catch { /* (not JSON: said below) */ }
  if (raw?.format !== FORMAT) throw new Error('is not a file of interface settings');
  if (typeof raw.version !== 'number' || raw.version > VERSION) throw new Error('was made by a newer version of the app');
  const out: SettingsFile = { left: 0 };
  const given = raw.preferences;
  if (given && typeof given === 'object' && !Array.isArray(given)) {
    const good = Object.entries(given).filter(([k, v]) => Object.hasOwn(HELD, k) && HELD[k as keyof Prefs]?.(v));
    out.preferences = Object.fromEntries(good);
    out.left = Object.keys(given).length - good.length;
  }
  if (raw.shortcuts) { const s = readShortcuts(raw.shortcuts); out.shortcuts = s.shortcuts; out.left += s.left; }
  return out;
}

/** Writes the file: the shortcuts, and unless `only` they are asked for, the preferences. */
export function exportSettings(only = false): void {
  const preferences = Object.fromEntries(KEYS.filter((k) => app.prefs[k] !== undefined).map((k) => [k, app.prefs[k]]));
  const data = { format: FORMAT, version: VERSION, ...(only ? {} : { preferences }), shortcuts: chosenKeys() };
  void download(only ? 'keyboard-shortcuts.json' : 'interface-settings.json', `${JSON.stringify(data, null, 2)}\n`, 'application/json');
}

/** Takes the preferences of a file in place of the ones here, each at once; one it does not name goes back to how the app comes. */
function takePreferences(p: Partial<Prefs>): void {
  for (const k of KEYS) if (k !== 'uiMode') delete app.prefs[k]; // (the layout there was says what moves for the new one)
  const { uiMode, cmdline, ...rest } = p;
  Object.assign(app.prefs, rest);
  Object.assign(app.snaps, SNAPS, p.snaps);
  applyTheme(p.theme ?? 'system');
  app.ribbon?.setLayout(uiMode ?? 'full');
  app.ribbon?.markLayout();
  setCommandLine(cmdline !== false); // (it keeps them all, and draws the ribbon again)
  const ui = shell();
  if (p.hoverCard === false) ui.hoverCard?.hide();
  ui.renderSelToggles?.();
  app.bus?.emit?.('selectable');
  app.viewbar?.refresh?.();
  app.ribbon?.fitViews();
}

/** Asks for a file and takes what it holds (`only`: its shortcuts alone). Says what came of it, or '' when nothing did. */
export async function importSettings(only = false): Promise<string> {
  const file = await pickFile('.json');
  if (!file) return '';
  let f: SettingsFile;
  try { f = readSettings(file.size <= LARGEST ? await file.text() : ''); } catch (err) {
    shell().toast(`"${file.name}" ${(err as Error).message}.`, 'warn');
    return '';
  }
  const preferences = only ? undefined : f.preferences, { shortcuts } = f;
  if (!preferences && !shortcuts) { shell().toast(`"${file.name}" holds no ${only ? 'shortcuts' : 'settings'}.`, 'warn'); return ''; }
  const lost = 'The shortcuts you chose here will be replaced by those of the file.';
  if (shortcuts && anyShortcuts() && !(await confirm(lost, 'Import Settings'))) return '';
  if (preferences) takePreferences(preferences);
  if (shortcuts) setShortcuts(shortcuts);
  const n = new Set(KEY_KINDS.flatMap((k) => Object.keys(shortcuts?.[k] ?? {}))).size;
  const got = preferences ? ['the interface settings'] : [];
  if (shortcuts && (n || only)) got.push(`shortcuts for ${n} command${n === 1 ? '' : 's'}`);
  const left = f.left ? ` ${f.left} could not be used and ${f.left === 1 ? 'was' : 'were'} left out.` : '';
  return `Imported ${got.join(' and ') || 'nothing'}.${left}`;
}
