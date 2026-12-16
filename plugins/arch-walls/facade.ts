// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Hooks for a curtain wall's facade (its grid of panels and profile bars), filled in by
// arch-curtain-walls when it starts. Without it a curtain wall is the plain kind (curtain.js) and
// what a wall keeps of its facade is left untouched.
import type { PartData, Regen } from '../../src/plugin/geometry.js';
import type { ElementRec, Param } from '../../src/plugin/model.js';
import type { Doc, TypeRecord } from '../../src/plugin-api/declared.js';
import type { WallG } from './geom.js';
import type { PlanPush } from './plan.js';

/** What a facade's layout is to the walls (g.facade): arch-curtain-walls works it out, and reads the rest of it. */
export interface FacadeOf { sig: string }
/** A profile bar or a panel of a facade as IFC writes it (facade.pieces): its role, name and profile, its material and its triangles. */
export interface FacadePiece { role: 'bar' | 'panel'; name: string; profile?: string | null; mat: string; pos: number[] }
/** The hooks: each null until arch-curtain-walls fills it in. */
export interface FacadeHooks {
  of: ((regen: Regen, wall: ElementRec, g: WallG) => unknown) | null;
  parts: ((g: WallG) => PartData[]) | null;
  plan: ((g: WallG, id: string, push: PlanPush, ht: boolean, cutZ: number) => boolean) | null;
  pieces: ((g: WallG) => FacadePiece[]) | null;
  typeParams: ((type: TypeRecord, ctx: { TYPE_IDENT: Param<TypeRecord>[] }) => Param<TypeRecord>[]) | null;
  edit: ((wall: ElementRec) => void) | null;
  kit: ((doc: Doc) => void) | null;
}
export const facade: FacadeHooks = {
  of: null,         // (regen, wall, g): works the facade out and puts it on the wall's geometry (g.facade)
  parts: null,      // (g) -> its 3D parts
  plan: null,       // (g, id, push, ht, cutZ) -> true where it drew the wall in the plan
  pieces: null,     // (g) -> its bars and panels, for IFC
  typeParams: null, // (type, { TYPE_IDENT }) -> a curtain wall type's settings
  edit: null,       // (wall): what a double-click on one in a section or in 3D does
  kit: null,        // (doc): brings into the project the profile bars a facade type picks from
};
