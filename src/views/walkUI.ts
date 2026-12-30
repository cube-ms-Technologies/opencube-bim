// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Walk's UI hooks: its Settings section and its entry in a plan's right-click menu, registered
// through the same contribution points plugins use. Its commands are in src/ui/commands.js; the
// walk itself is src/views/walk.js.
import { app } from '../ctx.js';
import { keyNow } from '../ui/controls.js';
import { settingsSections, contextMenus } from '../kernel/api.js';
import { PEOPLE, DEFAULT_PERSON, personOf, personThumb, thirdPersonOffered } from './people.js';
import { branding } from '../ui/brand.js';
import type { SettingsRowHelpers } from '../plugin-api/panels.js';
import type { ContextMenuItem } from '../plugin-api/declared.js';
import type { ViewRec } from '../model/doc.js';
import type { Walk } from './walk.js';

/** The right-click menu's context as Walk from Here reads it: the view clicked (a plan's controller) and the click. */
interface MenuCtx {
  view?: { kind: string; view?: ViewRec; over?: HTMLElement; toModel?(sx: number, sy: number): number[] } | null;
  event: MouseEvent;
}

// the walk going on, if any (it sits on its 3D view)
const walkingNow = (): Walk | null => ([...(app.ui?.controllers?.values?.() || [])].find((c) => c.walk)?.walk as Walk | null | undefined) || null;

// Settings > Walk: who you walk as in third person (only the one chosen is ever downloaded), the
// minimap, two-point perspective.
function settingsRows({ sw, div, esc, refresh }: SettingsRowHelpers): (Node | string)[] {
  const who = personOf(app.prefs.walkPerson || DEFAULT_PERSON).id;
  const pick = div('lp-people');
  for (const p of PEOPLE) {
    const b = Object.assign(document.createElement('button'), { className: `lp-person${p.id === who ? ' on' : ''}`, title: `Walk as ${p.name}` });
    b.setAttribute('aria-pressed', String(p.id === who));
    b.innerHTML = `<img src="${personThumb(p.id)}" alt="" loading="lazy" width="80" height="100"><span>${esc(p.name)}</span>`;
    b.onclick = () => { app.prefs.walkPerson = p.id; walkingNow()?.setPerson(p.id); refresh(); };
    pick.append(b);
  }
  return [
    // (who you walk as: only where the edition has the people, src/views/people.js)
    ...(!thirdPersonOffered() ? [] : [div('lp-note lp-people-note', `Who you walk as in third person${branding().maker ? `, with the ${branding().maker} logo on their back` : ''}. Only the one you choose is downloaded, when you first walk in third person.`),
    pick]),
    sw('Minimap', app.prefs.walkMinimap !== false, (v) => { app.prefs.walkMinimap = v; walkingNow()?.setMap(v); }, 'The plan of your storey in the corner while you walk; click it to go there (M)'),
    sw('Two-point perspective', !!app.prefs.walkTwoPoint, (v) => { app.prefs.walkTwoPoint = v; walkingNow()?.setTwoPoint(v); }, 'Keep walls and columns vertical; looking up or down shifts the picture (P)'),
  ];
}

// The right-click menu in a plan: start walking here (or take the walker here), facing up the plan.
function walkFromHere({ view: v, event: e }: MenuCtx): ContextMenuItem[] | null {
  if (v?.kind !== 'plan' || !v.view?.levelId || !v.toModel) return null;
  const r = v.over?.getBoundingClientRect?.();
  if (!r) return null;
  const p = v.toModel(e.clientX - r.left, e.clientY - r.top), levelId = v.view.levelId;
  return ['-', { label: 'Walk from Here', key: keyNow('WK'), run: () => app.commands.run('walkFrom', { p, levelId, yaw: Math.PI / 2 }) }];
}

settingsSections.add({ key: 'walk', title: 'Walk', order: 100, rows: settingsRows });
contextMenus.add(walkFromHere);
