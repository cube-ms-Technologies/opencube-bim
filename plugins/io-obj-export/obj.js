// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The model as OBJ.
import { APP_NAME } from '../../src/plugin/ui.js';
                                                                        
                                                                         


// OBJ of every element's triangles (metres, Z up), one object per element, with a material
// library of the model's materials.
// a colour as [r, g, b] 0-255: #rrggbb or #rgb, else grey (a colour named in a file in another form)
function rgbOf(color         )           {
  const hex = String(color || '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{6}$/i.test(hex)) return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  if (/^[0-9a-f]{3}$/i.test(hex)) return [...hex].map((h) => parseInt(h + h, 16));
  return [204, 204, 204];
}

/** The project's model as an OBJ file and its material library (the classes in `cats` only, where given). Its project is the one an action is given. */
export function exportOBJ(doc     , regen       , partsFor                , cats                           = null)                               {
  const lines = [`# ${APP_NAME} export (metres, Z up)`, 'mtllib model.mtl'];
  const mtl           = [];
  const usedMats = new Set        ();
  let base = 1;
  for (const el of doc.elements()) {
    if (cats && !cats.includes(el.cat)) continue;
    const g = regen.get(el.id);
    if (!g) continue;
    let parts        ;
    try { parts = partsFor(el, g, 'medium') ?? []; } catch { continue; }
    if (!parts.length) continue;
    lines.push(`o ${`${el.cat}_${el.name || el.mark || el.id}`.replace(/\s+/g, '_')}`);
    for (const p of parts) {
      if (!p.pos?.length) continue;
      const mat = p.mat || 'm-default';
      usedMats.add(mat);
      lines.push(`usemtl ${mat}`);
      const n = p.pos.length - (p.pos.length % 9); // (whole triangles only: a stray coordinate makes no vertex)
      for (let i = 0; i < n; i += 3) lines.push(`v ${(p.pos[i] / 1000).toFixed(4)} ${(p.pos[i + 1] / 1000).toFixed(4)} ${(p.pos[i + 2] / 1000).toFixed(4)}`);
      for (let i = 0; i < n / 3; i += 3) lines.push(`f ${base + i} ${base + i + 1} ${base + i + 2}`);
      base += n / 3;
    }
  }
  for (const id of usedMats) {
    const m = doc.mat(id);
    if (!m) continue;
    const c = rgbOf(m.color).map((v) => (v / 255).toFixed(3));
    mtl.push(`newmtl ${id}`, `Kd ${c.join(' ')}`, `d ${(1 - (m.transparency || 0)).toFixed(2)}`, '');
  }
  return { obj: `${lines.join('\n')}\n`, mtl: `${mtl.join('\n')}\n` };
}
