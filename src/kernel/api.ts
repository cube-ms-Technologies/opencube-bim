// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The contribution points: everything a plugin can add to the app. The core reads from these
// registries and knows nothing about any particular discipline; a plugin registers what it brings
// when it is activated (src/kernel/plugins.js) and each registration returns a function that takes
// it back out. Plugins reach them through the `api` passed to activate(api), which remembers what
// was registered so it can all be removed on unload. docs/PLUGINS.md has an example of each.
import { keyed, listed, grouped } from './registries.js';
import { actions } from './actions.js';
import { commands } from './commands.js';
import { addIcon } from '../ui/icons.js';
import type { Keyed } from './registries.js';
import type { Disposer } from '../plugin-api/core.js';
import type { CommandDefinition, CommandStateRequest, ContextualPanels, Placement, RibbonPanel, RibbonTab } from '../plugin-api/commands.js';
import type { PanelDefinition, PropertySectionDefinition, SettingsDialogEntry, SettingsSectionDefinition } from '../plugin-api/panels.js';
import type { ToolDefinition } from '../plugin-api/tools.js';
import type {
  PluginApi as Declared, ActionDef, AnnotationDraw, BrowserCacheDef, CatalogDef, CategoryDef, ClipDef,
  ColourFillSubjectDef, DisplayItemDef, Doc, ExplorerItemDef, FileMenuEntry, FileOpenerDef, IfcExportPass, IfcImportDef, IfcPsetsDef,
  LegendKindDef, NestedDef, Object3dDef, Overlay3dDef, ParamsDef, PlanDraw, PlanKindDef, PlanPass, ProjectExtraDef, ProjectFormatDef,
  RegenDef, RegenRule, Regen, ScheduleActionDef, ScheduleDef, SelectionKindDef, SketchKindDef, SolidsOptions, StandardSettingDef, StarterDef,
  ViewKindDef, ViewOutputDef, ViewRecord, WhatsNewEntry, WorkPlaneDef,
} from '../plugin-api/declared.js';

// What each point holds is what the plugin API declares for it (src/plugin-api/declared.ts; the points
// for tools, commands and UI panels from its strict files), or, where the point keeps it otherwise, the
// types below. Arg<F, N> is argument N of a declared function F: what is registered through it.
type Arg<F, N extends number> = F extends (...args: infer A) => unknown ? A[N] : never;
/** A class as categories holds it: its definition, and the plugin that brought it. */
export type Category = CategoryDef & { plugin?: string };
/** Properties of views (params.forViews), with their order. */
export type ViewParams = Arg<Declared['params']['forViews'], 0> & { order: number };
/** What follows an edit (ops.settle), with its order. */
export type Settler = Arg<Declared['ops']['settle'], 0> & { order: number };
/** What else is worked out again after a change (regen.addRule), with its order. */
export interface RegenRuleEntry { run: RegenRule; order: number }
/** A class's 3D parts as solids holds them (solids.register): what makes them, and how they are treated. */
export interface SolidsEntry {
  parts: Arg<Declared['solids']['register'], 1>;
  in3d: boolean;
  cut: boolean;
  meshPick: boolean;
  instanced: NonNullable<SolidsOptions['instanced']> | null;
}
/** What an annotation's drawing in a plan reads besides its own record (annotations.register, reads). */
export type AnnotationReads = NonNullable<NonNullable<Arg<Declared['annotations']['register'], 2>>['reads']>;
/** A panel added to a tab of the ribbon, at its place (ribbon.addPanel). */
export interface RibbonPanelEntry { panel: RibbonPanel; at?: number }
/** A button of the quick access bar, at its place (ribbon.addQuick). */
export interface QuickEntry { command: string; at?: number }
/** A plugin's part of the sample project (sample.contribute), with its order. */
export interface SamplePart { run: Arg<Declared['sample']['contribute'], 0>; order: number }
/** A note of What's new: the entry it is in, its place there, its text and the plugin that brought it. */
export interface WhatsNewNote { entry: string; at: number; text: string; plugin: string }
/** An entry of What's new a plugin brings (whatsNew.entry), its notes counted. */
export interface WhatsNewEntryInfo { id: string; date: string; title: string; count: number; plugin: string }

