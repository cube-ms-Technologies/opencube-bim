// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Built-in doors, windows and furniture as editable objects. A built-in type has no object to open
// in the Object Editor (its shape is drawn by src/geometry/solids.js), so Edit Object makes an
// editable copy: an object whose forms rebuild the same shape from the type's sizes, with Width,
// Height (and Depth) driving them by formulas, and one type carrying the built-in type's values.
// Adding it to the project switches the elements that were selected to the copy. Where formulas are
// not written, the copy is made without them (formulas.js, asCreated).
import { asCreated } from './formulas.js';
                                                                        
                                                                                           

const P = (name        , kind        , group        , extra                       = {})              => ({ name, kind, group, instance: false, formula: '', ...extra });
const box = (name        , x         , y         , z         , w         , d         , h         , mat        , extra                   = {})          => ({ kind: 'box', name, x, y, z, w, d, h, mat, visible: '', ...extra });

/** Can this built-in type be opened as an editable copy? */
export const canCopyBuiltIn = (t                               )                  => !!t && !t.familyId && ['door', 'window', 'furniture'].includes(t.cat);

/** An object (family record) that rebuilds a built-in door, window or furniture type. */
export function builtInAsObject(t                               )                     {
  if (!canCopyBuiltIn(t)) return null;
  const name = `${t.family || 'Object'} - Custom`;
  if (t.cat === 'door') return asCreated(doorObject(t, name));
  if (t.cat === 'window') return asCreated(windowObject(t, name));
  return asCreated(furnitureObject(t, name));
}

function doorObject(t            , name        )              {
  const kind = t.kind || 'single';
  const solids            = [];
  const sym                 = [];
  const frame = 'param:Frame Material', leaf = 'param:Leaf Material';
  const hasFrame = '[Frame Depth] > 0';
  solids.push(
    box('Jamb Left', '-(Width / 2 - [Frame Width] / 2)', '0', '0', '[Frame Width]', '[Frame Depth]', 'Height', frame, { visible: hasFrame }),
    box('Jamb Right', 'Width / 2 - [Frame Width] / 2', '0', '0', '[Frame Width]', '[Frame Depth]', 'Height', frame, { visible: hasFrame }),
    box('Head', '0', '0', 'Height - [Frame Width]', '[Leaf Width]', '[Frame Depth]', '[Frame Width]', frame, { visible: hasFrame }),
  );
  const LW = '[Leaf Width]', LT = '[Leaf Thickness]', FD = '[Frame Depth]';
  const leafH = 'Height - [Frame Width] - 2';
  if (kind === 'double') {
    solids.push(
      box('Leaf Left', `-${LW} / 4`, '0', '0', `${LW} / 2 - 4`, LT, leafH, leaf, { showInPlan: false }),
      box('Leaf Right', `${LW} / 4`, '0', '0', `${LW} / 2 - 4`, LT, leafH, leaf, { showInPlan: false }),
    );
    // both leaves drawn open toward the interior (-Y), each with its swing
    sym.push(
      { t: 'pl', closed: true, pts: [[`-${LW} / 2`, `-${FD} / 2`], [`-${LW} / 2 + ${LT}`, `-${FD} / 2`], [`-${LW} / 2 + ${LT}`, `-${FD} / 2 - ${LW} / 2`], [`-${LW} / 2`, `-${FD} / 2 - ${LW} / 2`]], w: 'proj' },
      { t: 'arc', c: [`-${LW} / 2`, `-${FD} / 2`], r: `${LW} / 2`, a0: '-90', a1: '0', w: 'fine' },
      { t: 'pl', closed: true, pts: [[`${LW} / 2 - ${LT}`, `-${FD} / 2`], [`${LW} / 2`, `-${FD} / 2`], [`${LW} / 2`, `-${FD} / 2 - ${LW} / 2`], [`${LW} / 2 - ${LT}`, `-${FD} / 2 - ${LW} / 2`]], w: 'proj' },
      { t: 'arc', c: [`${LW} / 2`, `-${FD} / 2`], r: `${LW} / 2`, a0: '180', a1: '270', w: 'fine' },
    );
  } else if (kind === 'sliding') {
    solids.push(
      box('Panel 1', `-${LW} / 4`, `-(${LT} / 2 + 2)`, '0', `${LW} / 2 + 40`, LT, leafH, leaf, { showInPlan: false }),
      box('Panel 2', `${LW} / 4`, `${LT} / 2 + 2`, '0', `${LW} / 2 + 40`, LT, leafH, leaf, { showInPlan: false }),
    );
    sym.push(
      { t: 'pl', closed: true, pts: [[`-${LW} / 2`, `-${LT} - 2`], ['20', `-${LT} - 2`], ['20', '-2'], [`-${LW} / 2`, '-2']], w: 'proj' },
      { t: 'pl', closed: true, pts: [['-20', '2'], [`${LW} / 2`, '2'], [`${LW} / 2`, `${LT} + 2`], ['-20', `${LT} + 2`]], w: 'proj' },
    );
  } else if (kind !== 'opening') {
    solids.push(box('Leaf', '0', '0', '0', `${LW} - 4`, LT, leafH, leaf, { showInPlan: false }));
    sym.push(
      { t: 'pl', closed: true, pts: [[`-${LW} / 2`, `-${FD} / 2`], [`-${LW} / 2 + ${LT}`, `-${FD} / 2`], [`-${LW} / 2 + ${LT}`, `-${FD} / 2 - ${LW}`], [`-${LW} / 2`, `-${FD} / 2 - ${LW}`]], w: 'proj' },
      { t: 'arc', c: [`-${LW} / 2`, `-${FD} / 2`], r: LW, a0: '-90', a1: '0', w: 'fine' },
    );
  }
  return {
    name, cat: 'door', category: 'Doors', kind, showOutlineInPlan: true,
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
    types: [{
      name: t.name || 'Type 1',
      values: {
        // a frame depth of 0 draws an 80 mm frame on a built-in door (solids.js hostedParts)
        Width: t.w || 900, Height: t.h || 2100, 'Frame Width': t.frameW ?? 50, 'Frame Depth': t.frameD || 80, 'Leaf Thickness': t.leafThk || 40,
        'Frame Material': t.frameMat || 'm-wood', 'Leaf Material': t.leafMat || 'm-wood', Operation: kind,
      },
    }],
    solids, symbolic: sym,
  };
}

