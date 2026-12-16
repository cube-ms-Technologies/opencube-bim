// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Grids to IFC: an IfcGrid with its axes in two directions, where the project has grids both
// ways. A pass of the IFC export (ifc.export.register('grids', { order: 190 })).
import * as G from '../../src/core/geom.js';
import type { ElementRecord } from '../../src/plugin-api/declared.js';
import { hasEnds } from '../../src/plugin/model.js';

/** An entity written to the IFC file: its number (io-ifc-export, Step.add). */
interface IfcRef { ref: number }

/** A storey as the IFC export keeps it: its placement, and what it contains. */
interface IfcStorey { pl: IfcRef; contained: IfcRef[] }

/** What the IFC export hands its passes (plugins/io-ifc-export/ifc.js): the file, the project's entities and helpers; those used here are typed. */
interface IfcExport {
  S: { add(type: string, ...args: unknown[]): IfcRef };
  elements: ElementRecord[];
  projectSeed: string;
  /** A GUID made from a seed, the same each time. */
  gid(seed: string): string;
  pt2(x: number, y: number): IfcRef;
  /** The owner history. */
  oh: IfcRef;
  firstStorey: IfcStorey;
  placeIn(storey: IfcStorey): IfcRef;
  ctxFoot: IfcRef;
  shapeRep(context: IfcRef, id: string, type: string, items: IfcRef[]): IfcRef;
  pds(reps: IfcRef[]): IfcRef;
  /** Counts an entity of a class written. */
  count(cls: string): void;
  /** Entities the project file marks as the app's. */
  written: IfcRef[];
  [field: string]: unknown;
}

// ---------------------------------------------------------------- grids
export function ifcGrids(ifc: IfcExport) {
  const { S, gid, projectSeed, pt2, oh, ctxFoot, firstStorey, placeIn, shapeRep, pds, count, elements } = ifc;
  const grids = elements.filter(hasEnds).filter((e) => e.cat === 'grid' && G.dist(e.a, e.b) > 1);
  if (grids.length) {
    const U: IfcRef[] = [], V: IfcRef[] = [], curves: IfcRef[] = [];
    for (const gr of grids) {
      const curve = S.add('IFCPOLYLINE', [pt2(gr.a[0], gr.a[1]), pt2(gr.b[0], gr.b[1])]);
      const ax = S.add('IFCGRIDAXIS', gr.name || '', curve, true);
      curves.push(curve);
      const d = G.norm(G.sub(gr.b, gr.a));
      (Math.abs(d[1]) >= Math.abs(d[0]) ? U : V).push(ax);
    }
    if (U.length && V.length) {
      const st = firstStorey;
      const pl = placeIn(st);
      const rep = shapeRep(ctxFoot, 'FootPrint', 'GeometricCurveSet', [S.add('IFCGEOMETRICCURVESET', curves)]);
      const grid = S.add('IFCGRID', gid(`${projectSeed}|grid`), oh, 'Grid', null, null, pl, pds([rep]), U, V, null, null);
      count('IfcGrid');
      st.contained.push(grid);
      ifc.written.push(grid); // (one entity for all the grid lines: the project file marks it as the app's)
    }
  }
}
