// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the kernel registers of its own, through the same contribution points the plugins use:
// its classes (storeys, generic and imported geometry, the classes custom objects are made in,
// groups, Clip Zones, Colour Fill legends, view markers), the plan and 3D views, its plan, section
// and IFC passes, the ribbon tabs, the File menu, and the materials and plans a new project starts
// with. src/app.js and the test harness activate it before the edition's plugins.
import { BUILTIN_CATS, BUILTIN_TYPED } from './model/categories.js';
import { Part } from './geometry/solids.js';
import { BUILTIN_INSTANCE, BUILTIN_FIELDS, builtinTypeParams } from './model/params.js';
import { GROUP_INSTANCE } from './model/groups.js';
import { MATERIALS } from './model/catalog.js';
import { planView, BUILTIN_SCHEDULE_FIELDS, BUILTIN_CAT_FIELDS } from './model/views.js';
import { PlanView } from './views/planView.js';
import { View3D } from './views/view3d.js';
import { BUILTIN_TABS, BUILTIN_CONTEXT } from './ui/ribbon.js';
import { APP_NAME, themeNames } from './ui/brand.js';
import { setShapePlugins } from './model/shapes.js';
import { setProjectFile } from './io/save.js';
import { setWalkPeople } from './views/people.js';
import { settlePending } from './model/ops.js';
import { whatsNewDialog, setLeftOut } from './ui/whatsnew.js';
import { setStartScreen } from './ui/startScreen.js';
import { setMobileViewer, viewerIsFor } from './ui/device.js';
import { IFC_PASSES } from './io/ifcPasses.js';
import { PLAN_PASSES, GENERIC_PLAN } from './views/display.js';
import { SECTION_PASSES } from './views/sectionPasses.js';
import { planFillLegends } from './views/fillLegend.js';
import { drawViewLinks } from './views/viewLinksDraw.js';
import { KERNEL_ACTIONS } from './model/actions.js';
import type { CatalogDef, CategoryDef, Doc, ElementRecord, FileMenuEntry, IfcExportPass, PlanPass, ProjectJson, Regen, ViewRecord } from './plugin-api/declared.js';
import type { RibbonPanel, RibbonTab } from './plugin-api/commands.js';
import type { PluginApi } from './plugin-api/plugin.js';

// The tables and functions of other modules this registers, as the points take them. Those modules are
// not type-checked yet, and TypeScript reads their literals more loosely than they are meant: a tuple as
// a list of mixed values, 'point' as any string, an object with no entries as one that can have none.
interface Tables {
  cats: Record<string, CategoryDef>;
  typed: Record<string, boolean | number>;
  fields: Record<string, string[]>;
  tabs: [id: string, label: string, panels: RibbonTab['panels']][];
  context: Record<string, RibbonPanel[]>;
  ifc: [key: string, run: IfcExportPass['run'], order: number][];
  plan: [key: string, pass: PlanPass][];
  section: [key: string, draw: NonNullable<PlanPass['draw']>, order: number][];
  /** planView in src/model/views.js: its last argument, the view's name, may be left out. */
  planView: (doc: Doc, levelId: string, sub?: string, name?: string) => ViewRecord;
}

// The geometry of each class: (regen, element) -> geometry.
const GEOMETRY = {
  generic: (r: Regen, el: ElementRecord) => r.genericGeo(el),
};

// The 3D parts of each class: (element, geometry, detail) -> parts. Sections and IFC bodies are cut from these too.
const block = (_el: ElementRecord, g: { mat: string; pos: number[] }) => { const p = new Part(g.mat); p.pos = g.pos; return [p]; };
const SOLIDS = {
  generic: block,
};

// The classes a 3D view picks by their mesh only (not also by their plan symbol). (None of them is cut by sections.)
const MESH_PICK = new Set(['generic']);

