// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// How the materials an IFC import makes look: what the file says of a material (its class, colour and
// transparency), the layers it says are of a set's core, and the materials it makes for a mesh's own colour.
import { psetName } from '../../src/plugin/io.js';
import type { MaterialRec } from '../../src/plugin/model.js';
import type { Id, IfcEntity, MaterialLook } from './ifcTypes.js';
import type { Importer } from './ifcImport.js';

// What the file says of a material, by its name: its class (IfcMaterial's Category), and the colour and
// transparency of the surface style its IfcMaterialDefinitionRepresentation gives it.
export function materialLook(imp: Importer, name: string) {
  if (!imp.looks) {
    const W = imp.W, looks = new Map<string, MaterialLook>();
    for (const id of imp.ids(W.IFCMATERIAL)) {
      const m = imp.L(id), nm = imp.S(m?.Name).trim(), cls = imp.S(m?.Category).trim();
      if (nm && cls && !looks.has(nm)) looks.set(nm, { cls });
    }
    for (const id of imp.ids(W.IFCMATERIALDEFINITIONREPRESENTATION)) {
      const r = imp.Ln(id);
      const nm = imp.S(imp.LR(r?.RepresentedMaterial)?.Name).trim();
      if (!nm || looks.get(nm)?.color) continue;
      const items = imp.list(r?.Representations).flatMap((x) => imp.list(imp.LR(x)?.Items));
      const shade = items.map((x) => shadingOf(imp, imp.LR(x))).find(Boolean);
      if (shade) looks.set(nm, { ...looks.get(nm), ...shade });
    }
    imp.looks = looks;
  }
  return imp.looks.get(name);
}

// The colour (#rrggbb) and transparency of a styled item's surface style, where it has one.
export function shadingOf(imp: Importer, item: IfcEntity | null) {
  const W = imp.W;
  // (a style may be wrapped in an IfcPresentationStyleAssignment, as IFC2x3 has them)
  const styles = imp.list(item?.Styles).map((x) => imp.LR(x)).flatMap((x) => (imp.is(x, W.IFCPRESENTATIONSTYLEASSIGNMENT) ? imp.list(x?.Styles).map((y) => imp.LR(y)) : [x]));
  for (const st of styles) {
    if (!imp.is(st, W.IFCSURFACESTYLE)) continue;
    for (const x of imp.list(st?.Styles)) {
      const sh = imp.LR(x);
      const c = imp.is(sh, W.IFCSURFACESTYLESHADING, W.IFCSURFACESTYLERENDERING) ? imp.LR(sh?.SurfaceColour) : null;
      if (!c || !imp.is(c, W.IFCCOLOURRGB)) continue;
      const hex = `#${[c.Red, c.Green, c.Blue].map((v) => Math.round(Math.max(0, Math.min(1, imp.N(v) ?? 0)) * 255).toString(16).padStart(2, '0')).join('')}`;
      const tr = imp.N(sh?.Transparency); // (not said where the style has none, as IFC2x3's shading has not)
      return { color: hex, transparency: tr == null ? undefined : Math.round(Math.max(0, Math.min(1, tr)) * 100) / 100 };
    }
  }
  return null;
}

// The material layers the file says are of their set's core: those with openCUBE_Layer's Core, as the app's
// export writes it (IFC itself has no word for a layer set's core).
export function coreLayers(imp: Importer) {
  if (!imp.cores) {
    const W = imp.W, cores = new Set<Id>();
    for (const id of imp.ids(W.IFCMATERIALPROPERTIES)) {
      const r = imp.Ln(id);
      if (!r || imp.S(r.Name) !== psetName('Layer')) continue;
      if (imp.list(r.Properties).some((x) => { const p = imp.Ln(imp.R(x)); return !!p && imp.S(p.Name) === 'Core' && imp.V(p.NominalValue) === true; })) cores.add(imp.R(r.Material));
    }
    imp.cores = cores;
  }
  return imp.cores;
}

export function colorMaterial(imp: Importer, hex: string | null, alpha = 1) {
  const color = hex || '#c8c8c8';
  const key = `Imported ${color}${alpha < 0.99 ? ' (transparent)' : ''}`;
  if (imp.matByName.has(key)) return imp.matByName.get(key);
  let m = [...imp.doc.c.materials.values()].find((x) => x.name === key || (x.color === color && !x.name.startsWith('Imported') && (x.transparency || 0) === (alpha < 0.99 ? x.transparency : 0)));
  if (!m) m = imp.doc.add('materials', { id: imp.doc.newId('m'), name: key, color, cut: 'none', cls: 'Generic', ...(alpha < 0.99 ? { transparency: Math.round((1 - alpha) * 100) / 100 } : {}) }) as MaterialRec;
  imp.matByName.set(key, m.id);
  return m.id;
}
