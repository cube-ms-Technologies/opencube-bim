// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Lookups that the app's own markup always answers. Where one does not (markup changed, or a page
// without it), the error names what is missing.

/** The element under root that sel finds (root.querySelector(sel)): of the tag's own type where sel is a tag name. */
export function part<K extends keyof HTMLElementTagNameMap>(root: ParentNode, sel: K): HTMLElementTagNameMap[K];
export function part<E extends Element = HTMLElement>(root: ParentNode, sel: string): E;
export function part(root: ParentNode, sel: string): Element {
  const el = root.querySelector(sel);
  if (!el) throw new Error(`There is no ${sel} here.`);
  return el;
}

/** The page's element with that id. */
export function byId<E extends HTMLElement = HTMLElement>(id: string): E {
  const el = document.getElementById(id);
  if (!el) throw new Error(`The page has no #${id}.`);
  return el as E;
}

/** A canvas's 2D drawing context: the browser gives none where it is out of memory for one. */
export function ctx2d(canvas: HTMLCanvasElement, settings?: CanvasRenderingContext2DSettings): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', settings);
  if (!ctx) throw new Error('The browser gave no 2D drawing context for a canvas.');
  return ctx;
}