function windowObject(t            , name        )              {
  const kind = t.kind || 'fixed';
  const frame = 'param:Frame Material';
  return {
    name, cat: 'window', category: 'Windows', kind, showOutlineInPlan: true,
    params: [
      P('Width', 'len', 'Dimensions'),
      P('Height', 'len', 'Dimensions'),
      P('Default Sill Height', 'len', 'Construction'),
      P('Frame Width', 'len', 'Construction'),
      P('Frame Depth', 'len', 'Construction'),
      P('Mullion', 'bool', 'Construction'),
      P('Frame Material', 'material', 'Materials'),
      P('Glass Material', 'material', 'Materials'),
      P('Sill Material', 'material', 'Materials'),
      P('Operation', 'text', 'Construction'),
    ],
    types: [{
      name: t.name || 'Type 1',
      values: {
        Width: t.w || 1200, Height: t.h || 1200, 'Default Sill Height': t.sill ?? 900, 'Frame Width': t.frameW ?? 50, 'Frame Depth': t.frameD ?? 70,
        Mullion: kind === 'casement' || kind === 'sliding', 'Frame Material': t.frameMat || 'm-alum', 'Glass Material': t.glassMat || 'm-glass', 'Sill Material': 'm-stone', Operation: kind,
      },
    }],
    solids: [
      box('Jamb Left', '-(Width / 2 - [Frame Width] / 2)', '0', '0', '[Frame Width]', '[Frame Depth]', 'Height', frame),
      box('Jamb Right', 'Width / 2 - [Frame Width] / 2', '0', '0', '[Frame Width]', '[Frame Depth]', 'Height', frame),
      box('Bottom Rail', '0', '0', '0', 'Width - 2 * [Frame Width]', '[Frame Depth]', '[Frame Width]', frame),
      box('Head', '0', '0', 'Height - [Frame Width]', 'Width - 2 * [Frame Width]', '[Frame Depth]', '[Frame Width]', frame),
      box('Mullion', '0', '0', '[Frame Width]', '[Frame Width]', '[Frame Depth]', 'Height - 2 * [Frame Width]', frame, { visible: 'Mullion' }),
      box('Glass', '0', '0', '[Frame Width]', 'Width - 2 * [Frame Width]', '8', 'Height - 2 * [Frame Width]', 'param:Glass Material'),
      // the projecting sill on the exterior (+Y)
      box('Outer Sill', '0', '[Frame Depth] / 2 + 40', '-30', 'Width + 60', '80', '30', 'param:Sill Material'),
    ],
    symbolic: [],
  };
}

