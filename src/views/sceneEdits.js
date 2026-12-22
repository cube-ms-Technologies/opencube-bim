// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What an edit reaches in the 3D scene (views/scene3d.js), so that after one only that is done again:
//   - sync looks at the elements whose geometry was worked out again (the regen's revisions), whose
//     record changed, whose geometry reads the storeys' enclosed areas, that a plugin builds, or that
//     a view filter hides or shows since: the others' objects are as the last sync left them;
//   - prepare styles again the objects built since, and those whose record, whether a filter hides
//     them, or Graphic Override changed: the look of the others is as the last frame left it;
//   - picking keeps its index of the elements' boxes, and indexes what was built since beside it.
// Each is done whole as before when anything else changed: the view, its settings or filters'
// effects aside, the detail, the theme, what is hidden for the while, the frame's options, the
// project, the regen, or the classes registered.
import * as THREE from 'three';
import { viewGraphics, override3d } from '../model/overrides.js';
import { buildBVH } from './bvh.js';
                                                                
                                                  
                                                                       

// ---------------------------------------------------------------- sync
// What the last sync that finished was made from: the regen and its revision count then, the view
// record, and the elements its filters hid.
                                                                                                    
const synced = new WeakMap                 ();
const filtered = (doc     , regen       , view                ) => (view ? viewGraphics(doc, regen, view).hidden : null);

/** A sync has finished: what it was made from is kept for the next one (syncOnly). */
export function syncDone(sc         , doc     , regen       , view                )       {
  synced.set(sc, { regen, counter: regen.counter, view, hidden: filtered(doc, regen, view) });
}

/** Another project is open (views/forget3d.js): what the last sync was made from goes, its view record with it
 *  (which would keep the closed project, through what viewGraphics keeps for that record). */
export function forgetSynced(sc         )       { synced.delete(sc); }

/**
 * After edits alone (key, the regen's count aside, the same as the last sync's, with the same view
 * record): the elements the next sync need look at, by id and in the document's order. Null: every one.
 */
export function syncOnly(sc         , doc     , regen       , view                , key        )                                                 {
  const last = synced.get(sc), was = sc.syncKey;
  const rest = (k        ) => k.slice(k.indexOf('|'));
  if (!last || !was || sc.syncDoc !== doc || sc.syncRegen !== regen || last.regen !== regen || last.view !== view || rest(was) !== rest(key)) return null;
  const ids = new Set(sc.ownIds);
  for (const [id, rev] of regen.rev) if (rev >= last.counter) ids.add(id);
  for (const id of regen.regionReads.keys()) ids.add(id); // (their geometry is worked out again when asked for, if the areas changed)
  const hidden = filtered(doc, regen, view);
  if (hidden !== last.hidden) {
    for (const id of hidden || []) if (!last.hidden?.has(id)) ids.add(id);
    for (const id of last.hidden || []) if (!hidden?.has(id)) ids.add(id);
  }
  const els               = [];
  for (const el of doc.elements()) if (ids.has(el.id)) els.push(el);
  return { ids, els };
}

// ---------------------------------------------------------------- prepare
// What an object's look was last worked out from, besides the frame's options: its element's
// record, whether a view filter hid it, and its Graphic Override.
                                                                       
const looks = new WeakMap                ();

/**
 * Which objects prepare styles: every one (all), or those whose look may have changed since the last
 * frame, which had the same options (new objects, ones a plugin builds, those named in `also`). What
 * each is styled from is kept for the next frame.
 */
export function restyles(doc     , view         , all         , also                   )                                       {
  const gfx = viewGraphics(doc, null, view);
  const more = new Set(also);
  return (id, o) => {
    const el = doc.el(id);
    const ov = gfx.any && el ? JSON.stringify(override3d(doc, view, el)) : '';
    const look = { el, hid: gfx.hidden.has(id), ov }, was = looks.get(o);
    if (!all && was && !o.own && !more.has(id) && was.el === el && was.hid === look.hid && was.ov === ov) return false;
    looks.set(o, look);
    return true;
  };
}

// ---------------------------------------------------------------- picking
// The boxes of objects' meshes (world metres, 6 numbers each, a flat one given some thickness so a
// ray along it still meets it), indexed.
function boxIndex(objs                    , version        )            {
  const list         = [], of             = [];
  for (const o of objs) for (const m of o.meshes || []) { list.push(m); of.push(o); }
  const boxes = new Float32Array(list.length * 6);
  const b = new THREE.Box3();
  list.forEach((m, i) => {
    const g = m.geometry;
    if (m.isInstancedMesh) { if (!m.boundingBox) m.computeBoundingBox(); } else if (!g.boundingBox) g.computeBoundingBox();
    m.updateWorldMatrix(true, false);
    const bb = m.isInstancedMesh ? m.boundingBox : g.boundingBox; // (computed above)
    if (bb) b.copy(bb).applyMatrix4(m.matrixWorld); else b.makeEmpty();
    const k = i * 6, e = 1e-6;
    boxes[k] = b.min.x - e; boxes[k + 1] = b.min.y - e; boxes[k + 2] = b.min.z - e;
    boxes[k + 3] = b.max.x + e; boxes[k + 4] = b.max.y + e; boxes[k + 5] = b.max.z + e;
  });
  return { version, list, objs: of, boxes, bvh: buildBVH(boxes, 4) };
}

/**
 * The boxes of every element mesh, indexed (Scene3D.pickIndex): made again after the objects
 * change, but while those built or dropped since it was made whole are few (an edit), it is kept,
 * with what was built since indexed beside it (`more`). Meshes of objects dropped since stay in it:
 * a pick passes over them (Scene3D.intersect).
 */
export function pickIndexOf(sc         )            {
  const idx = sc.pickIdx;
  if (idx?.version === sc.version) return idx;
  if (idx) {
    if (!idx.known) idx.known = new Set(idx.objs);
    const known = idx.known;
    const fresh             = [];
    let kept = 0;
    for (const o of sc.objs.values()) if (known.has(o)) kept++; else fresh.push(o);
    if (fresh.length + known.size - kept <= Math.max(64, known.size / 8)) return { ...idx, version: sc.version, more: boxIndex(fresh, sc.version) };
  }
  return boxIndex(sc.objs.values(), sc.version);
}
