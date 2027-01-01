// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What there is to say of the open project, for the viewer's About this project: only what it says of itself, and how
// much there is of it.
import { app } from '../../ctx.js';
import type { Doc } from '../../model/doc.js';

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
// (a new project's details are named after themselves until someone fills them in)
const EMPTY = /^(project|client|building) (number|name|address|status)$/i;

/** What the project is called ('' where it has no name). */
export const projectName = (doc: Doc): string => (doc.info as { name?: string }).name || '';

export function projectFacts(): [label: string, value: string][] {
  const { info, c } = app.doc;
  const said = ([['Name', 'name'], ['Number', 'number'], ['Client', 'client'], ['Address', 'address'], ['Status', 'status'], ['Author', 'author']] as const)
    .map(([label, key]): [string, string] => [label, String((info as Record<string, unknown>)[key] ?? '').trim()])
    .filter(([, value]) => value && !EMPTY.test(value));
  const levels = app.doc.levels().filter((l) => l.story !== false).length; // (the roof's among them)
  return [...said, ['Levels', String(levels)], ['Holds', `${count(c.elements.size, 'element')}, ${count(c.views.size, 'view')}`]];
}
