// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Schedules as actions (src/kernel/actions.js): a new schedule, its settings, a cell's formatting.
// New Schedule, Schedule Settings, Table Style and the cell menu run them.
import { categories, objectRuntime } from '../../src/kernel/api.js';
import { uniqueName, scheduleView, catLabel } from '../../src/plugin/model.js';
import { formatCell } from './tableStyleUI.js';
                                                                                                  
                                                         

/** What Schedule Settings is given: the schedule, and the settings to change. */
                                 
                   
                    
                                                            
                                           
                          
                    
                   
                             
 
/** What Format a Schedule Cell is given: the cell, and its settings (null clears one). */
                                                                                                                   

const scheduleOf = (doc     , id        )          => { const v = doc.view(id); if (v?.kind !== 'schedule') throw new Error(`There is no schedule '${id}'.`); return v; };
const firstSchedule = ({ doc }               ) => ({ schedule: [...doc.c.views.values()].find((v) => v.kind === 'schedule')?.id || '' });

export const NEW_SCHEDULE                                                 = {
  title: 'New Schedule',
  description: 'A schedule of a class (cat: one that can be scheduled, or a class custom objects are made in), with that class\'s usual fields, named after it. The result: the new view\'s id.',
  input: { type: 'object', additionalProperties: false, required: ['cat'], properties: { cat: { type: 'string' } } },
  example: () => ({ cat: 'wall' }),
  run: ({ cat }, { doc }) => {
    if (!categories.has(cat) && !(objectRuntime()?.classes?.() || []).includes(cat)) throw new Error(`There is no class '${cat}' to schedule.`);
    const used = new Set([...doc.c.views.values()].map((x) => x.name));
    let v          ;
    doc.run('New Schedule', () => { v = doc.add('views', scheduleView(doc, cat, uniqueName(`${catLabel(cat, false)} Schedule`, used))); });
    return { viewId: v.id };
  },
};

const RULE             = { type: 'object', required: ['key'], properties: { key: { type: 'string' }, op: { type: 'string' }, value: {} } };
export const SET_SCHEDULE_SETTINGS                                                         = {
  title: 'Schedule Settings',
  description: 'A schedule\'s settings, those given: its fields (columns, in order; at least one), filters ({ key, op, value }), sorting ({ key, desc }), grouping (groupBy: a field, or null), whether each element has its row (itemize), totals, and its table style (text, columns, lines and fills on screen, printed and in PDF and DXF).',
  input: {
    type: 'object', additionalProperties: false, required: ['schedule'],
    properties: { schedule: { type: 'string' }, fields: { type: 'array', minItems: 1, items: { type: 'string' } }, filters: { type: 'array', items: RULE }, sort: { type: 'array', items: { type: 'object', required: ['key'], properties: { key: { type: 'string' }, desc: { type: 'boolean' } } } }, groupBy: { type: ['string', 'null'] }, itemize: { type: 'boolean' }, totals: { type: 'boolean' }, tableStyle: { type: ['object', 'null'] } },
  },
  example: (ctx) => { const s = firstSchedule(ctx); const v = ctx.doc.view(s.schedule); return { ...s, totals: v?.totals !== false }; },
  run: ({ schedule, ...patch }, { doc }) => {
    scheduleOf(doc, schedule);
    doc.run('Schedule Settings', () => doc.patch('views', schedule, structuredClone(patch)));
    return { schedule };
  },
};

export const FORMAT_CELL                                                   = {
  title: 'Format a Schedule Cell',
  description: 'One cell\'s formatting in a schedule (by its row\'s id and its column\'s field): bold, italic, align, fill, color; null clears a setting.',
  input: {
    type: 'object', additionalProperties: false, required: ['schedule', 'row', 'column', 'format'],
    properties: { schedule: { type: 'string' }, row: { type: 'string' }, column: { type: 'string' }, format: { type: 'object', properties: { bold: { type: ['boolean', 'null'] }, italic: { type: ['boolean', 'null'] }, align: { type: ['string', 'null'] }, fill: { type: ['string', 'null'] }, color: { type: ['string', 'null'] } } } },
  },
  example: (ctx) => ({ ...firstSchedule(ctx), row: 'r1', column: 'mark', format: { bold: null } }),
  run: ({ schedule, row, column, format }, { doc }) => {
    scheduleOf(doc, schedule);
    const patch = Object.fromEntries(Object.entries(format).map(([k, v]) => [k, v === null ? undefined : v]));
    doc.run('Format Cell', () => formatCell(doc, schedule, row, column, patch));
    return { schedule };
  },
};