// Plan graphics drawn by modules of their own, placed among the passes of src/views/display.js: [key, order, draw(ctx)].
const PLAN_EXTRA: [key: string, order: number, draw: NonNullable<PlanPass['draw']>][] = [
  ['fillLegends', 56, (c) => planFillLegends(c.doc, c.regen, c.view, { push: c.push, pt: c.pt, shown: c.shown, paper: c.paper })], // Colour Fill legends placed in the view
  ['viewLinks', 350, (c) => drawViewLinks(c.doc, c.view, c.R, c.push, c.shown, c.paper, c.pt)], // Clip Zones and the outlines of this plan's parts
];
// The same for sections and elevations (among the passes of src/views/sectionPasses.js).
const SECTION_EXTRA: [key: string, order: number, draw: NonNullable<PlanPass['draw']>][] = [
];

// What a new project starts with: the materials, and the plans besides each storey's floor plan
// (elevations: plugins/views-sections). Types come from their classes' plugins, in this order: 10 walls,
// 20 slabs, 30 roofs, 40 ceilings, 50 doors, 60 windows, 70 to 100 columns, pillars and beams,
// 110 footings, 120 stairs, 130 ramps, 140 railings, 150 placed objects.
const CATALOG: CatalogDef = {
  materials: MATERIALS,
  plans: (doc, storeys) => [...storeys.map((l) => (planView as Tables['planView'])(doc, l.id, 'ceiling')), ...storeys.map((l) => (planView as Tables['planView'])(doc, l.id, 'structural'))],
};

// The main menu: its groups by their headings, each with the places of what goes in it (docs/PLUGINS.md lists them).
const FILE_MENU: FileMenuEntry[] = [
  { order: 10, head: 'File' },
  { order: 15, label: 'Start Screen', command: 'startScreen' },
  { order: 20, label: 'New', command: 'new' },
  { order: 30, label: 'Open...', key: 'Ctrl+O', command: 'open' },
  { order: 60, label: 'Save', key: 'Ctrl+S', command: 'save' },
  { order: 70, label: 'Save As...', key: 'Ctrl+Shift+S', command: 'saveAs' },
  { order: 72, separator: true },
  { order: 75, label: 'Recover Autosaved...', command: 'recoverAutosaved' },
  { order: 77, label: 'Browser Storage...', command: 'browserStorage' },
  { order: 90, head: 'Export' },
  { order: 165, head: 'Import' },
  { order: 195, head: 'Objects' },
  { order: 215, head: 'Project' },
  { order: 220, label: 'Project Details...', command: 'projectInfo' },
  { order: 230, label: 'Opening View...', command: 'openingView' },
  { order: 240, label: 'Units...', key: 'UN', command: 'units' },
  { order: 245, head: 'Interface' },
  { order: 250, label: 'Keyboard Shortcuts', key: 'KS', command: 'shortcuts' },
  { order: 255, label: 'Set Up the Interface...', command: 'setupUI' },
  { order: 260, label: `Theme: System / ${themeNames().light} / ${themeNames().dark}`, command: 'theme' },
  { order: 265, label: 'Back to the Viewer', icon: 'view3d', when: viewerIsFor, run: async () => (await import('./ui/mobile/viewer.js')).enterViewer() },
  { order: 400, head: 'More' }, // (what a plugin adds with no order)
  { order: 790, head: 'Help' },
  { order: 795, label: 'Take the Tour', command: 'tour' },
  { order: 800, label: "What's new", icon: 'news', run: () => whatsNewDialog() },
  { label: `About ${APP_NAME}`, command: 'about', order: 810 },
];

// What shows a view of each kind.
const VIEW_KINDS = { plan: PlanView, '3d': View3D };

