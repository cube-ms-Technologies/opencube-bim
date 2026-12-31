// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The viewer's tools. Each is in a file of its own.
import { cutTool, endCut } from './cut.js';
import { showEverything } from './hidden.js';
import { layersTool } from './layers.js';
import { measureTool } from './measure.js';
import { viewsTool } from './views.js';
import { walkTool } from './walkPad.js';
import type { MobileTool } from './types.js';

/** The viewer's tools, in the order they are shown. */
export const TOOLS: MobileTool[] = [viewsTool, layersTool, cutTool, measureTool, walkTool];

/** Undo what the tools left on the view: the cut, and what is hidden (before the full editor has it). */
export function endTools(): void {
  endCut();
  showEverything();
}
