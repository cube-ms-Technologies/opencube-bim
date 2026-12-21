# Your first plugin

This walks through a working plugin step by step: `plugins/example-kiosks/`, which adds kiosks,
square booths placed at a point on a storey, with an optional canopy. You write each of its files,
see it in the app, and run its test. `docs/PLUGINS.md` is the reference for every point a plugin can
add to; this page uses the ones most plugins need, and names the reference's section for the rest.

The code below is the example plugin itself, in order: put together, the blocks of each file are that
file (`tests/plugin_tutorial.mjs` checks it), so what you build here is what the example's own test
starts and uses.

You need Node 22.18 or later and Python 3, as for the app (`CONTRIBUTING.md`, Running the app). A
plugin is TypeScript, like the app, and nothing is compiled: Node and the browser run it with its
types stripped.

## 1. The folder and its description

A plugin is a folder of its own under `plugins/`, named by its id. Its `plugin.json` says what it is
and what it needs (`types/plugin.schema.json` gives its shape): the version of the records it writes
(`schemaVersion`), the plugins that must be loaded first (`requires`), and those it uses where they
are loaded (`optional`). Kiosks need no other plugin, and add a schedule where `schedules` is loaded.
A plugin whose id starts with `example-` is an example, which no edition loads.

```json file=plugins/example-kiosks/plugin.json
{
  "id": "example-kiosks",
  "version": "1.0.0",
  "schemaVersion": 1,
  "requires": [],
  "optional": [
    "schedules"
  ],
  "description": "An example for plugin authors, in no edition: kiosks, a class of element with its properties, type, geometry, plan drawing, schedule, IFC, tool and actions."
}
```

Each source file starts with two lines that give its licence and copyright, as the files below do
(`CONTRIBUTING.md`, Licence). `node tools/licence-headers.mjs --write` adds them to a new file.

## 2. What a project needs first: a material and a type

A kiosk has a type (Standard), and the type has a material. A new project gets both from what the
plugin adds to the catalog (step 6). A project made before the plugin was loaded has neither, so the
plugin also has a function that adds them, which its tool and its action call before they add a kiosk.

```ts file=plugins/example-kiosks/catalog.ts
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What a project needs before it can have kiosks: their material and their type. A new project
// gets them from catalog.register (index.ts); a project made before this plugin was loaded has
// neither, and gets them from ensureKiosks the first time a kiosk is added to it.
import type { declared } from '../../src/plugin-api/index.js';
```

The material, the type and which type is the default, as plain records. A type's fields are the
class's own: `h` (its height), `roofed` (whether it has a canopy) and `mat` (its material).

```ts file=plugins/example-kiosks/catalog.ts
export const KIOSK_MATERIALS = [{ id: 'm-kiosk', name: 'Kiosk Panel', cls: 'Metal', color: '#3366aa' }];
export const KIOSK_TYPES = [{ id: 'kt-std', cat: 'kiosk', family: 'Kiosk', name: 'Standard', h: 2600, roofed: true, mat: 'm-kiosk' }];
export const KIOSK_DEFAULTS = { kiosk: 'kt-std' };
```

`ensureKiosks` adds what is missing inside the caller's transaction, so that it is part of the same
undo step (`docs/COLLABORATION.md` says why every change goes through one).

```ts file=plugins/example-kiosks/catalog.ts
/**
 * Adds the kiosks' material, type and default type where the project lacks them, inside the
 * caller's transaction (so they are part of the same undo step). Returns whether it added anything.
 */
export function ensureKiosks(doc: declared.Doc) {
  let added = false;
  for (const m of KIOSK_MATERIALS) if (!doc.c.materials.has(m.id)) { doc.add('materials', { ...m }); added = true; }
  for (const t of KIOSK_TYPES) if (!doc.c.types.has(t.id)) { doc.add('types', { ...t }); added = true; }
  if (!doc.settings.defaults?.kiosk) { doc.patch('meta', 'settings', { defaults: { ...KIOSK_DEFAULTS, ...(doc.settings.defaults || {}) } }); added = true; }
  return added;
}
```

## 3. What a kiosk looks like: geometry, 3D, plans and IFC

