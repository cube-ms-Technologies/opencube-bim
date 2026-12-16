# Actions

Every action openCUBE BIM has, by the plugin that registers it (45 in all). An action is run
with `actions.run(id, input)` and gives back plain data; `actions.list()` describes them all and
`docs/PLUGINS.md` ("Actions") says how they work. `node tools/readme.mjs --write` writes this file.

## kernel

### `model.addStorey`: Add Storey

A storey above the top one, at the top one's height above the one below it (else 3 m), or at the elevation given (mm), with its plans. The result: the storey.

Input: `elevation`: number; `name`: string.

### `model.copyToStoreys`: Copy to Storeys

Copies of the given elements on each of the storeys given, at the same place relative to each. The result: the copies.

Input: `ids` (required): array; `levels` (required): array.

### `model.delete`: Delete

Deletes the given elements and views, with what goes with them (inserts in a deleted wall, tags of a deleted element...). Pinned elements, what a pinned model group holds, and members of a model group given on their own (Edit Group deletes those), stay. The result: how many were deleted, and those that stayed (pinned: the pinned ones and what pinned groups hold; locked: the members given on their own).

Input: `ids` (required): array.

### `model.flip`: Flip Orientation

Each given wall turned to face the other way (its layers inside out), each door and window to face the other side, and each element whose class says what Flip changes. Other elements are left as they are.

Input: `ids` (required): array.

### `model.removeUnused`: Remove Unused

Removes the types nothing uses (keeping the defaults, and at least one of each class) and the imported files no PDF uses; with check: true it only says what would go. The result: the ids of the types and files.

Input: `check`: boolean.

### `model.rename`: Rename

An element's name (rooms, grids, storeys, reference planes) or mark (the rest). A model group is renamed by its type.

Input: `id` (required): string; `name` (required): string.

### `model.setPinned`: Pin or Unpin

Pins the given elements (they cannot be moved or deleted until unpinned), or unpins them (pinned: false).

Input: `ids` (required): array; `pinned` (required): boolean.

### `views.duplicate`: Duplicate View

A copy of a view, named "Copy 1" after it; with annotations true its annotations (tags, dimensions, text...) are copied with it, and what is overridden or hidden of them follows. The result: the copy's id.

Input: `view` (required): string; `annotations`: boolean.

### `views.hide`: Hide in View

The given elements hidden in a view (Show Hidden Elements brings them back).

Input: `view` (required): string; `ids` (required): array.

### `views.hideLayers`: Hide Layers in View

The layers (classes) of the given elements, or the classes given, hidden in a view (its Graphic Settings bring them back).

Input: `view` (required): string; `ids`: array; `cats`: array.

### `views.newPlan`: New Plan View

A plan view of a kind (floor, structural or ceiling): of the first storey that has none of that kind, else of the storey given (level, else the first), then named as a copy. The result: its view's id.

Input: `kind` (required): `"floor"`, `"structural"`, `"ceiling"`; `level`: string.

### `views.unhide`: Show Hidden Elements

The elements hidden in a view shown again. The result: how many were hidden.

Input: `view` (required): string.

## annotate-drafting

### `annotate.addTagLeaders`: Add Tag Leaders

The given tags that have no leader get theirs back (with an arrow). Other elements are left as they are.

Input: `tags` (required): array.

### `annotate.newDraftingView`: New 2D View

A blank view for standard details and diagrams drawn in 2D (lines, hatch areas, text, dimensions, revision clouds), with its name (else 2D Detail, numbered) and scale (1 : scale, else 1 : 10). The result: its view's id.

Input: `name`: string; `scale`: number.

### `annotate.newLegend`: New Legend

