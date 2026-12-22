// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Another project is open (docattach, src/app.js): the 3D scene keeps nothing of the one before, on the GPU or
// here. Its elements' meshes go, the batches they were merged into, the parts kept for drawing them again, what
// the last sync, frame and picking index were for (each held the closed project), and the renderer's lists of
// what it drew last (they hold the buffers until the next frame).
import { forgetParts } from './scene3d.js';
import { forgetSynced } from './sceneEdits.js';
                                            

export function forgetProject(sc         )       {
  for (const id of [...sc.objs.keys()]) sc.drop(id);
  sc.clearPreview();
  sc.batches.clear();
  forgetParts();
  sc.plain.clear();
  sc.ownIds = [];
  sc.syncJob = null;
  sc.syncDoc = sc.syncRegen = sc.syncEpoch = undefined;
  forgetSynced(sc); // (sceneEdits.js: the view record of the last sync)
  sc.pickIdx = sc.prep = undefined;
  sc.batchStyle = null;
  sc.renderer?.renderLists.dispose();
}
