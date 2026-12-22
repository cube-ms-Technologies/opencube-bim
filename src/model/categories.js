// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Classes of element. A plugin registers the classes it brings (categories.register(cat, meta) in
// src/kernel/api.js); CATS holds whatever is registered right now, so it grows and shrinks as
// plugins are loaded and unloaded. `group` drives the Graphic Settings dialog tabs.
import { categories } from '../kernel/api.js';
                                                             

// The kernel's own classes (src/builtin.js registers them).
export const BUILTIN_CATS = {
  generic: { order: 220, label: 'Generic Objects', one: 'Generic Object', group: 'model', ifc: 'IfcBuildingElementProxy', faceHost: true },
  // more model classes: custom objects can be made in them
  casework: { order: 250, label: 'Built-in Furniture', one: 'Built-in Furniture', group: 'model', ifc: 'IfcFurniture' },
  furnitureSys: { order: 260, label: 'System Furniture', one: 'System Furniture', group: 'model', ifc: 'IfcSystemFurnitureElement' },
  specialtyEquip: { order: 270, label: 'Equipment', one: 'Equipment', group: 'model', ifc: 'IfcBuildingElementProxy' },
  siteEl: { order: 280, label: 'Site Elements', one: 'Site Element', group: 'model', ifc: 'IfcGeographicElement' },
  planting: { order: 290, label: 'Vegetation', one: 'Vegetation', group: 'model', ifc: 'IfcGeographicElement' },
  parking: { order: 300, label: 'Parking', one: 'Parking', group: 'model', ifc: 'IfcBuildingElementProxy' },
  entourage: { order: 310, label: 'People & Vehicles', one: 'People & Vehicles', group: 'model', ifc: 'IfcBuildingElementProxy' },
  level: { order: 580, label: 'Storeys', one: 'Storey', group: 'annotation', datum: true, ifc: 'IfcBuildingStorey', icon: 'level', groupable: false, pickPriority: 2, undimmed: true },
  clipZone: { order: 600, label: 'Clip Zones', one: 'Clip Zone', group: 'annotation', datum: true, moves: 'line' }, // src/model/viewLinks.js (it moves by its two corners)
  fillLegend: { order: 730, label: 'Colour Fill Legends', one: 'Colour Fill Legend', group: 'annotation', viewSpecific: true, icon: 'filllegend' },
  viewMarker: { order: 750, label: 'Sections, Elevations & Details', one: 'View Marker', group: 'annotation', pickPriority: 1, undimmed: true },
  // model groups (src/model/groups.js): an instance places its members, it draws nothing itself
  group: { order: 790, label: 'Groups', one: 'Group', group: 'groups', icon: 'group' },
};

/** Every class that is registered: cat -> { label, one, group, ifc, ... }. */
export const CATS                                 = {};
// Classes whose elements have types to pick from, in the order the type picker lists them.
export const TYPE_CATS           = [];
const typedOrder = new Map                ();
// where each class is listed (order: a number; classes without one come last, as they were registered)
const listOrder = new Map                ();
const orderIn = (m                     , c        ) => m.get(c) ?? 1e9;
function refill() {
  // CATS lists the classes in that order
  const sorted = Object.keys(CATS).sort((a, b) => orderIn(listOrder, a) - orderIn(listOrder, b));
  const all = sorted.map((c)                        => [c, CATS[c]]);
  for (const c of sorted) delete CATS[c];
  for (const [c, meta] of all) CATS[c] = meta;
  const keys = Object.keys(CATS);
  MODEL_CATS.length = 0; MODEL_CATS.push(...keys.filter((c) => CATS[c].group === 'model'));
  ANNO_CATS.length = 0; ANNO_CATS.push(...keys.filter((c) => CATS[c].group === 'annotation'));
  TYPE_CATS.length = 0; TYPE_CATS.push(...keys.filter((c) => typedOrder.has(c)).sort((a, b) => orderIn(typedOrder, a) - orderIn(typedOrder, b)));
}
categories.onChange((cat        ) => {
  const meta = categories.get(cat);
  if (meta) {
    // typed: its elements have types (a number places the class in the type picker's order)
    const { typed, order, ...rest } = meta;
    CATS[cat] = rest;
    listOrder.set(cat, typeof order === 'number' ? order : 100000 + listOrder.size);
    if (typed !== undefined && typed !== false) typedOrder.set(cat, typeof typed === 'number' ? typed : 1000 + typedOrder.size); else typedOrder.delete(cat);
  } else { delete CATS[cat]; typedOrder.delete(cat); listOrder.delete(cat); }
  refill();
});

/** What a class is called: its label, or with plural false the name of one element of it (`one`; its label where it has none). */
export const catLabel = (cat        , plural = true)         => (CATS[cat] ? (plural ? CATS[cat].label : CATS[cat].one || CATS[cat].label) : cat);
                                                                     
// The class an element shows, hides, schedules and exports as: a Custom Object element takes
// the one it was made in.
                                                                      
                                                                          
export function catOf(el                            )                     { return (el?.cat === 'inplace' && el.category) || el?.cat; }
export const isAnnotation = (cat        )          => CATS[cat]?.group === 'annotation' && !CATS[cat]?.datum;
export const isViewSpecific = (cat        )          => !!CATS[cat]?.viewSpecific;
// Kept up to date as classes are registered (the same arrays throughout).
export const MODEL_CATS           = [];
export const ANNO_CATS           = [];

// The kernel's classes whose elements have types to pick from: cat -> where the type picker lists it.
export const BUILTIN_TYPED                            = {
};
export const BUILTIN_TYPE_CATS = Object.keys(BUILTIN_TYPED);
export const mepDiscipline = (cat        )                => CATS[cat]?.mep || null;
// A component of an MEP discipline (a terminal, a fixture, equipment): its class says its discipline
// (`mep`) and is no run (no `run`: a duct, a pipe, a tray or a conduit says how it runs).
export const mepComponent = (cat        )          => !!CATS[cat]?.mep && !CATS[cat]?.run;
// A run of an MEP discipline (a duct, a pipe, a tray, a conduit): its class says its discipline and how it runs
// (`run`, with the connector domain it joins).
export const mepRun = (cat        )          => !!CATS[cat]?.mep && !!CATS[cat]?.run;