A legend drawn from the project, which stays up to date: its content (one of the kinds legends are made of, such as symbols or keynotes), and its name (else the content's, numbered). The result: its view's id.

Input: `content` (required): string; `name`: string.

### `annotate.reattachArrows`: Re-attach Arrows

The given tags whose arrow was dragged off their element point at it again. The result: how many.

Input: `tags` (required): array.

### `annotate.removeLeaders`: Remove Leaders

The leaders of the given tags, text notes and keynotes taken off.

Input: `notes` (required): array.

### `annotate.riserNumbers`: Riser Numbers

Riser numbers on the given stairs in a plan or section view: the first number (start), counting down (reverse), text size (paper mm), across and along the run. A stair numbered in the view already keeps its numbers (existing). The result: the numbers made and those there already.

Input: `view` (required): string; `stairs` (required): array; `start`: number; `reverse`: boolean; `size`: number; `across`: `"left"`, `"center"`, `"right"`; `along`: `"front"`, `"middle"`, `"back"`.

### `annotate.setKeynotes`: Keynote List

The project's keynotes: each key (used once), its text and the key it sits under (parent); renames: { old key: new key }, so elements, types and materials that use a key renamed follow it.

Input: `keys` (required): array; `renames`: object.

### `annotate.straightenLeaders`: Straighten Leaders

The leaders of the given tags, text notes and keynotes made straight (their elbows taken out).

Input: `notes` (required): array.

## arch-curtain-walls

### `facade.resetGrid`: Reset Facade Grid

The given curtain walls' grids follow their type's layout again (the lines, segments, panels and bars edited on each are let go). The result: the walls that had an edited grid.

Input: `walls` (required): array.

## arch-openings

### `openings.flipHand`: Flip Door Side

Each given door hinged on its other side (its hand flipped). Elements that are not doors are left as they are.

Input: `doors` (required): array.

## arch-slabs

### `slabs.resetShape`: Reset Slab Shape

The given slabs' tops made flat again (their shape points taken off). The result: the slabs that had a shape.

Input: `slabs` (required): array.

## arch-walls

### `walls.disconnect`: Disconnect Top/Bottom

The given walls' tops and bottoms no longer run under or stand on the roof, slab or ceiling they were connected to.

Input: `walls` (required): array.

### `walls.resetOutline`: Reset Wall Outline

The given walls' edited outlines (elevation profiles) taken off: each is a plain wall again. The result: the walls that had one.

Input: `walls` (required): array.

### `walls.toggleJoin`: Don't Join Ends

Each given wall's ends: where they join other walls they no longer do, and where they did not they join again.

Input: `walls` (required): array.

## civil-terrain

### `civil.importPoints`: Import Survey Points

A terrain from survey points given as text, one point per line (values separated by commas, spaces, tabs or semicolons): order says the columns (auto: X Y Z, or P E N Z with four or more), units the unit (m, mm or ft); recenter (the default) moves the survey by the project's survey point where it has one (what a Coordinate Label reads), so that it lands where it is beside a survey imported before; else near the project origin by whole metres, keeping elevations, and makes where it moved it from the project's survey point. On the storey levelId, else the first. The result: the terrain, how many points and how far it was moved (mm).

Input: `text` (required): string; `order`: `"auto"`, `"XYZ"`, `"PENZ"`, `"PNEZ"`, `"NEZ"`; `units`: `"m"`, `"mm"`, `"ft"`; `recenter`: boolean; `levelId`: string.

## io-dxf-link

### `io.linkDXF`: Link DXF

A DXF drawing (the file's text) linked into a storey (levelId; else the first), or into one plan only (viewId): its lines snap and can be picked by Wall, Grid and Beam. units: as in the file (auto, the default) or mm, cm, m, in, ft; center: the point (mm) the drawing's centre goes to, else origin to origin. The result: the link, how many entities and the file's warnings.

Input: `text` (required): string; `name`: string; `levelId`: string; `viewId`: string; `units`: `"auto"`, `"mm"`, `"cm"`, `"m"`, `"in"`, `"ft"`; `center`: array.

## io-ifc-export

### `io.exportIFC`: Export IFC

The project as an IFC4 file: its text, a name for it (the project's), how many entities of each kind, and how many elements of plugins that are not loaded were written as proxies from the shapes saved for them.

Input: none.

## io-ifc-import

### `io.importIFC`: Import IFC

An IFC2x3 or IFC4 model into the project, from the file's text (text) or its bytes in base64 (data): as native elements (levels, grids, walls with their types, doors and windows, slabs, roofs, stairs, columns, beams, footings, rooms, MEP), everything else as imported geometry (mode native, the default), or all of it as a reference (mode reference). One undo step. The result: what was made of each kind, the schema, warnings and the time taken (ms).

Input: `text`: string; `data`: string; `mode`: `"native"`, `"reference"`.

## io-obj-export

### `io.exportOBJ`: Export OBJ

The model's triangles as an OBJ file (model.obj) and its materials (model.mtl), with a name for the zip of them.

Input: none.

## massing-modelling

### `massing.applySuggestion`: Apply a Massing Suggestion

A change a review suggests for a mass (by id or name): floors (number), floor_height (m), function (text: a function id), depth, length (m), rotate_deg, move_x_m, move_y_m, roof (text: flat, gable, hip or shed) or delete. One undo step, named by label. The result: the mass changed, or null when the change could not be made.

Input: `mass` (required): string; `param` (required): `"floors"`, `"floor_height"`, `"function"`, `"depth"`, `"length"`, `"rotate_deg"`, `"move_x_m"`, `"move_y_m"`, `"roof"`, `"delete"`; `number`: number; `text`: string; `label`: string.

### `massing.setSettings`: Massing Settings

The massing settings to change, by field (the location: lat, lon, tz, north, elevation, climate; the functions with their colours and efficiencies; the unit mix; and the fields other plugins keep there). A field given replaces the one there; the masses take the functions' colours.

Input: none.

### `massing.setStack`: Floor Stack

A mass's floors as groups from the bottom up, each with its function (an id of the massing settings' functions), how many floors, the floor height and an inset of its floor plates (mm); groups of no floors are left out. It takes the place of the mass's single floor count, height and function.

Input: `mass` (required): string; `stack` (required): array.

## object-editor

### `objects.loadFamily`: Load Object

An object (a .ocobj file's text) loaded into the project with its types. One already loaded is overwritten, with its type values, when overwrite is true; else the object comes in as a new one under a name of its own. The result: the object's id, name and class, and its types.

Input: `text` (required): string; `overwrite`: boolean.

## profiles

### `profiles.delete`: Delete Profile

Deletes a profile; the types that use it take replaceWith (another profile) or their own default shape. A class whose types need a profile (one a plugin registers with needsProfile) needs a replacement.

Input: `profile` (required): string; `replaceWith`: string.

### `profiles.duplicate`: Duplicate Profile

A copy of a profile, named after it with "copy". The result: its id and name.

Input: `profile` (required): string.

### `profiles.fromDXF`: Profile from DXF

The closed outline of a DXF drawing (polylines, circles, or lines and arcs end to end): the largest loop is the outline (outer), loops inside it are holes, in mm from the file's units; a drawing far from its origin is moved to its centre (moved). error says what could not be read. Nothing is saved: profiles.save does that.

Input: `text` (required): string.

### `profiles.save`: Save Profile

A new profile, or the profile given changed: its name (one no other profile has), usage (rail, baluster, bar, edge, generic, or one a loaded plugin adds), outline (outer: points in mm) and holes, and the preset it came from. The elements that use it follow. The result: its id and how many elements use it.

Input: `profile`: string; `name` (required): string; `usage`: string; `outer` (required): array; `holes`: array; `preset`: string,null.

## schedules

### `schedules.formatCell`: Format a Schedule Cell

One cell's formatting in a schedule (by its row's id and its column's field): bold, italic, align, fill, color; null clears a setting.

Input: `schedule` (required): string; `row` (required): string; `column` (required): string; `format` (required): object.

### `schedules.new`: New Schedule

A schedule of a class (cat: one that can be scheduled, or a class custom objects are made in), with that class's usual fields, named after it. The result: the new view's id.

Input: `cat` (required): string.

### `schedules.setSettings`: Schedule Settings

A schedule's settings, those given: its fields (columns, in order; at least one), filters ({ key, op, value }), sorting ({ key, desc }), grouping (groupBy: a field, or null), whether each element has its row (itemize), totals, and its table style (text, columns, lines and fills on screen, printed and in PDF and DXF).

Input: `schedule` (required): string; `fields`: array; `filters`: array; `sort`: array; `groupBy`: string,null; `itemize`: boolean; `totals`: boolean; `tableStyle`: object,null.

## schedules-export

### `schedules.exportCSV`: Export Schedule as CSV

A schedule's rows as CSV text, as the schedule shows them (its columns, sorting, grouping and totals), with a name for the file.

Input: `schedule` (required): string.

## struct-framing

### `framing.removeBeamLayout`: Remove Beam Layout

Removes the beam layouts given (by their own ids, or by one of their beams'): their beams stay as ordinary beams (keepBeams, the default) or are deleted with them. The result: how many layouts and beams.

Input: `items` (required): array; `keepBeams`: boolean.

## tags

### `tags.tagAll`: Tag All

A tag for each element of the classes given (else doors, windows and rooms) that the plan view shows on its own storey and has no tag in it yet (hosts: the elements to consider, else every one the plan shows). The result: the tags made.

Input: `view` (required): string; `cats`: array; `hosts`: array.