// ---------------------------------------------------------------- classes of element
// categories.register(cat, { label, one, group, ifc, ... , typed })   (src/model/categories.js reads these)
// A class's definition may also say how the core's own tools treat its elements:
//   metrics(el, geo) -> [[label, value], ...], { tiles, warn, warnOn } or { note }: the figures over its properties
//   warnings(el, geo, { doc, regen }) -> [message]: what Review Warnings says of one
//   grips(el, view) -> [grip]: what drags on one in a plan, a 2D view or a sheet (view: the one it is selected in,
//     view.kind its kind)
//   viewGrips(el, view) -> [grip]: grips it has in every kind of view, ahead of the selection tool's own (the
//     leaders of a note); with viewGripsOnly: true they are all it has
//   surfaceAt(geo, p) -> z: its top under a point (spot levels, slope arrows)
//   volume(el, geo): what the Volume column shows
//   shape: 'box': where the shapes of its plugin's elements are saved for editions without the plugin (src/model/shapes.js),
//     its elements are saved as their box alone (what is hidden in its host, or too heavy to carry)
//   byHost: true: its elements, where they have a host (hostId), are placed by it: the core does not carry them
//     when the host is moved, turned or mirrored (they follow anyway) and does not turn one on its own. A hosted
//     element of any other class gets its host's transform (src/model/hosts.js)
//   hostOffset: 'off': with byHost, its elements sit at an offset of their own from their host, in that field (a
//     tag): a move of one on its own moves the offset, it is not mirrored on its own, it is copied only with its host
//   icon: its icon (src/ui/icons.js) on the cards of Properties and Type Settings and in Filter Selection
//   groupable: false: its elements cannot go into a model group (src/model/groups.js)
//   selectSwitch: 'selLinks' | 'selPdfs': the switch at the end of the status bar that stops a click or a window
//     selecting its elements (src/ui/selectable.js)
//   pickPriority: which of the elements under the pointer a click takes first: lowest first, 5 when not said
//   pickLines: true: tools that pick a line take its straight lines (Pick Lines in the line and sketch tools, Align,
//     Mirror by Edge); 'trace': all of them but Mirror by Edge
//   partShared: true: an annotation of a plan that the plan's parts show too and Detach Part copies
//   contextTab(els, doc) -> { kind, title } or null: the tab a selection of its elements takes beyond its class (its
//     panels are the ones of that kind: ribbon.addContextual), and the tab's title
//   moves: 'point' | 'line' | 'outline': how its elements move, turn and mirror by their shape (src/model/ops.js): by
//     their point p, turned by rot; by their ends a and b (and Split and Offset take them); by their boundary and holes
//   insert: true: its elements are inserts in their host (a door in its wall): placed along it by their distance t
//     from its start, they slide along it when moved, ride with it when it rises, and are copied, pasted and
//     mirrored with it
//   flip(el) -> patch: what Flip Orientation changes on one of its elements (a wall's layers, a door's facing)
//   undimmed: true: a discipline's plan draws it as it is, not halftone as it draws the other classes outside its
//     own (storeys, grids, dimensions, tags)
//   height(el, geo, { doc, regen }): what the Height column shows (geo: its geometry, if it has any)
//   walkMap: 'fitting': Walk's map draws its elements in a storey's plan as it draws furniture, with the fittings;
//     or { ground, dark, light, trees }: a layer of the site under the map, at its place among the ground layers, in
//     its own colours in each theme, its circles drawn as trees (src/views/walk.js, radarLayers)
//   walk: 'pass' | 'floor': Walk walks through its elements, or stands on them
//   ground: true: its top is ground: what is placed on the ground in a 3D view lands on it (View3D.groundUnder)
//   pointDims: true | 'top': placed at a point, it has temporary dimensions to the nearest grids and walls, lifted to
//     its base or ('top') its top in 3D (src/tools/select.js)
//   snaps3d(el, geo) -> [[p, z, 'end' | 'mid' | 'center']]: its points that snap in a 3D view while drawing
//   alignToDrawing: true: Align takes the edges of its elements' plan drawing as references (a linked model)
//   flipField: 'flip': Flip Orientation turns that boolean field of its elements (in place of flip(el))
//   scheduled: true | 'room': New Schedule offers it, at the end of its list or after the class it names
//   faceHost: true: Roof on Face goes on the faces of its elements (a mass)
//   (groupable, selectSwitch, hostOffset, partShared, flipField, walk and walkMap are kept with a project for an
//   edition without the plugin: TRAITS and classTrait in src/model/foreign.js)
//   inside3d(el, P, { doc, regen }) -> id or null: what a click on one of its element's faces in a 3D view picks
//     ahead of it, at model point P (mm): an element with no solid of its own that sits there (a slab's recess)
//   outline3d(el, geo) -> [{ pts, closed }]: the lines (model mm) a 3D view draws for one of its elements while it
//     is selected or under the pointer, where it has no solid of its own to light up (a recess)
//   typeSettings(typeId) -> true: what Type Settings does for a type of this class in place of its dialog (a
//     profile opens the Profile Editor)
//   beforeTypeSettings(type, doc): called before Type Settings shows a type of this class, to bring into the
//     project what its types pick from (the built-in profiles)
//   tag(el, geo, { doc, type }) -> { anchor, lines, shape: 'box' | 'hex' | 'none', rot, bold, off(scale), edit }: what a
//     tag of one reads and where it sits (tagContent in src/views/annotations.js); only a class with tag() can be
//     tagged. off(scale) is where a new tag goes from the anchor; edit: { field, name } is the field a
//     double-click on the tag edits
//   refs: ['target']: the fields of its elements, other than hostId, that point at elements or views (integrity.check
//     reports the ones that point at nothing)
//   ifcType: [IFC type class, predefined type] for its types in an IFC file (ifcTypes: { kind: [...] } when it writes
//     more than one kind of type)
export const categories = keyed<Category>('categories');
// params.register(cat, { instance: [param], type(t, doc) -> [param], fields: { key: def } })
//   the properties of a class's elements and of its types, and the columns its schedules can have
export const params = keyed<ParamsDef>('params');
// params.forAll({ instance(cat) -> [param], fields, columns(cat) -> [key], type(t, doc), order, fieldsAfter })
//   properties and columns for every class (columns: the ones on offer in a class's schedules);
//   type answers for kinds of type that no class registered; fieldsAfter: the key of the column its
//   fields are listed after (else after the others)
export const paramsForAll = listed<Arg<Declared['params']['forAll'], 0>>('params.forAll');
// params.input(kind, make(value, onChange, param) -> element)         the input of a kind of property the core has
//   none for (kind 'profile': a picker of the project's profiles), in Properties and in Type Settings
export const paramInputs = keyed<Arg<Declared['params']['input'], 1>>('params.inputs');
// A row of kind 'button' says what it does with action ('cmd:<id>' runs a command) or, in Type Settings, with
//   edit(type, apply): apply(patch) changes the type as the dialog's other rows do (the rails of a railing type)
// types.refs(fn(type) -> [typeId])                                    the types a type uses (the profiles of a railing
//   type): Purge Unused keeps them
export const typeRefs = listed<Arg<Declared['types']['refs'], 0>>('types.refs');
// params.forViews(fn(view) -> [param], { order })                      properties of views, after their own: lowest
//   order first (100 when not said), so where they come does not depend on which plugin started first. A row goes
//   at the end of the group it names when the view has that group already, and after the rest otherwise
export const paramsForViews = listed<ViewParams>('params.forViews');
// ops.stamp(fn(doc, obj))                                              what a new element is given before it is stored
export const stamps = listed<Arg<Declared['ops']['stamp'], 0>>('ops.stamps');
// ops.settle(fn(doc, regen, tx), { order })                            what follows an edit, inside it: called at the end
//   of the outermost edit, its transaction (tx.changes) still open, so one Undo takes back the edit and what
//   followed it. Lowest order first (100 when not said), among the core's own step: views that follow a View
//   Standard, a Clip Zone or their parent plan (50). src/model/settle.js runs them
export const settlers = listed<Settler>('ops.settle');
// catalog.register({ materials, types, defaults, marks, plans(doc, storeys), views(doc, storeys) })
//   what a new project starts with (src/model/template.js)
//   (order: where its materials and types go among the others' in a new project; lowest first)
export const catalog = listed<CatalogDef>('catalog');
// catalog.library({ family(type) -> family or null, conns(type) -> connectors }): types that come from a
//   library of objects (type.lib): their geometry and connectors (src/model/library.js asks each)
export const typeLibraries = listed<Arg<Declared['catalog']['library'], 0>>('catalog.libraries');
// objects.runtime({ geometry(doc, type, el, family), typeParams(type, doc), instanceParams(el, doc), field(name, doc),
//   fieldKeys(doc, cat), classes() }): what turns an object definition (a record of doc.c.families) into geometry
//   and properties: the geometry of a type made from one (Regen.familyOf asks), that type's settings and the
//   occurrence properties of its elements, the "fp:Name" columns of schedules, the classes a custom object can be
//   made in. One plugin brings it; without it such a type has no geometry and only the settings every type has.
export const objectsRuntime = keyed<Arg<Declared['objects']['runtime'], 0>>('objects.runtime');
/** The objects' runtime, or null when no plugin brings one. */
export const objectRuntime = () => objectsRuntime.get('runtime') || null;

