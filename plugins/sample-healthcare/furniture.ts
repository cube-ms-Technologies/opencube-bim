// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The furniture a new project does not start with, as object definitions: seats for the waiting areas, a hospital bed, an
// operating table and a sofa. Each stands on the floor with its middle at 0, 0 and its back (a bed's head) toward +y.
import type { FamilyDraft } from '../families-runtime/public.js';
import type { Doc, MaterialRec, TypeRec } from '../../src/plugin/model.js';

type Form = FamilyDraft['solids'][number];
const material = (id: string, name: string, color: string, cls: string): MaterialRec => ({ id, name, color, cut: 'solid', cls });
export const FABRICS: MaterialRec[] = [
  material('m-seat', 'Upholstery, Blue', '#3f7f9c', 'Textile'), material('m-sofa', 'Upholstery, Grey', '#8d979c', 'Textile'),
  material('m-linen', 'Linen, White', '#f4f5f3', 'Textile'), material('m-blanket', 'Blanket, Light Blue', '#a9c8d6', 'Textile'),
  material('m-shell', 'Plastic, Light Grey', '#d9dddd', 'Plastic'), material('m-frame', 'Metal Frame, Grey', '#7f888d', 'Metal'),
];

const box = (name: string, mat: string, [x, y, z]: number[], [w, d, h]: number[], showInPlan = false): Form => (
  { kind: 'box', name, mat, x, y, z, w, d, h, showInPlan });
/** An outline of its side (y, z), drawn out from x0 to x1. */
const side = (name: string, mat: string, profile: number[][], x0: number, x1: number): Form => (
  { kind: 'extrusion', name, mat, plane: 'side', profile, from: x0, to: x1, showInPlan: false });
const each = <T>(at: T[], form: (p: T) => Form | Form[]) => at.flatMap(form);

/** Four seats on a beam, their backs leaning a little. */
const SEATS: Form[] = [
  box('Beam', 'm-frame', [0, 0, 330], [2000, 70, 50]),
  ...each([-700, 700], (x) => [box('Leg', 'm-frame', [x, 0, 40], [60, 60, 290]), box('Foot', 'm-frame', [x, 0, 0], [60, 520, 40])]),
  ...each([-787, -262, 262, 787], (x) => [
    side('Seat', 'm-seat', [[-250, 425], [-240, 390], [180, 380], [205, 400], [285, 860], [250, 870], [165, 440], [-235, 450]], x - 235, x + 235)]),
  ...each([-1050, -525, 0, 525, 1050], (x) => [box('Arm', 'm-frame', [x, -20, 600], [40, 380, 30]), box('Arm Post', 'm-frame', [x, 40, 380], [30, 40, 220])]),
];

/** A bed on castors with its sides up, made: a mattress, a pillow and a blanket. */
const BED: Form[] = [
  box('Base', 'm-frame', [0, 0, 150], [700, 1500, 120]),
  ...each([[-380, -800], [380, -800], [-380, 800], [380, 800]], ([x, y]): Form => (
    { kind: 'cylinder', name: 'Castor', mat: 'm-frame', axis: 'x', cx: x - 25, cy: y, cz: 75, r: 75, h: 50, segments: 12, showInPlan: false })),
  ...each([-800, 800], (y) => box('Axle', 'm-frame', [0, y, 90], [760, 80, 70])),
  ...each([-450, 450], (y) => box('Lift', 'm-frame', [0, y, 270], [300, 160, 180])),
  box('Deck', 'm-shell', [0, 0, 450], [940, 2020, 60]),
  box('Mattress', 'm-linen', [0, 0, 510], [900, 1980, 140]),
  box('Pillow', 'm-linen', [0, 780, 650], [620, 360, 90], true),
  box('Blanket', 'm-blanket', [0, -290, 505], [930, 1420, 160]),
  box('Head', 'm-shell', [0, 1040, 400], [960, 40, 560], true), box('Foot', 'm-shell', [0, -1040, 400], [960, 40, 440], true),
  ...each([-485, 485], (x) => each([[430, 780], [-450, 640]], ([y, d]) => box('Side Rail', 'm-shell', [x, y, 560], [30, d, 260]))),
];

const TABLE: Form[] = [
  box('Foot', 'm-frame', [0, 0, 0], [560, 1100, 110]), box('Column', 'm-frame', [0, 60, 110], [300, 380, 640]),
  box('Top', 'm-frame', [0, 0, 750], [540, 2000, 50], true),
  ...each([[-620, 640], [130, 820], [810, 460]], ([y, d]) => box('Pad', 'm-seat', [0, y, 800], [520, d, 70])),
];

const SOFA: Form[] = [
  ...each([[-800, -330], [800, -330], [-800, 330], [800, 330]], ([x, y]) => box('Leg', 'm-frame', [x, y, 0], [50, 50, 120])),
  box('Frame', 'm-sofa', [0, 0, 120], [1700, 780, 160]), ...each([-890, 890], (x) => box('Arm', 'm-sofa', [x, 0, 120], [120, 820, 480], true)),
  ...each([-412, 412], (x) => [box('Cushion', 'm-sofa', [x, -60, 285], [810, 660, 150]),
    side('Back', 'm-sofa', [[170, 435], [395, 300], [410, 800], [290, 815]], x - 405, x + 405)]),
];

const OBJECTS: [typeId: string, name: string, type: string, w: number, d: number, solids: Form[]][] = [
  ['fu-seats', 'Waiting Seats', 'Row of 4', 2090, 535, SEATS], ['fu-hospital-bed', 'Hospital Bed', '1000 x 2120mm', 1000, 2120, BED],
  ['fu-operating-table', 'Operating Table', '540 x 2000mm', 540, 2000, TABLE], ['fu-lounge', 'Sofa', '2 Seater 1900mm', 1900, 820, SOFA],
];

/** Adds the furniture to a project: each an object with one type. */
export function addFurniture(doc: Doc) {
  for (const m of FABRICS) doc.add('materials', { ...m });
  for (const [id, name, type, w, d, solids] of OBJECTS) {
    const outline = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
    const object: FamilyDraft = { id: `${id}-object`, name, cat: 'furniture', category: 'Furniture', params: [], types: [{ name: type, values: {} }], solids,
      symbolic: [{ t: 'pl', pts: outline, closed: true, w: 'proj' }], showOutlineInPlan: true, rev: 1 };
    doc.add('families', object as Parameters<typeof doc.add<'families'>>[1]);
    doc.add('types', { id, cat: 'furniture', family: name, name: type, familyId: `${id}-object`, values: {} } as TypeRec);
  }
}
