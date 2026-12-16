// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The kinds of view that have a heading of their own in the Project Explorer and a group in the Opening View's list
// (views.registerKind(kind, { explorer }): a plugin's, such as sheets), and how each names and orders its views.
import { viewKinds } from '../kernel/api.js';
import type { ViewRec } from '../model/doc.js';
import type { ViewKindDef } from '../plugin-api/declared.js';

/** The kinds of view with a heading of their own, in the order registered. */
/** A kind of view with a heading of its own in the Project Explorer. */
export type ExplorerKindDef = ViewKindDef & { explorer: NonNullable<ViewKindDef['explorer']> };
export function explorerKinds(): [kind: string, def: ExplorerKindDef][] {
  return viewKinds.entries().filter((e): e is [string, ExplorerKindDef] => !!e[1].explorer);
}
/** How such a kind names a view of it. */
export const explorerLabel = (def: ViewKindDef) => (v: ViewRec): string => def.explorer?.label?.(v) ?? v.name;
/** And in what order (by name when it does not say). */
export const explorerCompare = (def: ViewKindDef) => def.explorer?.compare
  ?? ((a: ViewRec, b: ViewRec) => explorerLabel(def)(a).localeCompare(explorerLabel(def)(b), undefined, { numeric: true }));
