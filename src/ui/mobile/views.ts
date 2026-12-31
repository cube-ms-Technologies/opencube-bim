// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The viewer's Views: every view of the project that can be looked at on a small screen, by kind. (A schedule is a wide
// table to work in: it is left to the editor.)
import { app } from '../../ctx.js';
import { viewKinds } from '../../kernel/api.js';
import { explorerCompare, explorerKinds, explorerLabel } from '../explorerKinds.js';
import { icon } from '../icons.js';
import { viewIcon } from '../shell.js';
import { h } from '../widgets.js';
import { tickIcon } from './icons.js';
import { openSheet } from './sheet.js';
import { currentView, showView, useTool } from './stage.js';
import type { LevelRec, ViewRec } from '../../model/doc.js';
import type { MobileTool } from './types.js';

const FIND_FROM = 13; // (views: fewer are seen at a glance)
const PLANS: [title: string, sub: string][] = [
  ['Floor plans', 'floor'], ['Ceiling plans', 'ceiling'], ['Structural plans', 'structural'], ['Site plans', 'site'],
  ['Mechanical plans', 'mechanical'], ['Plumbing plans', 'plumbing'], ['Electrical plans', 'electrical'],
];
/** A kind of view, by its name in the list, and its views. */
type Group = [title: string, views: { view: ViewRec; name: string }[]];

/** The project's views, by kind: each kind's name and its views, as they are listed. */
export function viewGroups(): Group[] {
  const doc = app.doc;
  const all = ([...doc.c.views.values()] as ViewRec[]).filter((v) => viewKinds.has(v.kind) && v.kind !== 'schedule');
  const storey = new Map<string, number>(doc.levels().map((l: LevelRec, i: number) => [l.id, i]));
  const byName = (a: ViewRec, b: ViewRec) => a.name.localeCompare(b.name, undefined, { numeric: true });
  const byStorey = (a: ViewRec, b: ViewRec) => (storey.get(a.levelId ?? '') ?? 0) - (storey.get(b.levelId ?? '') ?? 0) || byName(a, b);
  const main = all.filter((v) => !v.callout);
  const named = (list: ViewRec[]) => list.map((view) => ({ view, name: view.name }));
  const groups: Group[] = [
    ['3D views', named(main.filter((v) => v.kind === '3d').sort(byName))],
    ...PLANS.map(([title, sub]): Group => [title, named(main.filter((v) => v.kind === 'plan' && (v.sub || 'floor') === sub).sort(byStorey))]),
    ['Sections', named(main.filter((v) => v.kind === 'section' && !v.elevation).sort(byName))],
    ['Elevations', named(main.filter((v) => v.kind === 'section' && v.elevation).sort(byName))],
    ['Details', named(all.filter((v) => v.callout).sort(byName))],
    ['2D views', named(main.filter((v) => v.kind === 'drafting').sort(byName))],
    ['Legends', named(main.filter((v) => v.kind === 'legend').sort(byName))],
    // (a plugin's kinds with a heading of their own: sheets)
    ...explorerKinds().filter(([kind]) => kind !== 'schedule').map(([kind, def]): Group =>
      [def.explorer.folder, main.filter((v) => v.kind === kind).sort(explorerCompare(def)).map((view) => ({ view, name: explorerLabel(def)(view) }))]),
  ];
  return groups.filter(([, views]) => views.length);
}

export const viewsTool: MobileTool = {
  id: 'views',
  label: 'Views',
  icon: (size) => icon(currentView()?.kind === '3d' ? 'view3d' : 'planview', size),
  fits: () => true,
  start() {
    const sheet = openSheet({ title: 'Views', cls: 'mv-views', veil: true, onClose: () => useTool(null) });
    const groups = viewGroups(), now = currentView()?.id;
    const list = h('div', { class: 'mv-vlist' });
    const draw = (query: string) => {
      const q = query.trim().toLowerCase();
      list.replaceChildren(...groups.flatMap(([title, views]) => {
        const some = q ? views.filter((v) => `${title} ${v.name}`.toLowerCase().includes(q)) : views;
        return some.length ? [h('h3', {}, title), ...some.map(({ view, name }) => h('button', {
          type: 'button', class: `mv-row mv-view${view.id === now ? ' on' : ''}`, 'aria-current': view.id === now ? 'true' : null, 'data-view': view.id,
          onclick: () => { sheet.close(); showView(view.id); },
        }, h('span', { class: 'ic', html: icon(viewIcon(view), 26) }), h('span', { class: 'mv-vname' }, name),
        view.id === now ? h('span', { class: 'ic', html: tickIcon(22) }) : null))] : [];
      }));
      if (!list.childElementCount) list.append(h('p', { class: 'mv-none' }, 'No view has that name.'));
    };
    if (groups.reduce((n, [, views]) => n + views.length, 0) >= FIND_FROM) {
      const find = h('input', {
        type: 'search', class: 'mv-find', placeholder: 'Find a view', 'aria-label': 'Find a view', autocomplete: 'off', enterkeyhint: 'search',
      });
      find.oninput = () => draw(find.value);
      sheet.body.append(find);
    }
    draw('');
    sheet.body.append(list);
    list.querySelector('.on')?.scrollIntoView({ block: 'center' });
    return () => sheet.close();
  },
};
