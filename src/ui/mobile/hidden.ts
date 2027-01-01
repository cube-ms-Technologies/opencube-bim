// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What is hidden in the viewer for now: the layers switched off (src/ui/mobile/layers.js), and the elements hidden or
// isolated from their details (src/ui/mobile/details.js). It is the view's temporary hiding (Shell.setTemp), so no record
// changes. It goes on to the next view that is shown, and ends with the project, or with the viewer.
import { app, shell } from '../../ctx.js';
import { viewing } from '../device.js';
import { h } from '../widgets.js';
import { showIcon } from './icons.js';

const layers = new Set<string>(), elements = new Map<string, string[]>(); // (an element hidden, and what goes with it)
// the classes a heavy model starts without, and the 3D views that do (lighten), until someone switches any of them
const heavy = new Set<string>(), light = new Set<string>();
let asked = false; // (someone did)
let without: readonly string[] = []; // (all of those, whatever was switched since)
let only: Set<string> | null = null;

/** An element and what is in it: a wall and its windows. */
const withParts = (id: string): string[] => [id, ...(app.regen?.hostedOf(id) || []).map((e: { id: string }) => e.id)];
const lighter = () => heavy.size > 0 && light.has(app.ui?.activeView?.id ?? '');
const any = () => layers.size > 0 || lighter() || elements.size > 0 || !!only;

/** The classes switched off in the view on screen. */
export const hiddenLayers = (): ReadonlySet<string> => (lighter() ? new Set([...layers, ...heavy]) : layers);
/** Whether these elements are the only ones shown. */
export const isolated = (id: string): boolean => !!only?.has(id);

function apply() {
  if (!viewing() || !app.ui?.activeView) return;
  shell().setTemp(any() ? { hideCats: new Set(hiddenLayers()), hideIds: new Set([...elements.values()].flat()), ...(only ? { isoIds: new Set(only) } : {}) } : null);
  drawHidden();
  app.bus.emit('mobile-hidden');
}

/** Switch classes off, or on again. */
export function setLayers(cats: readonly string[], on: boolean): void {
  if (lighter() && cats.some((c) => heavy.has(c))) { for (const c of heavy) layers.add(c); heavy.clear(); asked = true; }
  for (const c of cats) if (on) layers.delete(c); else layers.add(c);
  apply();
}
/** Leave these classes, the services of a very heavy model, out of the 3D view on screen to begin with. Whether it is the first that starts so. */
export function lighten(cats: readonly string[]): boolean {
  const id = app.ui?.activeView?.id;
  if (asked || !id) return false;
  const first = !light.size;
  light.add(id);
  for (const c of cats) heavy.add(c);
  without = [...heavy];
  apply();
  return first;
}
/** What a heavy model started without, for what is drawn of it beside its views: it is not to be made for that alone. */
export const startedWithout = (): { hideCats: Set<string> } | null => (without.length ? { hideCats: new Set(without) } : null);
/** Hide an element, with what is in it. (The only one shown: the rest is shown again then.) */
export function hideElement(id: string): void {
  elements.set(id, withParts(id));
  for (const x of withParts(id)) only?.delete(x);
  if (!only?.size) only = null;
  apply();
}
/** Show an element, with what is in it, without the rest. */
export function isolateElement(id: string): void {
  only = new Set(withParts(id));
  apply();
}
export function showEverything(): void {
  if (heavy.size) asked = true;
  layers.clear(); heavy.clear(); elements.clear(); only = null;
  apply();
}

/** What is hidden, in a few words ('' for nothing). */
export function hiddenText(): string {
  const n = layers.size, m = elements.size;
  const parts = [only ? 'Isolated' : '', lighter() ? 'Services hidden' : '', n ? `${n} ${n === 1 ? 'layer' : 'layers'} hidden` : '', m ? `${m} ${m === 1 ? 'element' : 'elements'} hidden` : ''];
  return parts.filter(Boolean).join(', ');
}

/** While something is hidden, a button over the view says so and shows it again (what is missing is not to be mistaken for the model). */
export function drawHidden(): void {
  const stage = document.querySelector('.mv-stage');
  stage?.querySelector('.mv-hid')?.remove();
  if (!stage || !any()) return;
  stage.append(h('button', { type: 'button', class: 'mv-hid', onclick: showEverything, 'aria-label': `${hiddenText()}. Show all` },
    h('span', { html: showIcon(20) }), h('span', {}, hiddenText()), h('b', {}, 'Show all')));
}

// (another project starts with nothing hidden; another view of this one hides the same)
app.bus.on('docattach', () => { layers.clear(); heavy.clear(); light.clear(); asked = false; without = []; elements.clear(); only = null; });
app.bus.on('viewactivate', () => { if (any()) apply(); else drawHidden(); });
