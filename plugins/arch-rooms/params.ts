// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Properties of rooms, and the columns of their schedules.
import { ro, levelP, lenP, textP, levelName } from '../../src/model/params.js';
import type { FieldDef, Param } from '../../src/plugin/model.js';

export const ROOM_INSTANCE: Param[] = [
  ro('level', 'Storey', 'Placement', (e, c) => levelName(c, e.levelId)),
  levelP('upperLevel', 'Upper Limit', 'Placement', { none: '(Storey above)' }),
  lenP('limitOffset', 'Limit Offset', 'Placement', { get: (e, c) => e.limitOffset ?? (c.regen.get(e.id)?.height || 0) }),
  ro('area', 'Area', 'Dimensions', (e, c) => c.regen.get(e.id)?.area, 'area'),
  ro('perimeter', 'Perimeter', 'Dimensions', (e, c) => c.regen.get(e.id)?.perimeter, 'len'),
  ro('heightU', 'Room Height', 'Dimensions', (e, c) => c.regen.get(e.id)?.height, 'len'),
  ro('volume', 'Volume', 'Dimensions', (e, c) => c.regen.get(e.id)?.volume, 'vol'),
  textP('number', 'Number'), textP('name', 'Name'), textP('comments', 'Comments'),
  textP('occupancy', 'Occupancy'), textP('department', 'Department'),
  textP('floorFinish', 'Floor Finish'), textP('wallFinish', 'Wall Finish'), textP('ceilingFinish', 'Ceiling Finish'),
];

// What rooms bring to the columns schedules, view filters and Colour Fill can use (the rest of a
// room's columns are the core's).
const textF = (key: string, label: string): FieldDef => ({ label, get: (e) => e[key] || '', edit: key });
export const ROOM_FIELDS: Record<string, FieldDef> = {
  floorFinish: textF('floorFinish', 'Floor Finish'),
  department: textF('department', 'Department'),
  occupancy: textF('occupancy', 'Occupancy'),
  wallFinish: textF('wallFinish', 'Wall Finish'),
  ceilingFinish: textF('ceilingFinish', 'Ceiling Finish'),
};
