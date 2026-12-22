// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Place Kiosk: a kiosk at each click, in a plan or on the storey of a 3D view; Space turns it 90°.
// PointTool (the plugin API's base for tools that place at a point) shows the footprint under the
// pointer and adds what create() returns, one transaction for each click.
import { app } from '../../src/plugin.js';
import { PointTool } from '../../src/plugin/tools.js';
import { ensureKiosks } from './catalog.js';
import { SIDE, square } from './kiosk.js';
                                                              
                                                                

export class KioskTool extends PointTool {
  constructor() { super('kiosk', 'Kiosk'); }

  /** The outline drawn under the pointer. */
  footprint(p      ) { return square(p, this.rot, SIDE / 2); }

  /** The record a click at p adds, or null where the view has no storey to place on. */
  props(p           , v                ) {
    const levelId = this.levelOf(v);
    return levelId ? { cat: 'kiosk', typeId: this.type?.id ?? 'kt-std', levelId, p, rot: this.rot } : null;
  }

  /** A click: the kiosk, and its type where the project has none yet, in one undo step. */
  create(p           , v                ) {
    const el = this.props(p, v);
    if (!el || !app.doc) return null;
    ensureKiosks(app.doc);
    return app.doc.addEl(el);
  }
}
