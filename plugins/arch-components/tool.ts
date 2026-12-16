// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Place Object: at a point, turned with Space, on the view's working plane when it has one.
import * as G from '../../src/core/geom.js';
import { PointTool, viewWorkPlane } from '../../src/plugin/tools.js';
import type { PointLike } from '../../src/core/geom.js';
import type { ViewController } from '../../src/plugin/tools.js';
import type { Point2 } from '../../src/plugin-api/model.js';

export class FurnitureTool extends PointTool {
  constructor() { super('furniture', 'Object'); }
  // (a project with no object types, one made where this plugin was not loaded: a plain square, and nothing is placed)
  footprint(p: Point2) {
    const t = this.type;
    if (!t) return super.footprint(p);
    const hw = (t.w || 1000) / 2, hd = (t.d || 600) / 2; // (the sizes an object takes without them, geom.ts)
    return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map((q) => G.add(G.rotate(q, this.rot), p));
  }
  // on the view's level working plane when it has one (views.workPlane in src/kernel/api.js), else on the storey
  props(p: PointLike, v: ViewController) {
    const t = this.type;
    if (!t) return null;
    const levelId = this.levelOf(v);
    if (!levelId) return null;
    return { cat: 'furniture', typeId: t.id, p, rot: this.rot, ...(viewWorkPlane()?.place(v, levelId) || { levelId, offset: 0 }) };
  }
  planeZ(v?: ViewController | null) { return viewWorkPlane()?.z(v) ?? super.planeZ(v); }
}
