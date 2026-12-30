# The plugin API, name by name

What a plugin may import from this repository besides the `api` its `activate()` is given (docs/PLUGINS.md,
What a plugin imports), in two parts:

- **Stable**: `src/plugin.js`, with the `api` itself and the types of `src/plugin-api/`. Each name keeps its name
  and its meaning; taking one out or changing what it means is a breaking release (CONTRIBUTING.md, Versions and
  releases).
- **Provisional**: the modules of `src/plugin/`, the plugins' `public.js`, and the helpers of `src/core/` that hold
  no state (`geom.js`, `vec3.js`, `clip.js`, `units.js`), imported from where they are: what the plugins kept here use of the core
  and of each other. A plugin may import them, but any release may change them. A name moves to the stable part by a
  change to `src/plugin.js`, reviewed as a change to the plugin API.

The stable part alone does not make a plugin like the example (`plugins/example-kiosks`): it uses provisional names
too, listed at the end.

Written by `node tools/plugin-api.mjs --write`; tests/plugin_module.mjs checks it is current.

## `src/plugin.js` (stable)

- `actions` (`src/kernel/actions.js`)
- `app` (`src/ctx.js`)
- `checkSchema` (`src/kernel/actions.js`): Checks `value` against a JSON Schema (the part of it actions use), and that every number in it is finite.
- `commands` (`src/kernel/commands.js`)
- `fromBase64` (`src/kernel/blobs.js`)
- `grouped` (`src/kernel/registries.js`): Several values per key, in the order they were added.
- `keyed` (`src/kernel/registries.js`): One value per key.
- `lazy` (`src/kernel/commands.js`): For commands whose code loads on first run.
- `lazyTool` (`src/kernel/commands.js`): run = lazyTool(() => import('./tool.js'), 'MyTool', ...args).
- `listed` (`src/kernel/registries.js`): Any number of values, in the order they were added.
- `mirror` (`src/kernel/registries.js`): Keep a plain object in step with a keyed registry.
- `toBase64` (`src/kernel/blobs.js`)

## `src/plugin/geometry.js` (provisional)