// ---------------------------------------------------------------- derived geometry and graphics
// regen.register(cat, { geometry(regen, el) })                        the geometry of a class's elements
export const regen = keyed<RegenDef>('regen');
// regen.addRule(fn({ doc, regen, changes, ids, cats, addCat }))       after a change: what else has to be
//   worked out again (add to ids, or addCat(...classes) for every element of some classes)
export const regenRules = listed<RegenRuleEntry>('regen.rules');
// regen.modify(cat, fn(regen, el, raw) -> changes or null): what another class changes about this class's
//   geometry while it is worked out (a steel connection sets the end of its beam back, say); the class
//   says what `raw` and the changes are (beams: beamGeo in plugins/struct-framing/geom.js)
export const regenMods = grouped<Arg<Declared['regen']['modify'], 1>>('regen.mods');
// regen.after(fn(regen, el, geo)): what is added to an element's geometry once it is made, whatever
//   its class (the finishes on its faces, say)
export const regenAfter = listed<Arg<Declared['regen']['after'], 0>>('regen.after');
// regen.share(name, build(regen) -> value): something worked out once for many elements (a network of
//   pipes, the ground surface): regen.shared(name) gives it, regen.drop(name) forgets it after a change
export const regenShared = keyed<Arg<Declared['regen']['share'], 1>>('regen.shared');
// regen.ground({ at(regen, x, y) -> z or null, existing(regen, x, y) -> z or null }): where the ground is,
//   finished (graded) and as it was; regen.groundZ(x, y) and regen.existingZ(x, y) ask each in turn
export const regenGround = listed<Arg<Declared['regen']['ground'], 0>>('regen.ground');
// regen.path(cat, fn(regen, geo, { side }) -> [[x, y, z], ...]): the line along an element of this class that
//   another follows (a railing up a stair or a ramp, on its 'left' or 'right'); { foot(regen, geo, [x, y, z]) -> z
//   or null }: the height of what is under a point of it, where the line itself is not on it (a stair's treads)
export const regenPaths = keyed<Arg<Declared['regen']['path'], 1>>('regen.paths');
export const regenFeet = keyed<NonNullable<NonNullable<Arg<Declared['regen']['path'], 2>>['foot']>>('regen.feet');
// solids.register(cat, fn(el, geo, detail) -> [Part], { in3d, cut, meshPick, instanced }): the 3D parts of an
//   element (kept as { parts, in3d, cut, meshPick, instanced }). in3d: false keeps the class out of 3D views (a
//   wall opening is only a hole); cut: true lets sections cut the parts; meshPick: true means that in a 3D view
//   it is picked by its mesh only, not also by its plan symbol on the working plane; instanced(el, geo, detail)
//   gives the same triangles for 3D views to hold, where a part { mat, pos, matrices } is one shape drawn at
//   each matrix (16 numbers, column-major, world mm, 64-bit; pos about the shape's own origin), so a shape
//   repeated many times is kept once (drawn without edges)
export const solids = keyed<SolidsEntry>('solids');
// solids.override(cat, fn(el, geo, detail) -> parts or null): the parts of an element of another
//   plugin's class in the cases this answers for (a beam a connection has coped)
export const solidsOverrides = grouped<Arg<Declared['solids']['override'], 1>>('solids.overrides');
// planDisplay.register(cat, fn(ctx, el, geo))                         plan graphics
//   or (key, { order, draw(ctx), reads(ctx) }) or (key, { order, elements: [{ cats, draw(ctx, el, geo), reads }], after }):
//   a pass, kept by a plan view as src/views/display.js says
export const planDisplay = keyed<PlanDraw | PlanPass>('planDisplay');
// planDisplay.solid(cat, { pos(el, geo) -> triangles, below(ctx, el, geo) }): a class drawn in plans from its
//   solid: cut where the plan cuts it, and below the cut whatever `below` draws (imported geometry, 3D text);
//   a plan view keeps what each element drew while the element and its geometry stay the same
export const planSolids = keyed<Arg<Declared['planDisplay']['solid'], 1>>('planDisplay.solids');
// planDisplay.element(cat, draw(ctx, el)): a class drawn in plans one element at a time, among the
//   others drawn so, in the order of the document (floors, ceilings, roofs, shafts: what lies under the rest);
//   a plan view keeps what each element drew while the element and its geometry stay the same
export const planElements = keyed<Arg<Declared['planDisplay']['element'], 1>>('planDisplay.elements');
// sectionDisplay.register(cat, fn(ctx, el, geo))                      section and elevation graphics
export const sectionDisplay = keyed<PlanDraw | PlanPass>('sectionDisplay');