Everything a kiosk looks like is worked out from its record and its type, never stored. The core asks
the plugin for each through a point the plugin registers in step 6: the geometry, the 3D parts, the
plan drawing and the IFC entity. A plugin imports only what the plugin API offers (`docs/PLUGINS.md`,
What a plugin imports; `docs/PLUGIN-API.md` lists every name): here the 2D geometry of
`src/core/geom.js`, and `src/plugin/geometry.js` and `src/plugin/views.js`.

```ts file=plugins/example-kiosks/kiosk.ts
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A kiosk: a square booth standing at a point on a storey, turned by `rot`, with an optional canopy
// that overhangs it. Its record is { cat: 'kiosk', typeId, levelId, p: [x, y], rot, offset, side };
// its type says how tall it is (h), whether it has a canopy (roofed) and its material (mat).
//
// Everything here is worked out from the record and its type, never stored: the geometry
// (regen.register), the 3D parts (solids.register), the plan drawing (planDisplay.register) and the
// IFC entity (ifc.export.element). It imports from the plugin API only (docs/PLUGIN-API.md).
import * as G from '../../src/core/geom.js';
import { partsFor, prism, sig } from '../../src/plugin/geometry.js';
import { BLACK } from '../../src/plugin/views.js';
import type { BBox, Vec2 } from '../../src/core/geom.js';
import type { declared } from '../../src/plugin-api/index.js';
```

The sizes a kiosk takes where its record or type gives none, what its geometry holds, and the square
every outline is made from.

```ts file=plugins/example-kiosks/kiosk.ts
type ElementRecord = declared.ElementRecord;

export const SIDE = 2000;      // a kiosk's side where its record gives none (mm)
export const HEIGHT = 2600;    // its height where its type gives none (mm)
const CANOPY = 300;            // how far a canopy overhangs each side (mm)
const CANOPY_DEPTH = 150;      // how thick the canopy is (mm)

/** What kioskGeometry works out for one kiosk: where it stands, its side, bottom and top, its outline and its canopy's (in plan), its material. */
export interface KioskGeo { p: Vec2; side: number; z0: number; z1: number; outline: Vec2[]; canopy: Vec2[] | null; mat: string; bbox: BBox; sig: string }

/** The square of half-side s about a point, turned by a rotation. */
export const square = (p: Vec2, rot: number, s: number): Vec2[] => [[-s, -s], [s, -s], [s, s], [-s, s]].map((q) => G.add(G.rotate(q, rot), p));
```

