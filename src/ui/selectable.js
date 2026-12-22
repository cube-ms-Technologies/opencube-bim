// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What a click or a window can select: four switches, kept in this browser, at the right end of
// the status bar (and in Settings > Selection). Each only stops selecting: what is switched off
// still shows, snaps and can be picked by tools (a dimension can still measure to a pinned wall).
// The background storey's walls are off by default; on, a click selects them as on their own storey.
import { app } from '../ctx.js';
import { classTrait } from '../model/foreign.js';
import { isPinned } from '../model/groups.js';

/** The key in the preferences of one of the switches. */
                                                                            
/** One of the switches: its key in the preferences, what Settings calls it, its icon, whether it is on by default, and what is said when it is turned on or off. */
                                                                                                              
/** The plan item a candidate was found by (a background storey's wall is marked `under`). */
                                                                                             

export const SEL_TOGGLES              = [
  { key: 'selPinned', label: 'Pinned elements', icon: 'pin', def: true, on: 'Pinned elements can be selected.', off: 'Pinned elements cannot be selected now.' },
  { key: 'selLinks', label: 'Linked models', icon: 'linkmodel', def: true, on: 'Linked models and drawings can be selected.', off: 'Linked models and drawings cannot be selected now.' },
  { key: 'selBackground', label: 'Background storey', icon: 'bgstorey', def: false, on: 'The background storey\'s walls can be selected in plans.', off: 'The background storey\'s walls cannot be selected now.' },
  { key: 'selPdfs', label: 'Imported PDFs', icon: 'pdfImport', def: true, on: 'Imported PDFs can be selected.', off: 'Imported PDFs cannot be selected now.' },
];

/** Whether one switch is on (its default until changed). */
export function selOn(key        )          {
  const t = SEL_TOGGLES.find((x) => x.key === key);
  const v = app.prefs?.[key];
  return v == null ? !!t?.def : !!v;
}

/** Turns a switch on or off (or over), telling every view and the status bar. */
export function setSel(key        , on = !selOn(key))          {
  if (app.prefs) app.prefs[key] = !!on;
  const t = SEL_TOGGLES.find((x) => x.key === key);
  app.bus?.emit?.('selectable', key);
  app.bus?.emit?.('prefs'); // Settings > Selection follows
  app.ui?.renderSelToggles?.();
  if (t) app.ui?.toast?.(on ? t.on : t.off);
  return !!on;
}

/**
 * Whether a click or a window may select it: `id` an element id (or a linked element's ref),
 * `it` the plan item it was found by (a background storey's wall is marked `under`).
 */
export function selectable(id        , it                        = null)          {
  if (it?.under) return selOn('selBackground');
  const base = String(id).split(':')[0];
  const el = app.doc?.el(base);
  if (!el) return true;
  if (!selOn('selPinned') && isPinned(base)) return false; // (pinned itself, or a member of a pinned group)
  // the switch its class names (selectSwitch in categories.register; where its plugin is not loaded, what the
  // project saved of the class)
  const sw = classTrait(app.doc, el.cat, 'selectSwitch');
  if (sw && !selOn(sw)) return false;
  return true;
}

/** The candidates under the pointer that may be selected (each { id, it?, ... }). */
export const pickable =                                                       (cands     )      => cands.filter((c) => selectable(c.id, c.it));