// ---------------------------------------------------------------- the interface
// commands.register(id, { label, icon, run, keys, path, creates }) and commands.setState(id,
// { hidden, disabled, reason }): the command registry (src/kernel/commands.js).
// ribbon.addTab({ id, label, panels }), ribbon.addPanel(tabId, [title, items], { at }),
// ribbon.addContextual({ kind, panels, at }): panels shown while one kind of thing is selected
//   (a panel is [title, items]; an item is a command id, a stack of them, or a split button).
//   `at` is a panel's place among a tab's panels (a tab's own are at their index) or among the
//   panels of a selection (at, at + 1, ... for several); without it a panel goes after the others.
//   Panels at one place with one title are one panel, their items laid over each other by place:
//   null keeps a place for another's item, and stacks at one place are one stack (src/ui/ribbon.js)
// ribbon.addQuick(command, { at }): a button on the quick access bar beside Undo and Redo, at its place
//   among the kernel's (counted from 0 with the lines between them; without it, at the end)
export const ribbonTabs = listed<RibbonTab>('ribbon.tabs');
export const ribbonPanels = grouped<RibbonPanelEntry>('ribbon.panels');
export const ribbonContextual = listed<ContextualPanels>('ribbon.contextual');
export const ribbonQuick = listed<QuickEntry>('ribbon.quick');
// styles.add(url): a stylesheet of the plugin's own (new URL('./x.css', import.meta.url)), in the page while
//   the plugin is loaded: a <link> after the app's own stylesheets (the windows panels pop out to copy it)
export const stylesheets = listed<string>('styles');
// tools.register(id, { create(...args) -> tool, creates?: cat })      started with app.ui.startTool(id, ...args)
export const tools = keyed<ToolDefinition>('tools');
// tools.idle(fn() -> tool or null): what runs when no tool is set, in place of Select, while fn gives one
//   (the object editor's tool, while it edits a custom object); the first that gives one runs
export const idleTools = listed<Arg<Declared['tools']['idle'], 0>>('tools.idle');
/** The tool that runs when none is set, where a plugin gives one (tools.idle): null for Select. */
export function idleTool() { for (const fn of idleTools.all()) { const t = fn(); if (t) return t; } return null; }
// sketch.registerKind(kind, { label, typeCat, closed, pick, in3d, ghost, ground, ...hooks })
//   a kind of sketch for the sketch tool (src/tools/sketch.js, where the hooks are listed): what the
//   outline drawn becomes when it is finished, and which elements it edits
export const sketchKinds = keyed<SketchKindDef>('sketch.kinds');
// shortcuts.register(keys, commandId)                                 'WA', 'DR', ... (besides a command's own keys)
export const shortcuts = keyed<string>('shortcuts');
// fileMenu.add({ label (a string, or a function that says it when the menu is made), command or run, key, icon, order, when }),
//   ({ head, order }), ({ separator: true, order })
//   the main menu, in `order`: a heading starts a group (src/ui/mainMenu.js)
export const fileMenu = listed<FileMenuEntry>('fileMenu');
// files.opener(ext, { label, mime, open(file), read(bytes, doc, opts) }): a kind of file besides the app's own
//   that Open takes: ext with its dot ('.ifc'), label what the open dialog calls it ('IFC model'), mime its
//   type there. open(file) is what Open does with one; read(bytes, doc, opts), where it can, reads one into
//   a document (a linked model is read this way)
export const fileOpeners = keyed<FileOpenerDef>('files.openers');
// files.projectFormat(id, { ext, label, mime, badge, write(doc, regen, { json, extras, onProgress, signal }) -> text or Blob }):
//   a format Save writes the project in, where the edition names it (the kernel's own settings: "projectFile");
//   json is the project as it is saved, extras what files.projectExtra gives; badge what the project window's
//   file badge says (default: the extension, in capitals). Reading such a file back is its files.opener's: it
//   hands the project to app.files.loadProject({ json, extras }, name, handle), or a file of the project's JSON
//   to app.files.openProjectJSON(file, handle)
export const projectFormats = keyed<ProjectFormatDef>('files.projectFormats');
// files.projectExtra(id, { write: async (doc, ctx) -> data | undefined, read: async (data, doc, ctx) })
//   what a plugin keeps in a project file besides the project's records (data it keeps in the
//   document store goes with the file so); ctx: { store }
export const projectExtras = keyed<ProjectExtraDef>('files.projectExtras');
// files.browserCache(id, { label, info() -> Promise<{ count, bytes }>, clear() -> Promise, note, order }): something a
//   plugin keeps in this browser outside the project (cached copies of linked models): File > Browser Storage lists
//   it with what info() gives and removes it with clear()
export const browserCaches = keyed<BrowserCacheDef>('files.browserCaches');
// properties.addSection(cat, { id, render(els, ctx) -> element or null })   under a class's properties
export const propertySections = grouped<PropertySectionDefinition>('properties.sections');
// settings.addDialog({ command, group, order })                        a command on the Settings tab, in the panel `group`
export const settingsDialogs = listed<SettingsDialogEntry>('settings.dialogs');
// settings.addSection({ key, title, order, rows({ sw, div, esc, refresh }) -> [row] }): a section of the Settings
//   panel; sw(label, on, set, note) makes a switch row, div(class, html) an element, refresh() redraws the panel
export const settingsSections = listed<SettingsSectionDefinition>('settings.sections');
// contextMenu.add(fn({ view, event, selection }) -> [item] or null): entries of the right-click menu in a view;
//   an item is { label, key, run } or '-' for a separator
export const contextMenus = listed<Arg<Declared['contextMenu']['add'], 0>>('contextMenu');
// panels.register(id, { label, icon, spot, el() -> the panel }): a panel of the window, docked where `spot`
//   says when it is first opened (src/ui/layout/); app.ui.win.toggle(id) shows and hides it
export const panels = keyed<PanelDefinition>('panels');

