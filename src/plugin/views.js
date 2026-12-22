// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The plugin API: drawing views: what a view shows, paper and viewports, painting items, picking in 3D.
// Part of the plugin API with src/plugin.js. Provisional (docs/PLUGINS.md, What a plugin imports): a plugin
// may import what it exports, but any release may change it. The files it takes them from are the core's own.
// docs/PLUGIN-API.md lists every name (node tools/plugin-api.mjs --write).
export { cloudPoints, drawPlainAnnotations } from '../views/annoDraw.js';
export { tagContent } from '../views/annotations.js';
export { drawnKey, viewKinds } from '../kernel/api.js';
export { CanvasView } from '../views/canvasView.js';
export { BLACK, OVERRIDES_AT, elementShown, isCatVisible, keptPlans, sectionGeometry, viewRange } from '../views/display.js';
export { canvasBg, isDarkCanvas, paintItems } from '../views/painter.js';
export { frameOf, paintViewport, projector, viewportInfo, viewportPaperItems } from '../views/paper.js';
export { faceHit, screenRay } from '../views/pick3d.js';
export { indexById } from '../views/planView.js';

// Types of the core's that plugins use (types only: nothing runs). They keep their meaning as the names above do.
                                            
                                                            
                                                        
                                                                                                                            
                                                                    
                                                   
                                                                        
