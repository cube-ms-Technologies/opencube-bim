// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Starter templates for new library objects. Where formulas are not written, a new object starts
// without them (formulas.js, asCreated).
import { asCreated } from './formulas.js';
import type { BoxForm, FamilyDraft, FamilyParam } from './build.js';

/** A starter template: what the Object Editor lists it as, and the new object it makes. */
export interface FamilyTemplate { label: string; make(): FamilyDraft }

const P = (name: string, kind: string, group: string, extra: Partial<FamilyParam> = {}): FamilyParam => ({ name, kind, group, instance: false, formula: '', ...extra });

export const TEMPLATES: Record<string, FamilyTemplate> = {
  furniture: {
    label: 'Furniture (Table)',
    make: () => ({
      name: 'Table - Rectangular',
      cat: 'furniture',
      category: 'Furniture',
      showOutlineInPlan: true,
      params: [
        P('Width', 'len', 'Dimensions'),
        P('Depth', 'len', 'Dimensions'),
        P('Height', 'len', 'Dimensions'),
        P('Top Thickness', 'len', 'Dimensions'),
        P('Leg Size', 'len', 'Dimensions', { formula: 'max(40, Width / 20)' }),
        P('Material', 'material', 'Materials'),
      ],
      types: [
        { name: '1200 x 700mm', values: { Width: 1200, Depth: 700, Height: 750, 'Top Thickness': 30, Material: 'm-wood' } },
        { name: '1800 x 900mm', values: { Width: 1800, Depth: 900, Height: 750, 'Top Thickness': 35, Material: 'm-wood' } },
      ],
      solids: [
        { kind: 'box', name: 'Top', x: '0', y: '0', z: 'Height - [Top Thickness]', w: 'Width', d: 'Depth', h: '[Top Thickness]', mat: 'param:Material', visible: '' },
        ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy], i): BoxForm => ({
          kind: 'box', name: `Leg ${i + 1}`,
          x: `${sx < 0 ? '-' : ''}(Width / 2 - [Leg Size] / 2)`, y: `${sy < 0 ? '-' : ''}(Depth / 2 - [Leg Size] / 2)`, z: '0',
          w: '[Leg Size]', d: '[Leg Size]', h: 'Height - [Top Thickness]', mat: 'param:Material', visible: '', showInPlan: false,
        })),
      ],
      symbolic: [],
    }),
  },
  door: {
    label: 'Door (Single Swing)',
    make: () => ({
      name: 'Single Swing - Custom',
      cat: 'door',
      category: 'Doors',
      kind: 'single',
      showOutlineInPlan: true,
      params: [
        P('Width', 'len', 'Dimensions'),
        P('Height', 'len', 'Dimensions'),
        P('Frame Width', 'len', 'Construction'),
        P('Frame Depth', 'len', 'Construction'),
        P('Leaf Thickness', 'len', 'Construction'),
        P('Leaf Width', 'len', 'Construction', { formula: 'Width - 2 * [Frame Width]' }),
        P('Frame Material', 'material', 'Materials'),
        P('Leaf Material', 'material', 'Materials'),
        P('Operation', 'text', 'Construction'),
      ],
      types: [
        { name: '900 x 2100mm', values: { Width: 900, Height: 2100, 'Frame Width': 50, 'Frame Depth': 100, 'Leaf Thickness': 40, 'Frame Material': 'm-wood', 'Leaf Material': 'm-wood', Operation: 'single' } },
        { name: '1000 x 2100mm', values: { Width: 1000, Height: 2100, 'Frame Width': 60, 'Frame Depth': 120, 'Leaf Thickness': 45, 'Frame Material': 'm-wood', 'Leaf Material': 'm-wood', Operation: 'single' } },
      ],
      solids: [
        { kind: 'box', name: 'Jamb Left', x: '-(Width / 2 - [Frame Width] / 2)', y: '0', z: '0', w: '[Frame Width]', d: '[Frame Depth]', h: 'Height', mat: 'param:Frame Material', visible: '' },
        { kind: 'box', name: 'Jamb Right', x: 'Width / 2 - [Frame Width] / 2', y: '0', z: '0', w: '[Frame Width]', d: '[Frame Depth]', h: 'Height', mat: 'param:Frame Material', visible: '' },
        { kind: 'box', name: 'Head', x: '0', y: '0', z: 'Height - [Frame Width]', w: '[Leaf Width]', d: '[Frame Depth]', h: '[Frame Width]', mat: 'param:Frame Material', visible: '' },
        { kind: 'box', name: 'Leaf', x: '0', y: '0', z: '0', w: '[Leaf Width] - 4', d: '[Leaf Thickness]', h: 'Height - [Frame Width] - 2', mat: 'param:Leaf Material', visible: '', showInPlan: false },
      ],
      // Plan: leaf drawn open toward the interior (-Y) with a 90° swing arc.
      symbolic: [
        { t: 'pl', closed: true, pts: [['-[Leaf Width] / 2', '-[Frame Depth] / 2'], ['-[Leaf Width] / 2 + [Leaf Thickness]', '-[Frame Depth] / 2'], ['-[Leaf Width] / 2 + [Leaf Thickness]', '-[Frame Depth] / 2 - [Leaf Width]'], ['-[Leaf Width] / 2', '-[Frame Depth] / 2 - [Leaf Width]']], w: 'proj' },
        { t: 'arc', c: ['-[Leaf Width] / 2', '-[Frame Depth] / 2'], r: '[Leaf Width]', a0: '-90', a1: '0', w: 'fine' },
      ],
    }),
  },
  window: {
    label: 'Window (Fixed / Casement)',
    make: () => ({
      name: 'Window - Custom',
      cat: 'window',
      category: 'Windows',
      kind: 'casement',
      showOutlineInPlan: true,
      params: [
        P('Width', 'len', 'Dimensions'),
        P('Height', 'len', 'Dimensions'),
        P('Default Sill Height', 'len', 'Construction'),
        P('Frame Width', 'len', 'Construction'),
        P('Frame Depth', 'len', 'Construction'),
        P('Mullion', 'bool', 'Construction'),
        P('Frame Material', 'material', 'Materials'),
        P('Glass Material', 'material', 'Materials'),
        P('Operation', 'text', 'Construction', { formula: 'if(Mullion, "casement", "fixed")' }),
      ],
      types: [
        { name: '1200 x 1200mm', values: { Width: 1200, Height: 1200, 'Default Sill Height': 900, 'Frame Width': 50, 'Frame Depth': 70, Mullion: true, 'Frame Material': 'm-alum', 'Glass Material': 'm-glass' } },
        { name: '900 x 1500mm', values: { Width: 900, Height: 1500, 'Default Sill Height': 750, 'Frame Width': 50, 'Frame Depth': 70, Mullion: false, 'Frame Material': 'm-alum', 'Glass Material': 'm-glass' } },
      ],
      solids: [
        { kind: 'box', name: 'Jamb Left', x: '-(Width / 2 - [Frame Width] / 2)', y: '0', z: '0', w: '[Frame Width]', d: '[Frame Depth]', h: 'Height', mat: 'param:Frame Material', visible: '' },
        { kind: 'box', name: 'Jamb Right', x: 'Width / 2 - [Frame Width] / 2', y: '0', z: '0', w: '[Frame Width]', d: '[Frame Depth]', h: 'Height', mat: 'param:Frame Material', visible: '' },
        { kind: 'box', name: 'Sill', x: '0', y: '0', z: '0', w: 'Width - 2 * [Frame Width]', d: '[Frame Depth]', h: '[Frame Width]', mat: 'param:Frame Material', visible: '' },
        { kind: 'box', name: 'Head', x: '0', y: '0', z: 'Height - [Frame Width]', w: 'Width - 2 * [Frame Width]', d: '[Frame Depth]', h: '[Frame Width]', mat: 'param:Frame Material', visible: '' },
        { kind: 'box', name: 'Mullion', x: '0', y: '0', z: '[Frame Width]', w: '[Frame Width]', d: '[Frame Depth]', h: 'Height - 2 * [Frame Width]', mat: 'param:Frame Material', visible: 'Mullion' },
        { kind: 'box', name: 'Glass', x: '0', y: '0', z: '[Frame Width]', w: 'Width - 2 * [Frame Width]', d: '8', h: 'Height - 2 * [Frame Width]', mat: 'param:Glass Material', visible: '' },
      ],
      symbolic: [],
    }),
  },
};

// A Generic Object / Built-in Furniture starts from the furniture template with another class label.
export const CATEGORY_LABELS: Record<string, string[]> = {
  furniture: ['Furniture', 'Built-in Furniture', 'Generic Objects', 'Sanitary Fixtures', 'Equipment', 'Light Fixtures'],
  door: ['Doors'],
  window: ['Windows'],
};

export function makeTemplate(cat: string) {
  const t = TEMPLATES[cat] || TEMPLATES.furniture;
  return asCreated(structuredClone(t.make()));
}
