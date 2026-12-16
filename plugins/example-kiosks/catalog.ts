// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What a project needs before it can have kiosks: their material and their type. A new project
// gets them from catalog.register (index.ts); a project made before this plugin was loaded has
// neither, and gets them from ensureKiosks the first time a kiosk is added to it.
import type { declared } from '../../src/plugin-api/index.js';

export const KIOSK_MATERIALS = [{ id: 'm-kiosk', name: 'Kiosk Panel', cls: 'Metal', color: '#3366aa' }];
export const KIOSK_TYPES = [{ id: 'kt-std', cat: 'kiosk', family: 'Kiosk', name: 'Standard', h: 2600, roofed: true, mat: 'm-kiosk' }];
export const KIOSK_DEFAULTS = { kiosk: 'kt-std' };

/**
 * Adds the kiosks' material, type and default type where the project lacks them, inside the
 * caller's transaction (so they are part of the same undo step). Returns whether it added anything.
 */
export function ensureKiosks(doc: declared.Doc) {
  let added = false;
  for (const m of KIOSK_MATERIALS) if (!doc.c.materials.has(m.id)) { doc.add('materials', { ...m }); added = true; }
  for (const t of KIOSK_TYPES) if (!doc.c.types.has(t.id)) { doc.add('types', { ...t }); added = true; }
  if (!doc.settings.defaults?.kiosk) { doc.patch('meta', 'settings', { defaults: { ...KIOSK_DEFAULTS, ...(doc.settings.defaults || {}) } }); added = true; }
  return added;
}
