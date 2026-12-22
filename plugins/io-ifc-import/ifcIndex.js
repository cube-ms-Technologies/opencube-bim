// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the IFC import reads once of the whole file before its products: the units it is in, and its
// relationships (which storey a product is in, its type, material, property sets, openings, systems and ports).
import { psetName } from '../../src/plugin/io.js';
                                                                
                                               
import { entryIn } from '../../src/plugin/model.js';

// ---------------------------------------------------------------- units
export function readUnits(imp          ) {
  const W = imp.W;
  imp.mm = 1000;
  imp.rad = 1; // radians per plane angle unit
  const siScale = (u           ) => {
    const pre = imp.S(u.Prefix);
    return ({ EXA: 1e21, PETA: 1e18, TERA: 1e15, GIGA: 1e12, MEGA: 1e9, KILO: 1e6, HECTO: 1e5, DECA: 1e4, DECI: 100, CENTI: 10, MILLI: 1, MICRO: 1e-3, NANO: 1e-6 }                                )[pre] ?? 1000;
  };
  for (const id of imp.ids(W.IFCUNITASSIGNMENT)) {
    for (const ur of imp.list(imp.L(id)?.Units)) {
      const u = imp.LR(ur);
      if (u && imp.S(u.UnitType) === 'PLANEANGLEUNIT' && imp.is(u, W.IFCCONVERSIONBASEDUNIT)) {
        imp.rad = imp.N(imp.LR(u.ConversionFactor)?.ValueComponent) ?? 1;
        continue;
      }
      if (!u || imp.S(u.UnitType) !== 'LENGTHUNIT') continue;
      if (imp.is(u, W.IFCSIUNIT)) imp.mm = siScale(u);
      else if (imp.is(u, W.IFCCONVERSIONBASEDUNIT)) {
        const mw = imp.LR(u.ConversionFactor);
        const f = imp.N(mw?.ValueComponent) ?? 1;
        const base = imp.LR(mw?.UnitComponent);
        imp.mm = f * (base ? siScale(base) : 1000);
      }
    }
  }
}

// ---------------------------------------------------------------- relationship indexes
/** The relations of an IFC class that the file holds (one it cannot read is passed over). */
function* relsOf(imp          , cls                    )                       {
  for (const id of imp.ids(cls)) {
    const r = imp.Ln(id);
    if (r) yield r;
  }
}

export function indexRelations(imp          ) {
  const W = imp.W;
  imp.storeyOf = new Map();
  imp.parentOf = new Map();
  imp.typeOf = new Map();
  imp.materialOf = new Map();
  imp.psetsOf = new Map();
  imp.voids = new Map();
  imp.fills = new Map();
  for (const r of relsOf(imp, W.IFCRELCONTAINEDINSPATIALSTRUCTURE)) {
    const st = imp.R(r.RelatingStructure);
    for (const e of imp.list(r.RelatedElements)) imp.storeyOf.set(imp.R(e), st);
  }
  for (const r of relsOf(imp, W.IFCRELAGGREGATES)) {
    const p = imp.R(r.RelatingObject);
    for (const e of imp.list(r.RelatedObjects)) imp.parentOf.set(imp.R(e), p);
  }
  for (const r of relsOf(imp, W.IFCRELDEFINESBYTYPE)) {
    for (const e of imp.list(r.RelatedObjects)) imp.typeOf.set(imp.R(e), imp.R(r.RelatingType));
  }
  for (const r of relsOf(imp, W.IFCRELASSOCIATESMATERIAL)) {
    for (const e of imp.list(r.RelatedObjects)) imp.materialOf.set(imp.R(e), imp.R(r.RelatingMaterial));
  }
  // a property set: its name and its single values
  const setOf = (def                  )                     => {
    if (!def || !imp.is(def, W.IFCPROPERTYSET)) return null;
    const props                              = {};
    for (const pr of imp.list(def.HasProperties)) {
      const p = imp.Ln(imp.R(pr));
      if (p && imp.is(p, W.IFCPROPERTYSINGLEVALUE)) props[imp.S(p.Name)] = imp.V(p.NominalValue);
    }
    return { name: imp.S(def.Name), props };
  };
  const addSet = (k    , set             ) => { entryIn(imp.psetsOf, k, () => []).push(set); };
  for (const r of relsOf(imp, W.IFCRELDEFINESBYPROPERTIES)) {
    const set = setOf(imp.Ln(imp.R(r.RelatingPropertyDefinition)));
    if (set) for (const e of imp.list(r.RelatedObjects)) addSet(imp.R(e), set);
  }
  // a type's own sets are its HasPropertySets (IFC relates no type by IfcRelDefinesByProperties): those of
  // the types products have, which pset() reads after a product's own (not the object an IFC project file
  // keeps on a type, openCUBE_Object: readProjectFile reads it, and it is no property of what is imported)
  for (const t of new Set(imp.typeOf.values())) {
    for (const x of imp.list(imp.L(t)?.HasPropertySets)) { const set = setOf(imp.Ln(imp.R(x))); if (set && set.name !== psetName('Object')) addSet(t, set); }
  }
  for (const r of relsOf(imp, W.IFCRELVOIDSELEMENT)) {
    const host = imp.R(r.RelatingBuildingElement);
    entryIn(imp.voids, host, () => []).push(imp.R(r.RelatedOpeningElement));
  }
  for (const r of relsOf(imp, W.IFCRELFILLSELEMENT)) {
    imp.fills.set(imp.R(r.RelatingOpeningElement), imp.R(r.RelatedBuildingElement));
  }
  // MEP: group (system) membership, ports and their owners, port connections
  imp.groupsOf = new Map();
  imp.portOwner = new Map();
  imp.portLinks = [];
  for (const r of relsOf(imp, W.IFCRELASSIGNSTOGROUP)) {
    const g = imp.R(r.RelatingGroup);
    for (const e of imp.list(r.RelatedObjects)) {
      const k = imp.R(e);
      entryIn(imp.groupsOf, k, () => []).push(g);
    }
  }
  for (const r of relsOf(imp, W.IFCRELNESTS)) {
    const host = imp.R(r.RelatingObject);
    for (const e of imp.list(r.RelatedObjects)) {
      const k = imp.R(e);
      if (imp.is(imp.L(k), W.IFCDISTRIBUTIONPORT)) imp.portOwner.set(k, host);
    }
  }
  for (const r of relsOf(imp, W.IFCRELCONNECTSPORTTOELEMENT)) {
    imp.portOwner.set(imp.R(r.RelatingPort), imp.R(r.RelatedElement));
  }
  for (const r of relsOf(imp, W.IFCRELCONNECTSPORTS)) {
    imp.portLinks.push([imp.R(r.RelatingPort), imp.R(r.RelatedPort)]);
  }
}
