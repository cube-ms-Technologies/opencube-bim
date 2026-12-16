// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Locked lengths and equal spacing (EQ), filled in by a plugin that brings them, when it starts.
// Without it a dimension only shows its lengths and leaves its `locks` and `eq` untouched.
export const constraints: Constraints = {
  equal: null, // (values) -> whether the segments are equal
  grips: null, // (el, view) -> the grips of a selected dimension in a plan, a section or a 2D view: its padlocks and EQ
};

/** What a plugin that brings locked lengths and equal spacing fills in. */
export interface Constraints {
  /** Whether the lengths of a dimension's segments are equal. */
  equal: ((values: number[]) => boolean) | null;
  /** The grips of a selected dimension in a plan, a section or a 2D view: its padlocks and EQ. */
  grips: ((el: import('../../src/plugin-api/declared.js').ElementRecord, view: GripView | null | undefined) => import('../../src/tools/select.js').Grip[]) | null;
}

/** The view a selected element's grips are asked for in: a plan's, a section's or a 2D view's controller (src/tools/select.js). */
export interface GripView { readonly kind: string }