- `noticing` (`src/core/failures.js`): Runs fn, adding to `told` what failed in part while it ran (and not what a listener nested in it heard).
- `partFailed` (`src/core/failures.js`): Part of a result could not be worked out.
- `partsFor` (`src/geometry/solids.js`): From whatever its class registered (solids.register(cat, fn(el, geo, detail) -> parts) in src/kernel/api.js), unless another plugin answers for this one (sol...
- `prism` (`src/geometry/solids.js`)
- `profileRing` (`src/geometry/sweep3d.js`): Cross-section ring in profile coordinates (x along u, y along v).
- `Regen` (`src/geometry/regen.js`)
- `rotAxis` (`src/geometry/sweep3d.js`): Rotate vector p about unit axis k by angle a (Rodrigues).
- `runFrame` (`src/geometry/sweep3d.js`): Frame of a straight run.
- `sig` (`src/geometry/regen.js`)
- `slice` (`src/geometry/solids.js`): Slice triangle soup with plane (p0, nrm).
- `soupVolume` (`src/geometry/solids.js`): Signed volume of a closed triangle soup (positive when the normals face outwards).
- `straightStations` (`src/geometry/sweep3d.js`): A straight piece from P to Q with frame f.
- `sweep` (`src/geometry/solids.js`): Sweep a 2D profile (x, y) between two placements given by map(x, y, s) with s in {0, 1}.
- `sweepPath` (`src/geometry/sweep.js`): Pieces of a sweep.
- `sweepTriangles` (`src/geometry/sweep.js`): Triangle soup (flat [x, y, z, ...]) of a sweep.
- `v3` (`src/geometry/sweep3d.js`)
- `wallFrame` (`src/geometry/regen.js`): Point and frame on a wall's centre line at distance u from its start (for inserts, IFC openings).
- `wallProject` (`src/geometry/regen.js`): Project a plan point onto a wall's centre line.
- `wallSection` (`src/geometry/regen.js`): A wall's plan at height z, in the shape of its geometry (poly, layer bands, corners, offsets, thickness), for plan cuts and inserts.
- `Arc` (type, `src/core/arcs.js`): An arc of a location line.
- `Box` (type, `src/geometry/solids.js`): An extent in plan.
- `Box3` (type, `src/geometry/solids.js`): An extent in plan and in height.
- `Contour` (type, `src/geometry/tin.js`): The contours at one height.
- `Detail` (type, `src/geometry/solids.js`): How finely a view asks for an element's parts.
- `Frame` (type, `src/geometry/sweep3d.js`): The axes of a section along a run.
- `Geo` (type, `src/geometry/regen.js`): An element's geometry.
- `GeoMods` (type, `src/geometry/regen.js`): What other classes change about an element's geometry (regen.modify).
- `GradeRegion` (type, `src/geometry/tin.js`): A pad or a road formation to grade into the ground (grade).
- `Layer` (type, `src/geometry/regen.js`): A layer of a type (a wall's, a slab's, a roof's).
- `PartData` (type, `src/geometry/solids.js`): A mesh in one material as plain data.
- `RegionGeo` (type, `src/geometry/regen.js`): The geometry of an element placed in an enclosed region, a room or a space (Regen.regionGeo).
- `Shape` (type, `src/geometry/solids.js`): A shape in plan.
- `Soup` (type, `src/geometry/solids.js`): Triangles as one flat list.
- `Station` (type, `src/geometry/sweep3d.js`): A station of a sweep.
- `Sweep` (type, `src/geometry/sweep.js`): A sweep.
- `SweepExtrusion` (type, `src/geometry/sweep.js`): A segment of a sweep as an extrusion (sweepExtrusions).
- `SweepOptions` (type, `src/geometry/sweep.js`): How a section is swept.
- `Tin` (type, `src/geometry/tin.js`): A TIN (buildTIN).
- `TinSurface` (type, `src/geometry/tin.js`): Triangles on points [x, y, z].
- `Vec2` (type, `src/geometry/solids.js`): A point or a vector in plan.
- `Vec3` (type, `src/geometry/solids.js`): A point or a vector in space.
- `WallArc` (type, `src/geometry/regen.js`): A wall's arc, with the radii of its centre line (rc) and of its left and right faces (rL, rR).
- `WallBase` (type, `src/geometry/regen.js`): A wall's base (wallBase in plugins/arch-walls) as the wall helpers here read it.
- `WallCorners` (type, `src/geometry/regen.js`): A wall's end corners.
- `WallGeo` (type, `src/geometry/regen.js`): A wall's geometry as the wall helpers read it.
- `WallLean` (type, `src/geometry/regen.js`): How a wall's faces lean (plugins/arch-walls).
- `WallLocation` (type, `src/geometry/regen.js`): Where a wall's location line is.
- `WallTaperEnd` (type, `src/geometry/regen.js`): A wall whose faces lean, at its bottom or its top.

## `src/plugin/io.js` (provisional)

- `arcPoints` (`src/io/dxf.js`)
- `bool` (`src/io/ifcValues.js`)
- `E` (`src/io/ifcValues.js`)
- `fx` (`src/io/ifcMath.js`)
- `highOf` (`src/io/ifcMath.js`)
- `I` (`src/io/ifcValues.js`)
- `ident` (`src/io/ifcValues.js`)
- `IDENT` (`src/io/ifcMath.js`): Rigid frame { o, x, y, z }.
- `ifcGuid` (`src/io/ifcValues.js`): 22-character IFC GlobalId (compressed 128-bit UUID) from any seed string.
- `label` (`src/io/ifcValues.js`)
- `lowOf` (`src/io/ifcMath.js`): Smallest and largest of a list of numbers (Math.min(...list) throws on very long lists.
- `packProject` (`src/io/projectFile.js`): The project (what Doc.toJSON gives) as a file.
- `pickFileToOpen` (`src/io/save.js`): Ask for a file to open.
- `PSET_PREFIX` (`src/io/ifcValues.js`): Every property set the app writes uses this prefix (psetName('MEP') is 'openCUBE_MEP').
- `psetName` (`src/io/ifcValues.js`)
- `readProject` (`src/io/projectFile.js`): The project JSON of a file packProject wrote.
- `real` (`src/io/ifcValues.js`)
- `round1` (`src/io/ifcMath.js`)
- `round2` (`src/io/ifcMath.js`)
- `round6` (`src/io/ifcMath.js`)
- `saveFile` (`src/io/save.js`): Download a file.
- `T` (`src/io/ifcValues.js`)
- `unpack` (`src/io/save.js`): A picked file as it is, or the first file inside it with one of `exts` when it is a .zip.
- `zipFiles` (`src/io/zip.js`): A ZIP (stored, no compression) of files given as { name, text } or { name, data.
- `CadEntity` (type, `src/io/dxf.js`): A 2D primitive parseDXF gives, in mm (arcs in radians, counter-clockwise).
- `Frame` (type, `src/io/ifcMath.js`): A rigid frame.
- `Vec` (type, `src/io/ifcMath.js`): A point or a direction as these helpers take them.

## `src/plugin/model.js` (provisional)

- `acceptFormat` (`src/model/doc.js`): Read project JSON that names the format id `id` as a project (a plugin's file format).
- `addLevel` (`src/model/ops.js`)
- `angleP` (`src/model/params.js`)
- `boolP` (`src/model/params.js`)
- `catLabel` (`src/model/categories.js`): What a class is called.
- `catOf` (`src/model/categories.js`): The class an element shows, hides, schedules and exports as.
- `CATS` (`src/model/categories.js`): Every class that is registered.
- `copyElements` (`src/model/ops.js`)
- `deleteElements` (`src/model/ops.js`)
- `Doc` (`src/model/doc.js`)
- `entryIn` (`src/core/lists.js`): The value under key in map, made by make() and kept there when there is none yet (entryIn(byHost, id, () => []).push(e)).
- `familyAliases` (`src/model/migrate.js`): The object names a lookup should accept for `family`.
- `fillColour` (`src/model/colourFill.js`): An element's fill in a plan view, or null.
- `filterHidden` (`src/model/overrides.js`): Elements a view's filters hide (as last worked out by viewGraphics for this view record).
- `hasEnds` (`src/model/fields.js`): Whether an element has its two ends, a and b (a wall, a beam, a grid, a dimension).
- `hasPoint` (`src/model/fields.js`): Whether an element has its point, p (a column, a component, a tag).
- `hostOf` (`src/model/hosts.js`): The element's host.
- `hostsOf` (`src/model/hosts.js`): The hosts of an element.
- `IDENT` (`src/model/params.js`)
- `isProjectJSON` (`src/model/doc.js`): Whether this is a project's JSON by what it says it is (its format).
- `items` (`src/model/records.js`): The items of a kind, in their order.
- `lenP` (`src/model/params.js`)
- `levelP` (`src/model/params.js`)
- `listToItems` (`src/model/records.js`): For a plugin's migrate.
- `MATERIALS` (`src/model/catalog.js`)
- `mirrorElements` (`src/model/ops.js`)
- `moveElements` (`src/model/ops.js`): Move elements, keeping wall and beam joins.
- `newProject` (`src/model/template.js`)
- `nextMark` (`src/model/ops.js`)
- `pasteToLevels` (`src/model/ops.js`)
- `patchItem` (`src/model/records.js`): Change some fields of an item (inside a transaction).
- `planView` (`src/model/views.js`)
- `putItem` (`src/model/records.js`): Make an item's record these fields (inside a transaction), writing only what changed.
- `raiseBaseTop` (`src/model/ops.js`): Through its Base Offset, and its Top Offset where its top is tied to a storey (a wall, a column, a stair).
- `raiseElements` (`src/model/ops.js`): Raise or lower model elements by dz through each class's own offsets, turning a vertical move in an elevation into Base/Top Offset, Sill Height and so on.
- `raiseEnds` (`src/model/ops.js`): Through the heights of its two ends, offA and offB (a beam, a duct).
- `raiseField` (`src/model/ops.js`): Through one field of its own, which is def where it has none.
- `registerSettingsRecord` (`src/model/projectJson.js`): Names the record a key of the project's settings is kept in, as SETTINGS_RECORDS names those of this edition.
- `removeItem` (`src/model/records.js`): Take an item out (inside a transaction).
- `ro` (`src/model/params.js`)
- `rotateElements` (`src/model/ops.js`)
- `scheduleView` (`src/model/views.js`)
- `sectionView` (`src/model/views.js`)
- `setItems` (`src/model/records.js`): Make the items of a kind these, in this order (inside a transaction).
- `setOpeningView` (`src/model/openingView.js`): Make a view the opening view, or clear it (null).
- `subRef` (`src/model/nested.js`): One element inside another, as a selection id.
- `textP` (`src/model/params.js`)
- `tLen` (`src/model/params.js`): (exported for the type settings plugins register) (min.
- `tMat` (`src/model/params.js`)
- `tText` (`src/model/params.js`)
- `TYPE_IDENT` (`src/model/params.js`)
- `uniqueName` (`src/model/ops.js`)
- `view3d` (`src/model/views.js`)
- `viewLinkParams` (`src/model/viewLinks.js`): A view's Properties with what this module adds.
- `viewParams` (`src/model/params.js`)
- `withNewFamily` (`src/model/migrate.js`): "Basic Wall - Generic - 200mm" -> "Wall - Generic - 200mm".
- `Choice` (type, `src/model/params.js`): A choice of a property of kind 'enum'.
- `Coll` (type, `src/model/doc.js`): The name of a collection.
- `DisplayItem` (type, `src/model/overrides.js`): An item of a display list (src/views/display.js).
- `DraftOf` (type, `src/model/doc.js`): A record to add.
- `ElementRec` (type, `src/model/doc.js`): An element.
- `FieldDef` (type, `src/model/params.js`): A column a schedule can have (and a field filters and colour fills read).
- `Identity` (type, `src/model/doc.js`): Who makes a document.
- `LevelRec` (type, `src/model/doc.js`): A storey.
- `Linear` (type, `src/model/fields.js`): A record drawn as a line whose two ends are there (an element, a section view).
- `MaterialRec` (type, `src/model/doc.js`): A material.
- `Param` (type, `src/model/params.js`): A row of Properties or Type Settings, for a record R (an element, a type or a view).
- `ParamCtx` (type, `src/model/params.js`): What a property and a schedule column read besides the record.
- `Patch` (type, `src/model/ops.js`): Fields to write on a record, by name (a field given as undefined is taken out).
- `PatchOf` (type, `src/model/doc.js`): Fields to write on a record.
- `Placed` (type, `src/model/fields.js`): An element placed at one point whose point is there.
- `ProjectData` (type, `src/model/doc.js`): A project as JSON (toJSON, and what load reads).
- `Pt` (type, `src/model/ops.js`): A point or a vector in plan, in millimetres.
- `PtMap` (type, `src/model/ops.js`): A map of points in plan onto points in plan.
- `Rec` (type, `src/model/doc.js`): A record of any collection.
- `RecOf` (type, `src/model/doc.js`): The record a collection holds.
- `TypeRec` (type, `src/model/doc.js`): A type.
- `UndoStep` (type, `src/model/doc.js`): A step of the undo and redo stacks.
- `ViewRec` (type, `src/model/doc.js`): A view.
- `XfOpts` (type, `src/model/ops.js`): How xfEl turns or mirrors an element besides mapping its points.

## `src/plugin/tools.js` (provisional)

- `draftingHint` (`src/tools/draw.js`): What a drafting tool says where it does not work.
- `draftsIn` (`src/tools/draw.js`): Do the 2D drafting tools (lines, text, hatch, leaders) work in a view of this kind? Plans, sections, 2D views, legends, and a plugin's kind that says so (dra...
- `opt` (`src/tools/tool.js`): Helpers for option bar controls.
- `outerLoops` (`src/tools/sketch.js`): Outer loops with the loops inside them as holes, largest first.
- `PointTool` (`src/tools/place.js`)
- `SKETCH` (`src/tools/sketch.js`)
- `SketchTool` (`src/tools/sketch.js`)
- `Tool` (`src/tools/tool.js`)
- `viewWorkPlane` (`src/kernel/api.js`): The working plane of views, or null when no plugin brings it.
- `Grip` (type, `src/tools/select.js`): A control of the one selected element in a view.
- `OverlayGfx` (type, `src/tools/tool.js`): What a tool draws its overlay with, in the view's coordinates (src/views/canvasView.js, overlayGfx).
- `SketchKind` (type, `src/tools/sketch.js`): A kind of sketch (api.sketch.registerKind).
- `SketchLine` (type, `src/tools/sketch.js`): A sketch line.
- `SketchLoop` (type, `src/tools/sketch.js`): A closed loop of sketch lines.
- `SketchShape` (type, `src/tools/sketch.js`): What a sketch's lines make (loops()).
- `ToolTab` (type, `src/tools/sketch.js`): The ribbon tab a tool brings while it runs, as the ribbon takes it (src/ui/ribbon.js, refreshContext).
- `View3dController` (type, `src/tools/tool.js`): A 3D view's controller, as tools that work in one use it.
- `ViewController` (type, `src/tools/tool.js`): A view's controller as the app's tools use it.

## `src/plugin/ui.js` (provisional)

- `APP_NAME` (`src/ui/brand.js`): Branding.
- `branding` (`src/ui/brand.js`): The branding taken.
- `BUILD` (`src/ui/brand.js`): Version, commit and build date, where a build of the site stamps them in the page.
- `byId` (`src/ui/dom.js`): The page's element with that id.
- `check` (`src/ui/widgets.js`)
- `confirm` (`src/ui/dialogs.js`)
- `ctx2d` (`src/ui/dom.js`): A canvas's 2D drawing context.
- `describe` (`src/ui/hovercard.js`): What an element is, for the card.
- `download` (`src/ui/widgets.js`)
- `dragMode` (`src/ui/controls.js`): Whether a drag orbits or pans, or neither.
- `esc` (`src/ui/widgets.js`): Text made safe to put in HTML.
- `h` (`src/ui/widgets.js`): Makes an element of a tag, its attributes (ElementAttrs) and its children (nodes, or text).
- `icon` (`src/ui/icons.js`): White fills take the theme's paper colour, so icons work in dark mode.
- `idCard` (`src/ui/propsheet.js`): The identity card over a property sheet.
- `listbox` (`src/ui/widgets.js`): Makes a list whose rows are picked with a click a list box the keyboard uses too (WAI-ARIA listbox).
- `m2` (`src/ui/widgets.js`)
- `modal` (`src/ui/dialogs.js`)
- `note` (`src/ui/props.js`)
- `numIn` (`src/ui/widgets.js`)
- `part` (`src/ui/dom.js`): The element under root that sel finds (root.querySelector(sel)).
- `pct` (`src/ui/widgets.js`)
- `pickFile` (`src/ui/widgets.js`)
- `PREFS_KEY` (`src/ui/theme.js`)
- `progressPanel` (`src/ui/busy.js`): A progress panel.
- `row` (`src/ui/widgets.js`)
- `select` (`src/ui/widgets.js`)
- `shell` (`src/ctx.js`): The interface, for code that runs only once the app has started (a tool, a command, a panel, a dialog).
- `textIn` (`src/ui/widgets.js`)
- `viewIcon` (`src/ui/shell.js`)
- `viewKindLabel` (`src/ui/props.js`)
- `viewTitle` (`src/ui/shell.js`)
- `wheelMove` (`src/ui/controls.js`): What a turn of the wheel does.
- `ViewController` (type, `src/ui/shell.js`): A view's controller as the shell and the window layout drive it (what views.registerKind's controller(viewId) makes).

## `src/plugin/views.js` (provisional)

- `BLACK` (`src/views/display.js`)
- `canvasBg` (`src/views/painter.js`)
- `CanvasView` (`src/views/canvasView.js`)
- `cloudPoints` (`src/views/annoDraw.js`): The scalloped outline of a cloud around `pts` (a closed polygon), with arcs about `arc` long.
- `drawnKey` (`src/kernel/api.js`): What the views' drawings depend on besides the project's records (views.drawnFrom), as one key.
- `drawPlainAnnotations` (`src/views/annoDraw.js`): The view's own annotations for views without a model (2D views, legends, sheets).
- `elementShown` (`src/views/display.js`): Element visibility in a view, including hide-in-view and temporary hide/isolate.
- `faceHit` (`src/views/pick3d.js`): The model point and outward normal of the face under (sx, sy) in a 3D view or a section.
- `frameOf` (`src/views/paper.js`)
- `indexById` (`src/views/planView.js`)
- `isCatVisible` (`src/views/display.js`)
- `isDarkCanvas` (`src/views/painter.js`)
- `keptPlans` (`src/views/display.js`): Plans kept by view, for what draws the plans of other views (sheets, the walk view's map, Tag All).
- `OVERRIDES_AT` (`src/views/display.js`): A plan is assembled from passes, planDisplay.register(key, def) in src/kernel/api.js, run by `order`.
- `paintItems` (`src/views/painter.js`)
- `paintViewport` (`src/views/paper.js`): Paint one viewport.
- `projector` (`src/views/paper.js`): Projected edges for viewports drawn as lines.
- `screenRay` (`src/views/pick3d.js`): The ray under (sx, sy) in a 3D view.
- `sectionGeometry` (`src/views/display.js`): Placement of a section/elevation view in plan.
- `tagContent` (`src/views/annotations.js`): A tag's anchor, label lines and shape, as the class of its element says them (`tag` in its definition), or null when the element is gone or its class says no...
- `viewKinds` (`src/kernel/api.js`): views.registerKind(kind, { controller(viewId) -> the view's controller, params(view, { name, opening, scale, detail, vg, style, workPlane }) -> [param], paper.
- `viewportInfo` (`src/views/paper.js`): Size and content of a placed view.
- `viewportPaperItems` (`src/views/paper.js`): A placed view's content as items in paper millimetres, moved and scaled onto the paper (a plan clipped to its clipping), added to `out`.
- `viewRange` (`src/views/display.js`)
- `Camera` (type, `src/views/scene3d.js`): A three.js camera.
- `DisplayList` (type, `src/views/display.js`): A display list as a 2D view draws it, picks from it and snaps to it.
- `Edges` (type, `src/views/scene3d.js`): An element's edges.
- `GroupOf` (type, `src/views/scene3d.js`): A Group that holds only objects of one kind (its children).
- `Hit` (type, `src/views/canvasView.js`): An element under the pointer (hitTest).
- `Item` (type, `src/views/painter.js`): An item of a display list.
- `Mesh` (type, `src/views/scene3d.js`): A three.js Mesh, or an InstancedMesh (one shape drawn at many places).
- `PaintContext` (type, `src/views/painter.js`): What items are painted on.
- `Paper` (type, `src/views/annoDraw.js`): Paper millimetres in view units, at the view's scale.
- `PickView` (type, `src/views/pick3d.js`): A view's controller as picking reads it.
- `PlanCamera` (type, `src/ctx.js`): Where a plan, section or drafting view looks.
- `PlanContext` (type, `src/views/display.js`): What a pass draws with (ctx).
- `PtFn` (type, `src/views/display.js`): Adds a point to snap to.
- `Push` (type, `src/views/painter.js`): Adds an item to the display list being drawn (what it gives back is not read).
- `SectionGeometry` (type, `src/views/display.js`): Where a section or elevation is in plan.
- `SheetRef` (type, `src/views/annoDraw.js`): Where a view is placed.
- `Snap` (type, `src/views/canvasView.js`): What snap() found.
- `Snaps` (type, `src/views/display.js`): What a display list snaps to.
- `SnapSeg` (type, `src/views/display.js`): A line snapped to (nearest point, perpendicular, intersections).
- `Temp` (type, `src/views/display.js`): What is hidden or isolated in a view for the while (Temporary Hide/Isolate).
- `ViewRange` (type, `src/views/display.js`): A plan's heights, in mm above the project's zero.

## `plugins/annotate-dimensions/public.js` (provisional)

- `constraints` (`plugins/annotate-dimensions/constraints.js`): Locked lengths and equal spacing (EQ), filled in by a plugin that brings them, when it starts.
- `dimLayout` (`plugins/annotate-dimensions/layout.js`)

## `plugins/annotate-drafting/public.js` (provisional)

- `ARROWS` (`plugins/annotate-drafting/leaders.js`)
- `drawTagLeader` (`plugins/annotate-drafting/notes.js`): A tag's leader.
- `legendLayout` (`plugins/annotate-drafting/legend.js`): The legend's content as { items, w, h } in paper mm (top-left at 0,0).
- `legendView` (`plugins/annotate-drafting/views.js`): A legend.
- `newLegend`: (the legend dialog's module loads when it is first wanted)
- `noteGrips` (`plugins/annotate-drafting/annoTools.js`): Grips of a selected tag (its arrow end and elbow.
- `tableItems` (`plugins/annotate-drafting/legend.js`): A table.
- `TAG_LEADER_PROPS` (`plugins/annotate-drafting/leaders.js`): Extra properties of tags (after Leader Line).

## `plugins/arch-walls/public.js` (provisional)

- `wallBase` (`plugins/arch-walls/geom.js`): Straight walls.

## `plugins/civil-terrain/public.js` (provisional)

- `civilClass` (`plugins/civil-terrain/classes.js`)
- `civilContent` (`plugins/civil-terrain/catalog.js`): What a civil plugin brings to a project.
- `CivilPointTool` (`plugins/civil-terrain/tools.js`)
- `civilSketch` (`plugins/civil-terrain/classes.js`): What a command runs to start a sketch in a plan or 3D view.
- `civilTool` (`plugins/civil-terrain/classes.js`): What a command runs to start a tool.
- `ensureCivil` (`plugins/civil-terrain/catalog.js`): Add any missing civil materials, types and defaults (inside the caller's transaction or its own).
- `G_CIV` (`plugins/civil-terrain/params.js`)
- `G_CON` (`plugins/civil-terrain/params.js`)
- `G_DIM` (`plugins/civil-terrain/params.js`)
- `geo` (`plugins/civil-terrain/params.js`)
- `IDENT` (`plugins/civil-terrain/params.js`)
- `len` (`plugins/civil-terrain/params.js`)
- `level` (`plugins/civil-terrain/params.js`)
- `onStorey` (`plugins/civil-terrain/sketchKinds.js`)
- `rl` (`plugins/civil-terrain/catalog.js`): Reduced level in metres, the way civil drawings label elevations.
- `ro` (`plugins/civil-terrain/params.js`)
- `rot` (`plugins/civil-terrain/params.js`)
- `sitePlanner` (`plugins/civil-terrain/tools.js`): Site plans come from whichever plugin offers them.
- `terrainRegions` (`plugins/civil-terrain/terrain.js`): What grades a terrain.
- `topoVolumes` (`plugins/civil-terrain/terrain.js`): Earthworks between the existing and graded surfaces (mm³), computed on demand.
- `toSitePlan` (`plugins/civil-terrain/tools.js`): Put the user in a plan that shows deep or tall civil work.
- `typeId` (`plugins/civil-terrain/sketchKinds.js`): The type new elements of a class get.
- `typeOf` (`plugins/civil-terrain/params.js`)

## `plugins/families-runtime/public.js` (provisional)

- `addForm` (`plugins/families-runtime/inplace.js`)
- `createInPlace` (`plugins/families-runtime/inplace.js`): A new custom object with an empty definition (inside doc.run).
- `evaluate` (`plugins/families-runtime/expr.js`): lookup(name) -> value (number | boolean | string).
- `evaluateFamily` (`plugins/families-runtime/build.js`): Full evaluation of a family for a set of input values.
- `formulaEditing` (`plugins/families-runtime/formulas.js`)
- `isPlainNumber` (`plugins/families-runtime/expr.js`): True when a field is a literal number (so it can be dragged/edited directly).
- `leaveOut` (`plugins/families-runtime/sample.js`): Leaves elements out of the plans, sections and elevations a project has.
- `paramNames` (`plugins/families-runtime/build.js`)
- `plantHedge` (`plugins/families-runtime/sample.js`): A clipped hedge, w along x and d along y.
- `plantTree` (`plugins/families-runtime/sample.js`): A tree of a height.
- `profileLoops` (`plugins/families-runtime/forms.js`): A sweep's profile from its spec.
- `resolveValues` (`plugins/families-runtime/build.js`): Resolve every parameter for a set of input values (type values + instance values).
- `FamilyDraft` (type, `plugins/families-runtime/build.js`): An object definition that may not be in a project yet.
- `ProfileSpec` (type, `plugins/families-runtime/forms.js`): A sweep's profile as its kind and sizes.

## `plugins/massing-modelling/public.js` (provisional)

- `applyAction` (`plugins/massing-modelling/assist.js`): Apply a review action { mass, param, number, text } to the document.
- `bufferPath` (`plugins/massing-modelling/geom.js`): A polyline buffered to a band of width W.
- `common` (`plugins/massing-modelling/sketchKinds.js`)
- `doc` (`plugins/massing-modelling/ui.js`)
- `ensureMassing` (`plugins/massing-modelling/catalog.js`)
- `findMass` (`plugins/massing-modelling/assist.js`): A mass named by id or name.
- `finishPath` (`plugins/massing-modelling/sketchKinds.js`)
- `footprintOf` (`plugins/massing-modelling/geom.js`): The footprint of a mass.
- `G_AREA` (`plugins/massing-modelling/params.js`)
- `G_CON` (`plugins/massing-modelling/params.js`)
- `G_CTX` (`plugins/massing-modelling/params.js`)
- `G_ID` (`plugins/massing-modelling/params.js`)
- `G_ZON` (`plugins/massing-modelling/params.js`)
- `geo` (`plugins/massing-modelling/params.js`)
- `len` (`plugins/massing-modelling/params.js`)
- `MASS_FIELDS` (`plugins/massing-modelling/params.js`)
- `MASS_FLOOR_FIELDS` (`plugins/massing-modelling/params.js`)
- `massFloorRows` (`plugins/massing-modelling/params.js`): One row per floor of every mass (the "Mass Floors" schedule).
- `massGeo` (`plugins/massing-modelling/geom.js`)
- `massingIfc` (`plugins/massing-modelling/ifc.js`)
- `massingMaterials` (`plugins/massing-modelling/catalog.js`): Materials a massing plugin brings to a project.
- `massingSettings` (`plugins/massing-modelling/catalog.js`): The project's massing settings with every default filled in (functions merged by id, so custom functions sit after the built-in ones and edited built-ins kee...
- `needView` (`plugins/massing-modelling/ui.js`)
- `num` (`plugins/massing-modelling/params.js`)
- `obb` (`plugins/massing-modelling/geom.js`): Oriented frame of a polygon from its longest edge.
- `orient` (`plugins/massing-modelling/geom.js`)
- `Part` (`plugins/massing-modelling/solids.js`)
- `pathPrompt` (`plugins/massing-modelling/sketchKinds.js`): Kinds drawn as a path.
- `perLoop` (`plugins/massing-modelling/sketchKinds.js`): One element per outer loop, with the loops inside it as holes.
- `prismPart` (`plugins/massing-modelling/solids.js`)
- `redrawn` (`plugins/massing-modelling/ui.js`): What else is brought up to date when the massing is drawn again.
- `ro` (`plugins/massing-modelling/params.js`)
- `selMasses` (`plugins/massing-modelling/ui.js`)
- `settingsRows` (`plugins/massing-modelling/settings.js`)
- `settingsTabs` (`plugins/massing-modelling/settings.js`)
- `sheet` (`plugins/massing-modelling/solids.js`): A plan shape lifted to z = zf(p) (top, facing up) — `down` flips it to face down.
- `sig` (`plugins/massing-modelling/geom.js`)
- `siteSet` (`plugins/massing-modelling/catalog.js`): Whether the project's site has been set (its latitude and longitude entered).
- `sketch` (`plugins/massing-modelling/ui.js`)
- `SPACE_AREA` (`plugins/massing-modelling/catalog.js`)
- `stackOf` (`plugins/massing-modelling/geom.js`)
- `STRUCTURES` (`plugins/massing-modelling/catalog.js`): Upfront embodied carbon (A1–A5) of the whole building per m² GFA, by structure.
- `text` (`plugins/massing-modelling/params.js`)
- `TYPOLOGIES` (`plugins/massing-modelling/catalog.js`): Footprint generators.

## `plugins/mep-core/public.js` (provisional)

- `COMP_CATS` (`plugins/mep-core/catalog.js`)
- `DOMAIN_OF` (`plugins/mep-core/catalog.js`): For each class of run.
- `ensureMEP` (`plugins/mep-core/catalog.js`): Add any missing MEP materials, types and defaults (inside the caller's transaction or its own).
- `isMEP` (`plugins/mep-core/catalog.js`)
- `mepClass` (`plugins/mep-core/classes.js`)
- `mepMaterials` (`plugins/mep-core/catalog.js`): Every MEP material.
- `mepTool` (`plugins/mep-core/classes.js`): What a command runs to start a tool.
- `networkSteps` (`plugins/mep-core/network.js`): More worked out on a network once it is built.
- `planOpeners` (`plugins/mep-core/tools.js`): Before placing something at elevation z (absolute).
- `RUN_CATS` (`plugins/mep-core/catalog.js`): The classes of MEP element there are.

## `plugins/object-editor/public.js` (provisional)

- `formulas` (`plugins/object-editor/formulas.js`): What a plugin that brings formulas fills in.
- `h` (`plugins/object-editor/objectEditor/util.js`): Makes an element of a tag, its attributes (ElementAttrs) and its children (nodes, or text).
- `round3` (`plugins/object-editor/objectEditor/util.js`)

## `plugins/print-view/public.js` (provisional)

- `canPrint` (`plugins/print-view/print.js`): Printing goes through the browser's print dialog, which a page shown inside another page cannot open.
- `MAX_PX` (`plugins/print-view/print.js`)
- `PdfWriter` (`plugins/print-view/pdf.js`)
- `PPM` (`plugins/print-view/viewPdf.js`)
- `printPages` (`plugins/print-view/print.js`)
- `toBlob` (`plugins/print-view/print.js`)

## `plugins/profiles/public.js` (provisional)

- `ensureProfiles` (`plugins/profiles/profiles.js`): The built-in profiles and profile railings, and what other plugins add to the kit.
- `presetProfile` (`plugins/profiles/profiles.js`): A built-in profile made from a preset (a plugin's, once it has added the preset and the usage).
- `presetShape` (`plugins/profiles/profiles.js`): A preset's shape at the insertion point its usage expects (a preset made for one usage keeps its own).
- `profileContent` (`plugins/profiles/profiles.js`): Two sets of built-in types are loaded into a project the first time something needs them, each whole, by one call, and remembered by one setting of this plug...
- `profilePresets` (`plugins/profiles/profiles.js`)
- `profileShape` (`plugins/profiles/profiles.js`)
- `profileUsages` (`plugins/profiles/profiles.js`)
- `shapeArea` (`plugins/profiles/profiles.js`)
- `shapeBox` (`plugins/profiles/profiles.js`)
- `Preset` (type, `plugins/profiles/profiles.js`): A preset.
- `ProfileUsage` (type, `plugins/profiles/profiles.js`): A usage profiles are made for.

## `plugins/schedules/public.js` (provisional)

- `scheduleLayout` (`plugins/schedules/paper.js`): A schedule's table on paper.

## `plugins/struct-framing/public.js` (provisional)

- `beamRaw` (`plugins/struct-framing/geom.js`)
- `STEEL_FRAMING` (`plugins/struct-framing/catalog.js`)

## What the example plugin uses (`plugins/example-kiosks`)

- `src/core/geom.js` (provisional): `* (all of it)`, `BBox` (type), `PointLike` (type), `Vec2` (type)
- `src/plugin-api/index.js` (stable): `Plugin` (type), `declared` (type)
- `src/plugin.js` (stable): `app`
- `src/plugin/geometry.js` (provisional): `partsFor`, `prism`, `sig`
- `src/plugin/model.js` (provisional): `TYPE_IDENT`, `angleP`, `lenP`, `raiseField`, `tLen`
- `src/plugin/tools.js` (provisional): `PointTool`, `ViewController` (type)
- `src/plugin/views.js` (provisional): `BLACK`