// ---------------------------------------------------------------- views and documents
// schedules.register(cat, { fields, available, totals, rows(doc, regen), rowUI })
//   a class's schedule: its columns to begin with, the columns on offer, and for rows that are
//   not elements where they come from and what clicking one does
export const schedules = keyed<ScheduleDef>('schedules');
// schedules.action({ id, label, title, order, run(view) })              a button over every schedule (its own
//   are Fields at 10, Table Style at 20, Highlight in Model at 40)
export const scheduleActions = listed<ScheduleActionDef>('schedules.actions');
// schedules.filter(fn(doc, view, el) -> false to leave it out)         which elements a schedule of elements lists
export const scheduleFilters = listed<Arg<Declared['schedules']['filter'], 0>>('schedules.filters');
// views.graphics(fn(doc, view) -> { hidden(el), ov(el), styled } | null)
//   what a view hides, and how it draws the rest (a Graphic Override for each element, under the
//   view's own); styled: it draws something differently
export const viewGraphicsRules = listed<Arg<Declared['views']['graphics'], 0>>('views.graphics');
// views.registerKind(kind, { controller(viewId) -> the view's controller,
//     params(view, { name, opening, scale, detail, vg, style, workPlane }) -> [param],
//     paper: { info(view, { doc, regen, scale }) -> { w, h, ... }, items(info, frame) -> [item], image(info, res), edges(info, { lines3d }) },
//     marker(view, { doc, regen, view: plan, range, push, paper, ref }),
//     title(view), icon(view), explorer: { folder, one, label(view), compare(a, b) }, holds(view, doc) -> [view id], drafting })
//   params: the kind's own properties, in the order Properties shows them. It is handed the rows every view
//   shares, to place among its own: name, opening (whether the project opens on it), scale, detail,
//   vg (Graphic Settings) and style (Visual Style)
//   paper: how a view of this kind goes on paper (sheet, print, PDF, DXF) when src/views/paper.js does not
//   lay it out itself. info gives its size in paper millimetres (w, h) and whatever the rest needs.
//   A table has no scale: items gives it as display-list items in paper millimetres inside
//   frame { x0, x1, y0, y1 }. A drawing gives its scale (info.scale; `scale` is the one asked for when a view
//   is fitted to a page), the middle of what it shows (info.mc) and its items in its own coordinates
//   (info.items); the model behind them is image(info, res), res pixels per model millimetre (modelImage in
//   src/views/paper.js renders one), or, where lines are wanted, edges(info, { lines3d }) -> items in the
//   view's coordinates, or null to keep the image
//   marker: how a view of this kind marks itself in a plan (a section's line and heads): push(item) in the
//   plan's coordinates, paper(mm), range the plan's cut range, ref where the view is placed ({ view, sheet });
//   drawn from those, the view it marks and the model's extent (regen.modelBBox) alone (no other view): a
//   plan view keeps the markers until one of them changes
//   title and icon: its tab's title and its icon. explorer: its own heading in the Project Explorer and group in the
//   Opening View's list. holds: the views placed on one (a sheet): such a view is paper, at full size, with no Level
//   of Detail or View Standard; the views on it fold under it. drafting: the 2D drafting tools work in it
export const viewKinds = keyed<ViewKindDef>('views.kinds');
// annotations.register(cat, draw(doc, el, push, paper, { regen, view, kind, scale, pt, seg, shown, cut, range, geo })): how an annotation of this class (an
//   element of one view: el.viewId) draws itself in plans, sections, 2D views and legends and wherever those are
//   shown: push(item) adds an item in the view's coordinates, paper(mm) is that many paper millimetres in them;
//   kind is 'plan', 'section' or 'plain' (a 2D view, a legend, a sheet)
//   or (cat, draw, { reads(doc, el, { regen, view, scale, shown, cut, range }) }): reads says what its drawing in a
//   plan reads besides its own record, the view drawn and the project's records that are neither elements nor views
//   (a tag: what its element's class says of it; a drawing reference: the view it names); a plan view keeps what it
//   drew while that stays the same, and draws an annotation whose class gives no reads again every time
export const annotations = keyed<AnnotationDraw>('annotations');
export const annotationReads = keyed<AnnotationReads>('annotations.reads');
// legends.register(kind, { label, order, layout(doc, view) -> { items, w, h }, params(view), icon }): a kind of legend, among
//   those of the plugin that shows legends by its order (annotate-drafting: symbols 10, materials 20, line styles
//   30): a table made from the project (tableItems in plugins/annotate-drafting/legend.js), in paper millimetres
//   from its top-left corner; params(view) are rows it adds to the Properties of a legend of its kind
export const legendKinds = keyed<LegendKindDef>('legends');
// colourFill.subject(cat, { label, order, fields: [key], numeric: [key], presets: [[id, label, { by, mode, steps }]],
//     elements(doc, levelId) -> [el], colourOf(doc, fill, value) -> colour or null,
//     automatic: { id, label, name, title, by, colour(el) -> colour } })
//   a class Colour Fill can colour in plans, listed by order. fields: what it can be coloured by, besides its
//   schedule columns; numeric: those that are numbers though their field does not say so; presets: ready-made
//   fills (steps: the bounds of the ranges); elements: what a storey's fill takes (default: those on the
//   storey); colourOf: a colour a value has of its own (a services zone's); automatic: a fill that needs no
//   record (Rooms by Name, offered by its id). The engine is src/model/colourFill.js; the class's plan
//   drawing asks it for an element's fill (fillColour)
export const fillSubjects = keyed<ColourFillSubjectDef>('colourFill.subjects');
// keynotes.list({ options(doc) -> [['', 'None'], [key, label], ...] }): the project's keynotes, as the choices of
//   the Keynote row every element and type has among its identification rows, and of a material's keynote. One
//   plugin brings it; without it the row and the material's keynote are not shown.
export const keynoteLists = keyed<Arg<Declared['keynotes']['list'], 0>>('keynotes.list');
/** The choices of a Keynote row, or null when no plugin brings the keynote list. */
export const keynoteChoices = (doc: Doc) => keynoteLists.get('list')?.options(doc) || null;
// selection.register(prefix, { view(id) -> view, remove(id), properties(id, body, props), context }): a kind of thing
//   that can be selected besides elements and views, its ids '<prefix>:...': the view it stands for, what Delete does
//   with it, what Properties shows for it; context { kind, title }: while it is selected the ribbon shows the
//   contextual panels of that kind (ribbon.addContextual) under "Selected: <title>". selectedKind(id) is the kind of
//   an id, or undefined
export const selectionKinds = keyed<SelectionKindDef>('selection');
export const selectedKind = (id: unknown) => { const s = String(id), i = s.indexOf(':'); return i > 0 ? selectionKinds.get(s.slice(0, i)) : undefined; };
// views.onDelete(fn(view, { doc })): what else goes, in the same edit, when a view is deleted (what is drawn
//   in it goes anyway: the elements whose viewId it is)
export const viewDeleted = listed<Arg<Declared['views']['onDelete'], 0>>('views.onDelete');
// views.output(kind, { print(view, dpi), pdf(view) }): what Print and Export PDF do with a view of this kind, each
//   taking the whole of it over from the page a view is otherwise fitted to (a sheet goes out at its paper size);
//   viewOutput(kind, 'print') is what was registered for it, or undefined
export const viewOutputs = grouped<ViewOutputDef>('views.output');
export const viewOutput = (kind: string, what: keyof ViewOutputDef) => viewOutputs.of(kind).map((o) => o[what]).find(Boolean);
// views.explorerItem(kind, { label, command, arg(view), order }): an entry of the Project Explorer's menu for a
//   view of this kind, which runs the command with the view's id (or with arg(view)); it shows while the command
//   is there, lowest order first (100 when not said) among the kernel's own: Export PDF at 20 (Export to CSV for
//   a schedule). A sheet's entries end with a line
export const explorerItems = grouped<ExplorerItemDef>('views.explorerItems');
// views.standardSetting({ key, label, fields, kinds, props, off }): a setting of views that View Standards can carry,
//   listed after the core's own (src/model/viewLinks.js STD_SETTINGS): the view fields it sets, the kinds of view
//   that have it, the Properties rows it decides (its fields when not said), and off: not carried unless chosen
export const standardSettings = listed<StandardSettingDef>('views.standardSetting');
// views.registerPlanKind(sub, { discipline, range, hidden, scale, detail, own(cat) }): a kind of plan
//   besides the floor plan: the discipline it is listed under, its cut range, the classes it hides, the
//   scale and detail it starts at, and, for a discipline's plan, which classes are its own (the rest of the
//   building draws halftone under them)
export const planKinds = keyed<PlanKindDef>('views.planKinds');
// views.overlay3d({ key() -> text or null, points() -> tiles, color(tile) -> [r, g, b], shown(view) }):
//   coloured tiles laid over the model in 3D views (the results of an analysis); key() changes when the
//   tiles do; a tile is { p, n, u, w, h, kind, v } (centre, normal, across, size, 'ground' or not, value)
export const overlays3d = listed<Overlay3dDef>('views.overlay3d');
// views.overlay2d(fn(g, view)) and views.markers3d(fn(ctx, view)): something drawn over a plan or section
//   with the view's painter, and over a 3D view on its 2D canvas (markers to click, say)
export const overlays2d = listed<Arg<Declared['views']['overlay2d'], 0>>('views.overlay2d');
// views.drawnFrom(fn() -> value): something besides the project's records that what views draw depends on
//   (a PDF's lines, the massing): the views keep what they drew only while every such value is the same
export const drawnFrom = listed<Arg<Declared['views']['drawnFrom'], 0>>('views.drawnFrom');
/** What the views' drawings depend on besides the project's records (views.drawnFrom), as one key. */
export const drawnKey = (): string => drawnFrom.all().map((fn) => String(fn() ?? '')).join(',');
// display.registerItem(t, { draw(ctx, item, xf, opts), lineAt(item, p, tol) -> { a, b } or null, snaps(items, p, tol, pts, segs) }):
//   a kind of item in a plan or section that a plugin draws itself (a picture): lineAt lets the line
//   tools pick a line of it, snaps adds what the pointer snaps to from the items passes left in snaps.vecs
export const displayItems = keyed<DisplayItemDef>('display.items');
// views.object3d(cat, { sig(doc, el, dark), build(doc, el, dark, origin) -> { group, ... }, style(obj, el, override, opts), dispose(obj), only3d }):
//   elements of this class show in 3D as an object the plugin builds itself, not as parts (a sheet with a picture);
//   its positions are in mm measured from `origin`, the 3D scene's origin ([x, y, z] mm, zero near the project's zero)
export const objects3d = keyed<Object3dDef>('views.object3d');
export const markers3d = listed<Arg<Declared['views']['markers3d'], 0>>('views.markers3d');
// views.scene3d(fn(view) -> { ghost, keepId, keepIds, tints, ... } or null): how a 3D view draws its frame while a
//   plugin shows something in it (an issue under review, say), when the running tool does not say; each plugin's in turn
export const scene3dStyles = listed<Arg<Declared['views']['scene3d'], 0>>('views.scene3d');
// views.workPlane({ frame(view), place(view, levelId), z(view), params(), draw2d(g, view), draw3d(ctx, view) }):
//   the plane a view places and models on (Set Working Plane). frame: the plane of a view's controller as
//   { o, u, v, n, set, horizontal, vertical, levelId, label } (set: the view has one of its own); place: the
//   storey and offset of something placed in the view; z: the elevation of a level plane (null without one);
//   params: the rows it adds to a view's Properties; draw2d and draw3d: how it shows over a view. One plugin
//   brings it; without it a view works on its storey, or on its own plane.
export const viewWorkPlanes = keyed<WorkPlaneDef>('views.workPlane');
/** The working plane of views, or null when no plugin brings it. */
export const viewWorkPlane = () => viewWorkPlanes.get('plane') || null;
// views.sun(fn(doc, view) -> { pos, dir } or null): where the sun is in a view that shows it (null where it does
//   not): pos as the plugin keeps it, and its direction in project coordinates; the view casts shadows from it
export const sunStudies = listed<Arg<Declared['views']['sun'], 0>>('views.sun');
// project.location(fn(doc) -> { lat, lon, elevation, north } or null): where on earth the project is, once it has
//   been set, and where true north is (IFC writes it on the site, and north on the model's context); a north set
//   where the place is not comes without lat and lon
export const projectLocations = listed<Arg<Declared['project']['location'], 0>>('project.location');
// project.opening(fn(json)): something done to a project's JSON as it is opened, after its plugins brought their own
//   records up to date (migrate) and before it is loaded: replace records in it, do not change them in place
export const projectOpening = listed<Arg<Declared['project']['opening'], 0>>('project.opening');
// ifc.export.register(key, { order, run(ifc) })                       a pass of the IFC export (the writer: plugins/io-ifc-export)
// ifc.import.register(key, { order, classes: [IFC class], read(importer, id) -> made something })
//   or { order, run(importer, done) }                                 what reads IFC classes in (the importer: plugins/io-ifc-import)
export const ifcExport = keyed<IfcExportPass>('ifc.export');
export const ifcImport = keyed<IfcImportDef>('ifc.import');
// ifc.export.element(cat, fn(ifc, el, geo, { st, t, pl, name }) -> entity): a class written one element at a time,
//   in the order of the document, among the others written so (railings, components); st is its storey, t its type,
//   pl its placement; the material, the storey's contents and the type's objects are then filled in for it
export const ifcElements = keyed<Arg<Declared['ifc']['export']['element'], 1>>('ifc.elements');
// ifc.psets.register(cat, { write(el, ctx) -> { [setName]: { property: value } }, read(sets, ctx) -> record })
//   what an element of a class keeps in the IFC project file (docs/IFC-PROJECT-FILE.md): write gives
//   its property sets (named without the prefix: psetName adds it), read makes its record again from
//   them. A class that registers nothing keeps its whole record, in the set openCUBE_Element
export const ifcPsets = keyed<IfcPsetsDef>('ifc.psets');