export default {
  id: 'kernel',
  kernel: true, // the kernel's own part: not a plugin a project is said to be written by
  version: '0.0.0',
  schemaVersion: 1,
  requires: [],
  optional: [],
  activate(api: PluginApi) {
    // the kernel's own operations on the project, as actions (./model/actions.js)
    for (const [id, def] of Object.entries(KERNEL_ACTIONS)) api.actions.register(id, def);
    // the edition's settings for the kernel: the plugins whose elements have their shapes saved,
    // the format Save writes, whether Walk has people for third person, whether the app starts on the
    // start screen, whether phones and tablets have the viewer, and the What's new notes that are not true of it
    setShapePlugins(api.config?.shapes);
    setProjectFile(api.config?.projectFile as string | undefined);
    setWalkPeople(api.config?.walkPeople); // (false: Walk in first person only, without the people's files)
    setStartScreen(api.config?.startScreen); // (false: the app opens a project at once, as with ?nostart)
    setMobileViewer(api.config?.mobileViewer); // (false: phones and tablets start in the editor, as computers do)
    setLeftOut((api.config?.whatsNew as { leaveOut?: unknown } | undefined)?.leaveOut); // (["<entry id>:<place>"])
    // what was done to an element while its plugin was not loaded is done by its class's own rules as a project opens
    api.project.opening(settlePending as (json: ProjectJson) => void);
    // classes, in the order the interface lists them
    for (const [cat, meta] of Object.entries(BUILTIN_CATS as Tables['cats'])) {
      const typed = (BUILTIN_TYPED as Tables['typed'])[cat];
      api.categories.register(cat, { ...meta, ...(typed !== undefined ? { typed } : {}) });
    }
    // the ribbon: its tabs, and the panels shown while one kind of thing is selected
    for (const [id, label, panels] of BUILTIN_TABS as Tables['tabs']) api.ribbon.addTab({ id, label, panels });
    for (const [kind, panels] of Object.entries(BUILTIN_CONTEXT as unknown as Tables['context'])) api.ribbon.addContextual({ kind, panels, at: 0 });
    // IFC: what writes each group of classes out
    for (const [key, run, order] of IFC_PASSES as Tables['ifc']) api.ifc.export.register(key, { order, run });
    for (const entry of FILE_MENU) api.fileMenu.add(entry);
    api.catalog.register(CATALOG);
    for (const cat of new Set([...Object.keys(BUILTIN_SCHEDULE_FIELDS), ...Object.keys(BUILTIN_CAT_FIELDS)])) {
      api.schedules.register(cat, { fields: BUILTIN_SCHEDULE_FIELDS[cat], available: (BUILTIN_CAT_FIELDS as Tables['fields'])[cat] });
    }
    for (const [kind, View] of Object.entries(VIEW_KINDS)) api.views.registerKind(kind, { controller: (id) => new View(id) });
    // properties of elements and types, and schedule columns
    for (const [cat, instance] of Object.entries({ ...BUILTIN_INSTANCE, group: GROUP_INSTANCE })) api.params.register(cat, { instance, type: builtinTypeParams });
    for (const cat of Object.keys(BUILTIN_CATS)) if (!api.params.has(cat)) api.params.register(cat, { type: builtinTypeParams });
    api.params.forAll({ fields: BUILTIN_FIELDS, type: builtinTypeParams }); // and the kinds of type that are no class: duct and pipe systems, bar sizes
    for (const [cat, geometry] of Object.entries(GEOMETRY)) api.regen.register(cat, { geometry });
    for (const [cat, parts] of Object.entries(SOLIDS)) api.solids.register(cat, parts, { meshPick: MESH_PICK.has(cat) });
    // plan graphics, in the order they draw; section and elevation markers go over the view's overrides
    for (const [key, def] of PLAN_PASSES as Tables['plan']) api.planDisplay.register(key, def);
    for (const [key, order, draw] of PLAN_EXTRA) api.planDisplay.register(key, { order, draw });
    api.planDisplay.solid('generic', GENERIC_PLAN); // imported geometry: cut from its triangles, its feature edges below
    for (const [key, draw, order] of SECTION_PASSES as Tables['section']) api.sectionDisplay.register(key, { order, draw });
    for (const [key, order, draw] of SECTION_EXTRA) api.sectionDisplay.register(key, { order, draw });
  },
};