// Built-in furniture: the boxes solids.js draws for each shape, written as forms over Width,
// Depth and Height so the copy keeps resizing with its type.
function furnitureObject(t            , name        )              {
  const shape = t.shape || 'table';
  const M = 'param:Material';
  let solids           ;
  if (shape === 'chair') {
    solids = [
      box('Seat', '0', '0', '430', 'Width', 'Depth', '40', M),
      box('Back', '0', 'Depth / 2 - 20', '450', 'Width', '40', 'max(50, Height - 450)', M),
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy], i) => { return box(`Leg ${i + 1}`, `${sx < 0 ? '-' : ''}(Width / 2 - 20)`, `${sy < 0 ? '-' : ''}(Depth / 2 - 20)`, '0', '40', '40', '430', M, { showInPlan: false }); }),
    ];
  } else if (shape === 'bed') {
    solids = [
      box('Base', '0', '0', '0', 'Width', 'Depth', '400', M),
      box('Mattress', '0', '0', '400', 'Width - 20', 'Depth - 20', '100', M),
      box('Headboard', '0', 'Depth / 2 - 30', '0', 'Width', '60', '1000', M),
    ];
  } else if (shape === 'sofa') {
    solids = [
      box('Base', '0', '0', '0', 'Width', 'Depth', '440', M),
      box('Back', '0', 'Depth / 2 - 100', '300', 'Width', '200', '500', M),
      box('Arm Left', '-(Width / 2 - 90)', '-50', '300', '180', 'Depth - 100', '300', M),
      box('Arm Right', 'Width / 2 - 90', '-50', '300', '180', 'Depth - 100', '300', M),
    ];
  } else if (shape === 'wc') {
    solids = [
      box('Cistern', '0', 'Depth / 2 - 90', '0', 'Width - 40', '180', '800', M),
      box('Bowl', '0', '-60', '0', 'Width - 80', 'Depth - 280', '400', M),
    ];
  } else {
    solids = [
      box('Top', '0', '0', 'Height - 40', 'Width', 'Depth', '40', M),
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy], i) => { return box(`Leg ${i + 1}`, `${sx < 0 ? '-' : ''}(Width / 2 - 40)`, `${sy < 0 ? '-' : ''}(Depth / 2 - 40)`, '0', '50', '50', 'Height - 40', M, { showInPlan: false }); }),
    ];
  }
  return {
    name, cat: 'furniture', category: 'Furniture', showOutlineInPlan: true,
    params: [
      P('Width', 'len', 'Dimensions'),
      P('Depth', 'len', 'Dimensions'),
      P('Height', 'len', 'Dimensions'),
      P('Material', 'material', 'Materials'),
    ],
    types: [{ name: t.name || 'Type 1', values: { Width: t.w || 1000, Depth: t.d || 600, Height: t.h || 750, Material: t.mat || 'm-wood' } }],
    solids, symbolic: [],
  };
}

/**
 * After the copy is added to the project (inside the same transaction): the elements that were
 * selected, and still use the built-in type, switch to the copy's type. Returns how many changed.
 */
export function useCopyFor(doc     , elementIds                                      , builtInTypeId        , newTypeId        ) {
  let n = 0;
  for (const id of elementIds || []) {
    const el = doc.el(id);
    if (!el || el.typeId !== builtInTypeId || !doc.type(newTypeId)) continue;
    doc.setEl(id, { typeId: newTypeId });
    n++;
  }
  return n;
}