// ---------------------------------------------------------------- behaviour that follows an edit
// What else changes, inside the same transaction, when an element of a class is copied, deleted or
// moved: ops.onCopy(cat, fn(copy, original, ctx)) may change the copy before it is added;
// ops.onDelete(cat, fn(el, ctx)) runs once the element is gone; ops.onMove(cat, fn(el, ctx)) once it
// has moved, and ops.onMove('*', fn(null, ctx)) once for every move. ctx: { doc, ids, set, delta, ... }.
export const onCopy = grouped<Arg<Declared['ops']['onCopy'], 1>>('ops.onCopy');
export const onDelete = grouped<Arg<Declared['ops']['onDelete'], 1>>('ops.onDelete');
export const onMove = grouped<Arg<Declared['ops']['onMove'], 1>>('ops.onMove');
// ops.transform(cat, fn(el, map, opts) -> patch): how an element of this class moves, turns and mirrors:
//   the fields that change, with map(point) the move and opts { rot, mirror } saying which it is
export const transforms = grouped<Arg<Declared['ops']['transform'], 1>>('ops.transform');
// ops.raise(cat, fn(el, dz, typeOf) -> patch): how an element of this class rises or falls by dz (a move up or down in
//   a section or an elevation): the fields of its own that change (its offset), with typeOf(id) giving a type
export const raises = keyed<Arg<Declared['ops']['raise'], 1>>('ops.raise');
// ops.onEdit(cat, fn(el, { view, event }) -> true if it took it): what Edit (a double-click) does to an
//   element of this class, ahead of what the shell would do
export const editors = grouped<Arg<Declared['ops']['onEdit'], 1>>('ops.onEdit');
// ops.clip(cat, { carry(el, { doc }) -> anything, paste(copy, carried, { doc }) }): what an element of this class
//   takes to the clipboard beside itself, and what Paste does with it for the copy before the copy is added
//   (a custom object carries its definition, and the copy gets one of its own)
export const clips = keyed<ClipDef>('ops.clip');
// nested.register(cat, { noun, prefix, plural, icon, source(el), inner(el, i), card(el, i, max), readOnly(el), locked }):
//   elements of this class hold elements of their own, which can be picked (Tab) but not changed: a linked
//   model's. One is selected as '<element id>:<index>' (src/model/nested.js); the class says what it is
export const nested = keyed<NestedDef>('nested');
// integrity.register(fn(doc) -> [{ coll, id, field, ref, message }]): references that point at nothing
export const integrityChecks = listed<Arg<Declared['integrity']['register'], 0>>('integrity');

// ------------------------------------------------------------------------- samples, What's new
// sample.contribute(fn({ doc, storeys, add, made }), { order }): this plugin's part of the sample project,
//   parts in order: the building 100, services 200, its drawings 300 (plugins/sample-project)
export const sampleParts = listed<SamplePart>('sample');
// whatsNew.notes([[entry, place, text], ...]): this plugin's notes in the app's What's new, each at its place in an
//   entry of src/ui/whatsnew.js; whatsNew.entry({ id, date, title, items }): an entry of its own. A note shows only
//   where its plugin is loaded
export const whatsNewNotes = listed<WhatsNewNote>('whatsNew.notes');
export const whatsNewEntries = keyed<WhatsNewEntryInfo>('whatsNew.entries');
// starters.register(id, { label, about, elements, picture, tag, order, build(identity) -> document, view, opened,
//   startup }): a project to start from, offered where projects are opened, lowest order first; `about` says what is
//   in it in a few words, `elements` how many it has (light to heavy), `picture` is an image's address and `tag` why
//   to choose it, `view` names the view that comes forward then, `opened` is said once it is open, and the one with
//   `startup: true` is what the app opens on when there is nothing to restore and no start screen (src/ui/files.js)
export const starters = keyed<StarterDef>('starters');

