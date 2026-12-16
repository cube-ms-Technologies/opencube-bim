// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Rooms: placed inside the areas enclosed by walls and room boundary lines, with their area, volume
// and finishes; scheduled, tagged and filled by colour.
import * as G from '../../src/core/geom.js';
import { ro, scheduleView, hasEnds } from '../../src/plugin/model.js';
import { fmtArea, fmtVolume } from '../../src/core/units.js';
import { nameColour } from '../../src/model/colourFill.js';
import { SimpleLineTool } from '../../src/tools/draw.js';
import { ROOM_INSTANCE, ROOM_FIELDS } from './params.js';
import { planRooms } from './plan.js';
import { ifcRooms } from './ifc.js';
import { RoomTool } from './tool.js';
import { readSpace } from './ifcRead.js';
import { shell } from '../../src/plugin/ui.js';
import type { Plugin } from '../../src/plugin-api/index.js';

// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface ElementFields {
    floorFinish?: string;
    ceilingFinish?: string;
    wallFinish?: string;
    department?: string;
    occupancy?: string;
  }
}

export default {
  id: 'arch-rooms',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api) {
    // Colour Fill: what rooms can be coloured by, the ready-made fills, and Rooms by Name, which needs no record
    api.colourFill.subject('room', {
      label: 'Rooms', order: 10,
      fields: ['name', 'number', 'department', 'occupancy', 'level', 'floorFinish', 'wallFinish', 'ceilingFinish', 'comments', 'phaseBuilt', 'area', 'perimeter', 'volume', 'height'],
      presets: [
        ['roomName', 'Rooms by Name', { by: 'name', mode: 'value' }],
        ['roomDept', 'Rooms by Department', { by: 'department', mode: 'value' }],
        ['roomArea', 'Rooms by Area', { by: 'area', mode: 'range', steps: [0, 10e6, 20e6, 50e6, 100e6] }],
      ],
      automatic: { id: 'name', label: 'Rooms by Name (automatic colours)', name: 'Rooms by Name', title: 'Rooms', by: 'name', colour: (el) => nameColour(el.name) },
    });
    api.categories.register('room', {
      order: 80, label: 'Rooms', one: 'Room', group: 'model', ifc: 'IfcSpace', icon: 'room', pickPriority: 7,
      // what a tag of a room reads: its name (larger, and what a double-click on the tag renames), number and area
      tag: (el, g) => ({ anchor: el.p, lines: [el.name || 'Room', el.number || '', g ? fmtArea(g.area) : ''], shape: 'none', bold: true, edit: { field: 'name', name: 'Rename Room' } }),
      // the figures over a room's properties, and what Review Warnings says of one
      metrics: (_el, g) => (g.enclosed ? [['Area', fmtArea(g.area)], ['Volume', fmtVolume(g.volume)]] : { note: 'Not enclosed: the room has no area.' }),
      warnings: (e, g) => (g && !g.enclosed ? [`Room "${e.name} ${e.number}" is not enclosed: close its outline with walls or room boundary lines.`] : []),
      // the Height and Volume columns: what it encloses
      height: (_el, g) => g?.height,
      volume: (_el, g) => g.volume,
    });
    api.categories.register('roomSep', { order: 110, label: 'Room Boundary Lines', one: 'Room Boundary Line', group: 'model', icon: 'roomsep', pickPriority: 3, pickLines: true, moves: 'line' });
    api.params.register('room', { instance: ROOM_INSTANCE, fields: ROOM_FIELDS });
    api.params.register('roomSep', { instance: [ro('length', 'Length', 'Dimensions', (e) => (hasEnds(e) ? G.dist(e.a, e.b) : 0), 'len')] });
    // a new project numbers its rooms from 1 and has a Room Schedule
    api.catalog.register({ marks: { room: 1 }, views: (doc) => [scheduleView(doc, 'room', 'Room Schedule')] });
    api.schedules.register('room', {
      fields: ['number', 'name', 'level', 'area', 'perimeter', 'height', 'volume', 'floorFinish', 'comments'],
      available: ['number', 'name', 'level', 'area', 'perimeter', 'height', 'volume', 'floorFinish', 'department', 'comments', 'count'],
      totals: true,
    });
    // a room takes the outline of the enclosed region its point is in (the core finds the regions of a storey)
    api.regen.register('room', { geometry: (regen, el) => regen.regionGeo(el) });
    api.planDisplay.register('rooms', { order: 50, ...planRooms });
    api.ifc.export.register('rooms', { order: 180, run: ifcRooms });
    api.ifc.import.register('spaces', { order: 60, classes: ['IFCSPACE'], read: (imp, id) => { readSpace(imp, id); return true; } });
    api.commands.register('room', { label: 'Room', icon: 'room', keys: ['RM'], path: 'Architecture > Rooms', creates: 'room', run: () => shell().setTool(new RoomTool()) });
    api.commands.register('roomSep', {
      label: 'Room Boundary Line', icon: 'roomsep', keys: ['RS'], path: 'Architecture > Rooms',
      run: () => shell().setTool(new SimpleLineTool('roomSep', 'Room Boundary Line', { chain: true })),
    });
  },
} satisfies Plugin;