The geometry: where it stands, its bottom and top (its storey's elevation and its offset), its outline
and its canopy's, and a signature (`sig`) of what it depends on, so that nothing is worked out again
while it stays the same. It returns null where it cannot be made: another person may have deleted
the type or the storey at the same moment, and that is not an error (`docs/PLUGINS.md`, Geometry).

```ts file=plugins/example-kiosks/kiosk.ts
/**
 * The geometry of one kiosk, or null where it cannot be made: a type or a storey that is gone (a
 * concurrent edit can delete either) is not an error.
 */
export function kioskGeometry(regen: declared.Regen, el: ElementRecord): KioskGeo | null {
  const type = regen.doc.type(el.typeId);
  if (!type || !el.levelId || !regen.doc.el(el.levelId) || !Array.isArray(el.p)) return null;
  const p: Vec2 = [el.p[0], el.p[1]];
  const side = (el.side as number | undefined) ?? SIDE; // (side is a size here: other classes keep a word in it)
  const z0 = regen.elev(el.levelId) + (el.offset || 0);
  const z1 = z0 + (type.h ?? HEIGHT);
  const outline = square(p, el.rot || 0, side / 2);
  const canopy = type.roofed ? square(p, el.rot || 0, side / 2 + CANOPY) : null;
  const mat: string = type.mat || 'm-kiosk';
  return { p, side, z0, z1, outline, canopy, mat, bbox: G.bbox(canopy || outline), sig: sig([outline, canopy, z0, z1, mat]) };
}
```

Its 3D parts: one prism for the booth, and one for the canopy where the type has one
(`docs/PLUGINS.md`, Geometry).

```ts file=plugins/example-kiosks/kiosk.ts
/** Its 3D parts: the booth, and the canopy over it where its type has one. */
export function kioskParts(_el: ElementRecord, geo: KioskGeo | null) {
  if (!geo) return [];
  if (!geo.canopy) return [prism(geo.mat, geo.outline, [], geo.z0, geo.z1)];
  const top = geo.z1 - CANOPY_DEPTH;
  return [prism(geo.mat, geo.outline, [], geo.z0, top), prism(geo.mat, geo.canopy, [], top, geo.z1)];
}
```

How it draws in a plan: the booth as cut, the canopy above the cut dashed, and a point at its middle
to snap to. A plan keeps what each element drew until the element, its geometry or the view changes
(`docs/PLUGINS.md`, Plan, section and elevation graphics).

```ts file=plugins/example-kiosks/kiosk.ts
/**
 * How kiosks draw in plans: one element at a time, so a plan view keeps what a kiosk drew until the
 * kiosk, its geometry or the view changes. The booth is cut by the plan; its canopy is above the
 * cut and is dashed. The point at its middle is one to snap to.
 */
export const kioskPlan = {
  order: 120,
  elements: [{
    cats: ['kiosk'],
    draw(ctx: { R: { cut: number; depth: number }; push(item: object): void; pt(p: Vec2, kind: string, id: string): void }, el: ElementRecord, geo: KioskGeo | null) {
      if (!geo || geo.z0 > ctx.R.cut || geo.z1 < ctx.R.depth) return;
      ctx.push({ id: el.id, cat: 'kiosk', t: 'poly', pts: geo.outline, stroke: BLACK, w: 'cut', z: 48, pick: 'area' });
      if (geo.canopy) ctx.push({ id: el.id, cat: 'kiosk', t: 'poly', pts: geo.canopy, stroke: BLACK, w: 'thin', dash: 'hidden', z: 48, pick: 'none' });
      ctx.pt(geo.p, 'center', el.id);
    },
  }],
} satisfies declared.PlanPass;
```

How it is written to IFC: an `IfcBuildingElementProxy` whose body is its 3D parts. The IFC writer
(`plugins/io-ifc-export`) finds its storey and placement, and adds its material and its place in the
storey once the entity is returned (`docs/PLUGINS.md`, IFC). The interfaces say what of the writer a
kiosk uses.

```ts file=plugins/example-kiosks/kiosk.ts
// What the IFC writer (plugins/io-ifc-export) hands each element's writer, as far as kiosks use it:
// an entity it has added is its number in the file (ref).
interface IfcRef { ref: number }
interface IfcStorey { ent: IfcRef; pl: IfcRef; elev: number; contained: IfcRef[] }
interface IfcWriter {
  S: { add(type: string, ...args: unknown[]): IfcRef };
  oh: IfcRef;
  pgid(el: ElementRecord): string;
  pds(reps: IfcRef[]): IfcRef;
  tessBody(parts: readonly declared.Part[] | null, st: IfcStorey): IfcRef | null;
  count(cls: string): void;
  identity(obj: IfcRef, el: ElementRecord, cat: string): void;
}

/**
 * One kiosk in an IFC file: an IfcBuildingElementProxy whose body is its 3D parts. The writer finds
 * its storey (st) and placement (pl), and fills in its material and its place in the storey once it
 * is returned.
 */
export function kioskIfc(ifc: IfcWriter, el: ElementRecord, geo: KioskGeo, { st, pl, name }: { st: IfcStorey; pl: IfcRef; name: string }): IfcRef {
  const body = ifc.tessBody(partsFor(el, geo, 'medium'), st);
  const ent = ifc.S.add('IFCBUILDINGELEMENTPROXY', ifc.pgid(el), ifc.oh, name, null, name, pl, body ? ifc.pds([body]) : null, el.mark || null, null);
  ifc.count('IfcBuildingElementProxy');
  ifc.identity(ent, el, 'Kiosk');
  return ent;
}
```

## 4. The tool that places one

Place Kiosk adds a kiosk at each click. It is built on `PointTool`, the plugin API's base for tools
that place at a point: it shows the footprint under the pointer, turns it 90 degrees on Space, and
adds what `create()` returns, one transaction for each click (`docs/PLUGINS.md`, Commands, ribbon,
shortcuts, tools).

```ts file=plugins/example-kiosks/tool.ts
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Place Kiosk: a kiosk at each click, in a plan or on the storey of a 3D view; Space turns it 90°.
// PointTool (the plugin API's base for tools that place at a point) shows the footprint under the
// pointer and adds what create() returns, one transaction for each click.
import { app } from '../../src/plugin.js';
import { PointTool } from '../../src/plugin/tools.js';
import { ensureKiosks } from './catalog.js';
import { SIDE, square } from './kiosk.js';
import type { PointLike, Vec2 } from '../../src/core/geom.js';
import type { ViewController } from '../../src/plugin/tools.js';
```

```ts file=plugins/example-kiosks/tool.ts
export class KioskTool extends PointTool {
  constructor() { super('kiosk', 'Kiosk'); }

  /** The outline drawn under the pointer. */
  footprint(p: Vec2) { return square(p, this.rot, SIDE / 2); }

  /** The record a click at p adds, or null where the view has no storey to place on. */
  props(p: PointLike, v: ViewController) {
    const levelId = this.levelOf(v);
    return levelId ? { cat: 'kiosk', typeId: this.type?.id ?? 'kt-std', levelId, p, rot: this.rot } : null;
  }

  /** A click: the kiosk, and its type where the project has none yet, in one undo step. */
  create(p: PointLike, v: ViewController) {
    const el = this.props(p, v);
    if (!el || !app.doc) return null;
    ensureKiosks(app.doc);
    return app.doc.addEl(el);
  }
}
```

## 5. Actions: what runs without the interface

An action is what a script, a test or another plugin can do with kiosks without the interface. Its
input is checked against its JSON Schema before it runs, it returns plain data, and one that edits does
so in one transaction (`docs/PLUGINS.md`, Actions).

```ts file=plugins/example-kiosks/actions.ts
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The kiosks' actions: what a script, a test or another plugin can do with kiosks without the
// interface (docs/PLUGINS.md, Actions). Each input is checked against its schema before the action
// runs; each returns plain data, and the one that edits does so in one transaction, one undo step.
import { ensureKiosks } from './catalog.js';
import type { declared } from '../../src/plugin-api/index.js';
```

`kiosks.add` adds a kiosk on a storey at a point. It refuses a storey that is not there with a
message a person can read, and adds the type first where the project has none.

```ts file=plugins/example-kiosks/actions.ts
interface AddInput { storey: string; x: number; y: number; side?: number; rotation?: number }

const add: declared.ActionDef<AddInput, { id: string }> = {
  title: 'Add Kiosk',
  description: 'Adds a kiosk on a storey at a point (mm), of a side and turned by an angle (degrees).',
  input: {
    type: 'object', required: ['storey', 'x', 'y'], additionalProperties: false,
    properties: {
      storey: { type: 'string', minLength: 1 },
      x: { type: 'number' },
      y: { type: 'number' },
      side: { type: 'number', minimum: 500, maximum: 20000 },
      rotation: { type: 'number', minimum: -360, maximum: 360 },
    },
  },
  example: (ctx) => ({ storey: ctx.doc.levels()[0]?.id ?? '', x: 0, y: 0, side: 2400 }),
  run(input, { doc }) {
    if (doc.el(input.storey)?.cat !== 'level') throw new Error(`There is no storey '${input.storey}'.`);
    let id = '';
    doc.run('Add Kiosk', () => {
      ensureKiosks(doc);
      id = doc.addEl({
        cat: 'kiosk', typeId: doc.defaultType('kiosk')?.id ?? 'kt-std', levelId: input.storey, p: [input.x, input.y],
        rot: ((input.rotation || 0) * Math.PI) / 180, ...(input.side ? { side: input.side } : {}),
      }).id;
    });
    return { id };
  },
};
```

`kiosks.count` counts them, and the plugin offers both under their ids.

```ts file=plugins/example-kiosks/actions.ts
const count: declared.ActionDef<{ storey?: string }, { n: number }> = {
  title: 'Count Kiosks',
  description: 'How many kiosks the project has, on one storey or on all of them.',
  input: { type: 'object', additionalProperties: false, properties: { storey: { type: 'string' } } },
  example: () => ({}),
  run: (input, { doc }) => ({ n: doc.byCat('kiosk').filter((k: declared.ElementRecord) => !input.storey || k.levelId === input.storey).length }),
};

export const KIOSK_ACTIONS = { 'kiosks.add': add, 'kiosks.count': count };
```

## 6. Switching it on: `index.ts`

`index.ts` exports the plugin: its id and version, as `plugin.json` says them, and `activate(api)`,
which registers everything the plugin brings through `api`. Everything registered through `api` is
taken out again when the plugin is unloaded, so there is nothing to clean up by hand
(`docs/PLUGINS.md`, A plugin).

```ts file=plugins/example-kiosks/index.ts
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// An example plugin for plugin authors: kiosks, a class of element with everything an element of a
// plugin usually has. It is in no edition, so the app does not load it; README.md says how to try
// it, and its test (tests/kiosks.mjs) starts it, uses each thing it brings and unloads it.
//
//   kiosk.ts     its geometry, 3D parts, plan drawing and IFC entity, worked out from the record
//   catalog.ts   the material and type a project needs before it can have kiosks
//   tool.ts      Place Kiosk, the tool its command starts
//   actions.ts   kiosks.add and kiosks.count, which run without the interface
//
// It imports from the plugin API only (src/plugin.ts, src/plugin/, the helpers of src/core/ that hold
// no state, and the types of src/plugin-api/: docs/PLUGIN-API.md), so it keeps working as the rest
// of the core changes.
import { app } from '../../src/plugin.js';
import { angleP, lenP, raiseField, tLen, TYPE_IDENT } from '../../src/plugin/model.js';
import { KIOSK_ACTIONS } from './actions.js';
import { KIOSK_DEFAULTS, KIOSK_MATERIALS, KIOSK_TYPES } from './catalog.js';
import { kioskGeometry, kioskIfc, kioskParts, kioskPlan, SIDE } from './kiosk.js';
import { KioskTool } from './tool.js';
import type { Plugin, declared } from '../../src/plugin-api/index.js';
```

A type's `roofed` is a field the core does not know. TypeScript adds it to the record types in the
module that declares them (`docs/PLUGINS.md`, Types).

```ts file=plugins/example-kiosks/index.ts
// The fields this plugin's records have that the core does not type (src/model/fields.ts)
declare module '../../src/model/fields.js' {
  interface TypeFields {
    roofed?: boolean;
  }
}
```

A small helper for the text properties below.

```ts file=plugins/example-kiosks/index.ts
type ElementRecord = declared.ElementRecord;
const text = (key: string, label: string) => ({ key, label, group: 'Identification', kind: 'text', get: (e: ElementRecord) => e[key] ?? '', set: (v: unknown) => ({ [key]: v }) });
```

The class: its name in Graphic Settings, that its elements have types, how the core moves them (by
their point, turned by `rot`) and that they rise by their offset (`docs/PLUGINS.md`, Classes of
element).

```ts file=plugins/example-kiosks/index.ts
export default {
  id: 'example-kiosks',
  version: '1.0.0',
  schemaVersion: 1,
  requires: [],
  optional: ['schedules'],
  activate(api) {
    // the class: where Graphic Settings lists it, that its elements have types, how the core moves
    // them (by their point p, turned by rot) and that they rise by their offset
    api.categories.register('kiosk', { label: 'Kiosks', one: 'Kiosk', group: 'model', ifc: 'IfcBuildingElementProxy', typed: true, icon: 'furniture', moves: 'point' });
    api.ops.raise('kiosk', raiseField('offset'));
```

Its Properties, its Type Settings and the column its schedules can have (`docs/PLUGINS.md`, Properties
and schedule columns).

```ts file=plugins/example-kiosks/index.ts
    // its Properties, its Type Settings and the column its schedules can have
    api.params.register('kiosk', {
      instance: [
        { key: 'levelId', label: 'Storey', group: 'Placement', kind: 'level', get: (e: ElementRecord) => e.levelId ?? null, set: (v: unknown) => (v ? { levelId: v } : null) },
        lenP('offset', 'Offset', 'Placement'),
        angleP('rot', 'Rotation', 'Placement'),
        { key: 'side', label: 'Side', group: 'Dimensions', kind: 'len', get: (e: ElementRecord) => e.side ?? SIDE, set: (v: unknown) => (Number.isFinite(Number(v)) && Number(v) >= 500 ? { side: Number(v) } : null) },
        text('mark', 'Mark'),
        text('comments', 'Comments'),
      ],
      type: () => [
        tLen('h', 'Height', 'Dimensions', { min: 1 }),
        { key: 'roofed', label: 'Canopy', group: 'Construction', kind: 'bool', get: (t: declared.TypeRecord) => !!t.roofed, set: (v: unknown) => ({ roofed: !!v }) },
        ...TYPE_IDENT,
      ],
      fields: { kioskSide: { label: 'Side', kind: 'len', get: (e: ElementRecord) => e.side ?? SIDE } },
    });
```

What a new project starts with: the material, type and default of step 2 (`docs/PLUGINS.md`, What a
new project starts with).

```ts file=plugins/example-kiosks/index.ts
    // what a new project starts with
    api.catalog.register({ materials: KIOSK_MATERIALS, types: KIOSK_TYPES, defaults: KIOSK_DEFAULTS });
```

The functions of step 3, each at its point.

```ts file=plugins/example-kiosks/index.ts
    // geometry, 3D, plans and IFC (kiosk.ts)
    api.regen.register('kiosk', { geometry: kioskGeometry });
    api.solids.register('kiosk', kioskParts, { cut: true, meshPick: true });
    api.planDisplay.register('kiosk', kioskPlan);
    api.ifc.export.element('kiosk', kioskIfc);
```

`schedules` is optional: the plugin asks whether it is loaded, and only then relies on it.

```ts file=plugins/example-kiosks/index.ts
    // a schedule of kiosks, where schedules are loaded (an optional plugin: ask, then rely on it)
    if (api.has('schedules')) api.schedules.register('kiosk', { fields: ['mark', 'type', 'level', 'kioskSide', 'count'], available: ['mark', 'type', 'level', 'kioskSide', 'comments', 'count'] });
```

The tool of step 4, the command that starts it (`KI`, or the button) and its button on the
Architecture tab.

```ts file=plugins/example-kiosks/index.ts
    // the tool, the command that starts it, and its button on the Architecture tab
    api.tools.register('kiosk', { create: () => new KioskTool(), creates: 'kiosk' });
    api.commands.register('kiosk', { label: 'Kiosk', icon: 'furniture', keys: ['KI'], creates: 'kiosk', run: () => app.ui?.startTool('kiosk') });
    api.ribbon.addPanel('architecture', ['Kiosks', ['kiosk']]);
```

And the actions of step 5, under their ids.

```ts file=plugins/example-kiosks/index.ts
    // what scripts, tests and other plugins can do with kiosks (actions.ts)
    for (const [id, def] of Object.entries(KIOSK_ACTIONS)) api.actions.register(id, def);
  },
} satisfies Plugin;
```

## 7. Trying it in the app

No edition lists an example, so the app does not load it. To try it, add `"example-kiosks"` to the
`plugins` list of `editions/open.json` on your machine (leave that change out of a pull request),
serve the app and open it:

```bash
python3 serve.py
```

Open a plan, type `KI` and press Enter (or use Architecture > Kiosks > Kiosk), and click where a
kiosk goes. Select one to see its Properties; Type Settings has its Canopy.

## 8. Testing it

First take `"example-kiosks"` out of the `plugins` list of `editions/open.json` again, if you added it in
step 7: the tests check that no edition loads the example, and its own test and others fail while one does.

`plugins/example-kiosks/tests/kiosks.mjs` starts the plugin as an edition would, uses each thing it
brings (the class and its properties, both actions, the geometry, the plan drawing, the schedule, the
IFC file and the tool) and checks that unloading it leaves every point as it was. Run it on its own,
or with all the tests:

```bash
node plugins/example-kiosks/tests/kiosks.mjs
```

```bash
node tools/run-tests.mjs
```

`docs/PLUGINS.md` (Checking a plugin) says what else is checked of every plugin.

## Where to go next

- `docs/PLUGINS.md`: every contribution point, editions, and the rules a plugin keeps.
- `docs/PLUGIN-API.md`: every name a plugin may import, which part of the plugin API it is in, and
  what this example uses of each.
- `docs/COLLABORATION.md`: what a plugin does so that several people can edit one project at once.