/** Every dangling reference the plugins know how to find: [{ coll, id, field, ref, message }]. */
export const integrity = {
  register: (fn: Arg<Declared['integrity']['register'], 0>) => integrityChecks.add(fn),
  check(doc: Doc) {
    const out: NonNullable<ReturnType<Arg<Declared['integrity']['register'], 0>>> = [];
    for (const fn of integrityChecks.all()) {
      try { out.push(...(fn(doc) || [])); } catch (err) { console.warn('integrity check failed', err); }
    }
    return out;
  },
};

// a stylesheet in the page until the function returned is called (nothing where there is no page: the tests)
function linkStylesheet(href: string) {
  const doc = globalThis.document;
  if (!doc?.head) return () => {};
  const link = Object.assign(doc.createElement('link'), { rel: 'stylesheet', href });
  doc.head.append(link);
  return () => link.remove();
}

/** What makes a point that lives outside the kernel (plugins.provide): its part of a plugin's api, from track (which remembers a disposer) and the plugin. */
export type ExtraPoint = (track: (off: Disposer) => Disposer, plugin: { id: string; version: string }) => unknown;

/**
 * The api one plugin receives: the contribution points, with everything registered through it
 * remembered in `disposers`. `extra` holds the points that live with the interface (commands).
 */
export function pluginApi(plugin: { id: string; version: string }, { config = {}, has = () => false, extra = {} }: { config?: Record<string, unknown>; has?: (id: string) => boolean; extra?: Record<string, ExtraPoint> } = {}) {
  const disposers: Disposer[] = [];
  const track = (off: Disposer) => { if (typeof off === 'function') disposers.push(off); return off; };
  const reg = <T>(r: Keyed<T>) => ({ register: (key: string, value: T) => track(r.register(key, value)), get: r.get, has: r.has, keys: r.keys });
  const api = {
    /** This plugin's id and version, and the settings the edition gave it. */
    plugin: { id: plugin.id, version: plugin.version },
    config,
    /** Is this other plugin loaded? Register what depends on an optional plugin only when it is. */
    has,
    /** Remember something to undo when the plugin is unloaded. */
    onDeactivate: (fn: Disposer) => track(fn),
    // (a class remembers the plugin that brought it: its records are that plugin's)
    categories: { ...reg(categories), register: (cat: string, def: CategoryDef) => track(categories.register(cat, { plugin: plugin.id, ...def })) },
    params: {
      ...reg(params),
      // (a class's properties are a list, read as one: a function in its place, as forAll takes, is refused here, not where they are read)
      register: (cat: string, def: ParamsDef) => {
        const instance: unknown = def?.instance;
        if (instance != null && !Array.isArray(instance)) throw new TypeError(`params.register('${cat}'): instance is a list of properties${typeof instance === 'function' ? ', not a function (params.forAll takes one)' : ''}`);
        return track(params.register(cat, def));
      },
      input: (kind: string, make: Arg<Declared['params']['input'], 1>) => track(paramInputs.register(kind, make)), forAll: (def: Arg<Declared['params']['forAll'], 0>) => track(paramsForAll.add(def)), forViews: (fn: Arg<Declared['params']['forViews'], 0>, { order = 100 }: { order?: number } = {}) => track(paramsForViews.add(Object.assign((view: ViewRecord) => fn(view), { order }))) },
    catalog: { register: (def: CatalogDef) => track(catalog.add(def)), library: (def: Arg<Declared['catalog']['library'], 0>) => track(typeLibraries.add(def)) },
    types: { refs: (fn: Arg<Declared['types']['refs'], 0>) => track(typeRefs.add(fn)) },
    regen: {
      ...reg(regen),
      addRule: (fn: RegenRule, { order = 1000 }: { order?: number } = {}) => track(regenRules.add({ run: fn, order })),
      modify: (cat: string, fn: Arg<Declared['regen']['modify'], 1>) => track(regenMods.add(cat, fn)),
      after: (fn: Arg<Declared['regen']['after'], 0>) => track(regenAfter.add(fn)),
      share: (name: string, build: Arg<Declared['regen']['share'], 1>) => track(regenShared.register(name, build)),
      ground: (def: Arg<Declared['regen']['ground'], 0>) => track(regenGround.add(def)),
      path: (cat: string, fn: Arg<Declared['regen']['path'], 1>, { foot }: NonNullable<Arg<Declared['regen']['path'], 2>> = {}) => {
        const off = [regenPaths.register(cat, fn), ...(foot ? [regenFeet.register(cat, foot)] : [])];
        return track(() => { for (const d of off) d(); });
      },
    },
    solids: {
      ...reg(solids),
      register: (cat: string, parts: Arg<Declared['solids']['register'], 1>, opts: SolidsOptions = {}) => track(solids.register(cat, { parts, in3d: opts.in3d !== false, cut: !!opts.cut, meshPick: !!opts.meshPick, instanced: opts.instanced || null })),
      override: (cat: string, fn: Arg<Declared['solids']['override'], 1>) => track(solidsOverrides.add(cat, fn)),
    },
    planDisplay: { ...reg(planDisplay), solid: (cat: string, def: Arg<Declared['planDisplay']['solid'], 1>) => track(planSolids.register(cat, def)), element: (cat: string, draw: Arg<Declared['planDisplay']['element'], 1>) => track(planElements.register(cat, draw)) },
    sectionDisplay: reg(sectionDisplay),
    ribbon: {
      addTab: (def: RibbonTab) => track(ribbonTabs.add(def)),
      addPanel: (tabId: string, def: RibbonPanel, { at }: Placement = {}) => track(ribbonPanels.add(tabId, { panel: def, at })),
      addContextual: (def: ContextualPanels) => track(ribbonContextual.add(def)),
      addQuick: (command: string, { at }: Placement = {}) => track(ribbonQuick.add({ command, at })),
    },
    styles: {
      add: (url: string | URL) => {
        const href = String(url), off = stylesheets.add(href), unlink = linkStylesheet(href);
        return track(() => { unlink(); off(); });
      },
    },
    commands: {
      register: (id: string, def: CommandDefinition) => track(commands.register(id, { plugin: plugin.id, ...def })),
      setState: (id: string, state: CommandStateRequest) => track(commands.setState(id, state)),
      stateOf: (id: string) => commands.stateOf(id),
      get: (id: string) => commands.get(id),
      run: (id: string, ...args: unknown[]) => commands.run(id, ...args),
    },
    tools: { ...reg(tools), idle: (fn: Arg<Declared['tools']['idle'], 0>) => track(idleTools.add(fn)) },
    sketch: { registerKind: (kind: string, def: SketchKindDef) => track(sketchKinds.register(kind, def)) },
    shortcuts: reg(shortcuts),
    fileMenu: { add: (def: FileMenuEntry) => track(fileMenu.add(def)) },
    files: { opener: (ext: string, def: FileOpenerDef) => track(fileOpeners.register(ext, def)), projectFormat: (id: string, def: ProjectFormatDef) => track(projectFormats.register(id, def)), projectExtra: (id: string, def: ProjectExtraDef) => track(projectExtras.register(id, def)), browserCache: (id: string, def: BrowserCacheDef) => track(browserCaches.register(id, def)) },
    properties: { addSection: (cat: string, def: PropertySectionDefinition) => track(propertySections.add(cat, def)) },
    settings: { addDialog: (def: SettingsDialogEntry) => track(settingsDialogs.add(def)), addSection: (def: SettingsSectionDefinition) => track(settingsSections.add(def)) },
    contextMenu: { add: (fn: Arg<Declared['contextMenu']['add'], 0>) => track(contextMenus.add(fn)) },
    panels: reg(panels),
    display: { registerItem: (t: string, def: DisplayItemDef) => track(displayItems.register(t, def)) },
    nested: reg(nested),
    selection: reg(selectionKinds),
    annotations: {
      ...reg(annotations),
      register: (cat: string, draw: AnnotationDraw, { reads }: { reads?: AnnotationReads } = {}) => {
        const offs = [annotations.register(cat, draw)];
        if (reads) offs.push(annotationReads.register(cat, reads));
        return track(() => { for (const off of offs) off(); });
      },
    },
    legends: reg(legendKinds),
    colourFill: { subject: (cat: string, def: ColourFillSubjectDef) => track(fillSubjects.register(cat, def)) },
    keynotes: { list: (def: Arg<Declared['keynotes']['list'], 0>) => track(keynoteLists.register('list', def)) },
    schedules: { ...reg(schedules), filter: (fn: Arg<Declared['schedules']['filter'], 0>) => track(scheduleFilters.add(fn)), action: (def: ScheduleActionDef) => track(scheduleActions.add(def)) },
    views: {
      registerKind: (kind: string, def: ViewKindDef) => track(viewKinds.register(kind, def)),
      output: (kind: string, def: ViewOutputDef) => track(viewOutputs.add(kind, def)),
      explorerItem: (kind: string, def: ExplorerItemDef) => track(explorerItems.add(kind, def)),
      standardSetting: (def: StandardSettingDef) => track(standardSettings.add(def)),
      onDelete: (fn: Arg<Declared['views']['onDelete'], 0>) => track(viewDeleted.add(fn)),
      registerPlanKind: (sub: string, def: PlanKindDef) => track(planKinds.register(sub, def)),
      overlay3d: (def: Overlay3dDef) => track(overlays3d.add(def)),
      overlay2d: (fn: Arg<Declared['views']['overlay2d'], 0>) => track(overlays2d.add(fn)),
      drawnFrom: (fn: Arg<Declared['views']['drawnFrom'], 0>) => track(drawnFrom.add(fn)),
      object3d: (cat: string, def: Object3dDef) => track(objects3d.register(cat, def)),
      markers3d: (fn: Arg<Declared['views']['markers3d'], 0>) => track(markers3d.add(fn)),
      scene3d: (fn: Arg<Declared['views']['scene3d'], 0>) => track(scene3dStyles.add(fn)),
      workPlane: (def: WorkPlaneDef) => track(viewWorkPlanes.register('plane', def)),
      sun: (fn: Arg<Declared['views']['sun'], 0>) => track(sunStudies.add(fn)),
      graphics: (fn: Arg<Declared['views']['graphics'], 0>) => track(viewGraphicsRules.add(fn)),
    },
    project: { location: (fn: Arg<Declared['project']['location'], 0>) => track(projectLocations.add(fn)), opening: (fn: Arg<Declared['project']['opening'], 0>) => track(projectOpening.add(fn)) },
    objects: { runtime: (def: Arg<Declared['objects']['runtime'], 0>) => track(objectsRuntime.register('runtime', def)) },
    ifc: { export: { ...reg(ifcExport), element: (cat: string, fn: Arg<Declared['ifc']['export']['element'], 1>) => track(ifcElements.register(cat, fn)) }, import: reg(ifcImport), psets: reg(ifcPsets) },
    ops: {
      onCopy: (cat: string, fn: Arg<Declared['ops']['onCopy'], 1>) => track(onCopy.add(cat, fn)),
      onDelete: (cat: string, fn: Arg<Declared['ops']['onDelete'], 1>) => track(onDelete.add(cat, fn)),
      onMove: (cat: string, fn: Arg<Declared['ops']['onMove'], 1>) => track(onMove.add(cat, fn)),
      transform: (cat: string, fn: Arg<Declared['ops']['transform'], 1>) => track(transforms.add(cat, fn)),
      raise: (cat: string, fn: Arg<Declared['ops']['raise'], 1>) => track(raises.register(cat, fn)),
      onEdit: (cat: string, fn: Arg<Declared['ops']['onEdit'], 1>) => track(editors.add(cat, fn)),
      clip: (cat: string, def: ClipDef) => track(clips.register(cat, def)),
      stamp: (fn: Arg<Declared['ops']['stamp'], 0>) => track(stamps.add(fn)),
      settle: (fn: Arg<Declared['ops']['settle'], 0>, { order = 100 }: { order?: number } = {}) => track(settlers.add(Object.assign((doc: Doc, regen: Regen, tx: Arg<Arg<Declared['ops']['settle'], 0>, 2>) => fn(doc, regen, tx), { order }))),
    },
    integrity: { register: (fn: Arg<Declared['integrity']['register'], 0>) => track(integrityChecks.add(fn)) },
    sample: { contribute: (fn: Arg<Declared['sample']['contribute'], 0>, { order = 1000 }: { order?: number } = {}) => track(sampleParts.add({ run: fn, order })) },
    icons: { register: (name: string, body: string) => track(addIcon(name, body)) },
    whatsNew: {
      notes: (list: [entry: string, at: number, text: string][]) => { for (const [entry, at, text] of list) track(whatsNewNotes.add({ entry, at, text, plugin: plugin.id })); },
      entry: ({ id, date, title, items = [] }: WhatsNewEntry) => {
        track(whatsNewEntries.register(id, { id, date, title, count: items.length, plugin: plugin.id }));
        items.forEach((text, at) => { track(whatsNewNotes.add({ entry: id, at, text, plugin: plugin.id })); });
      },
    },
    starters: reg(starters),
    actions: {
      register: (id: string, def: ActionDef) => track(actions.register(id, { plugin: plugin.id, ...def })),
      run: actions.run, list: actions.list, has: actions.has, why: actions.why,
      guards: { register: (fn: Arg<typeof actions.guards.register, 0>) => track(actions.guards.register(fn)) },
    },
  };
  for (const [name, make] of Object.entries(extra)) (api as Record<string, unknown>)[name] = make(track, plugin);
  return { api, disposers };
}
