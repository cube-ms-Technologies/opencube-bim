// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Opening View: the view a project shows first when its file is opened (a cover sheet, a 3D
// view, any view). It is kept in the project's settings, so it travels with the project file.
// Without one, a project opens on its first floor plan.
import type { Doc } from './doc.js';

/** The opening view's id, or null when none is set (or the view it named was deleted). */
export function openingViewId(doc: Doc | null | undefined): string | null {
  const id = doc?.settings?.openingView;
  return id && doc?.view(id) ? id : null;
}

/** Make a view the opening view, or clear it (null). Call inside a transaction. */
export function setOpeningView(doc: Doc, id: string | null | undefined): void {
  const value = id && doc.view(id) ? id : undefined;
  if (!doc.hasSettings()) { if (value) doc.add('meta', { id: 'settings', openingView: value }); return; }
  if (doc.settings.openingView === value) return;
  doc.patch('meta', 'settings', { openingView: value });
}

/** The view a project should open on: the opening view, else its first floor plan. */
export function firstViewId(doc: Doc): string | null {
  const id = openingViewId(doc);
  if (id) return id;
  return [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor')?.id || null;
}
