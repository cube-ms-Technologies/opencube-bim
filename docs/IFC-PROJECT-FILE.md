# The IFC project file

An edition can keep its projects as IFC files (its manifest: `"kernel": { "projectFile": "ifc" }`).
Save then writes an ordinary IFC4 file, which any IFC tool opens and shows as the model, and puts
in it, as property sets, everything that makes the project again: Open reads such a file back as
the same project, every element editable as it was, with its type and its settings. The property
sets also keep the app's own editable form of wall joins, sketches, profiles, terrain points, floor
stacks, views, schedules and sheets. This document describes those property sets. It is a
specification: another program can write or read a project file from it.

IFC4 can describe some of these itself, and the app writes them as IFC entities as well as in its own
sets: `IfcRelConnectsPathElements` where two walls join, `IfcProfileDef` for profiles and
`IfcGeographicElement` for terrain. Open makes the project again from the app's sets, so a wall join
that another program changed in its `IfcRelConnectsPathElements` alone is not read.

Every property set the app writes is named with one prefix, `openCUBE_` (`PSET_PREFIX` in
`src/io/ifcValues.js`).

## How a project file is read

1. A file is a project file when its `IfcProject` has the set `openCUBE_Project` with
   `Format` = `openCUBE project`. Any other IFC file is imported: its entities are read into
   native elements where the app knows their IFC class, and into imported geometry otherwise.
2. The project is the JSON in `openCUBE_Project`, with each element whose record is on an
   entity put back from that entity's `openCUBE_Element` set, and each object (below) from the
   `openCUBE_Object` set of its IFC type, in its place in the project's order.
3. An element whose entity is no longer in the file (another program deleted it) is no longer in
   the project.
4. A product that neither carries a set of the app's nor is part of one that does (by
   `IfcRelAggregates`) was added by another program. It is read from its IFC class and geometry,
   as an import reads it, into the project the records made. So are an `IfcGrid` and an
   `IfcOpeningElement` that are not the app's.
5. A record wins over its entity: what another program changed in the geometry of an entity that
   carries a record is not read. (To have it read, take the app's sets out of the entity, every
   `openCUBE_` one: the entity is then read as something added, by rule 4.)
6. A second entity whose `openCUBE_Element` set names an element already read (a copy another
   program made, sets and all) is read as something added, not as that element.

## The sets of the project file

### `openCUBE_Project` (on the `IfcProject`)

| Property | Type | |
| --- | --- | --- |
| `Format` | `IfcLabel` | `openCUBE project` |
| `Version` | `IfcInteger` | the version of this specification the file follows: `1`. A reader refuses a file of a later version. |
| `Elements` | `IfcInteger` | how many elements have their record on an entity |
| `Data` | `IfcText` | the project as JSON (below), as one text or in parts |

### `openCUBE_Element` (on an element's entity)

| Property | Type | |
| --- | --- | --- |
| `ElementId` | `IfcIdentifier` | the element's id in the project |
| `Class` | `IfcLabel` | its class (`wall`, `door`, `stair`...) |
| `Record` | `IfcText` | its record as JSON, as one text or in parts; absent where its class writes sets of its own (below) |

### `openCUBE_ProjectExtra` (on the `IfcProject`, one set each)

What a plugin keeps in the project file besides the project's records (`files.projectExtra` in
`docs/PLUGINS.md`). The open edition's plugins keep none; a reader keeps or ignores each by its `Id`.

| Property | Type | |
| --- | --- | --- |
| `Id` | `IfcIdentifier` | what it is: the id the plugin gave it |
| `Data` | `IfcText` | its data as JSON, as one text or in parts |

### `openCUBE_Written` (on an entity written for the project that is no one element's)

| Property | Type | |
| --- | --- | --- |
| `By` | `IfcLabel` | `openCUBE project` |

The `IfcGrid` that holds all the grid lines is one: the grid lines are elements whose records are
in the project's JSON.

## Objects as IFC types

An object (a library object made in the Object Editor: furniture, a door, a window) is stored as
the IFC types of the types made from it: each is written as its IFC type (`IfcFurnitureType`,
`IfcDoorType`, `IfcWindowType`), placed or not, and carries two sets in its `HasPropertySets`. An
object of a class the app wrote no IFC type for (where the plugin of that class was not loaded) is in
the project's JSON instead, as it is saved.

### `openCUBE_ObjectProperties`

Every property of the object, with this type's value: a length as `IfcLengthMeasure` (in the
file's length unit, the millimetre), an angle as `IfcPlaneAngleMeasure` (in its plane angle unit,
the radian), a number as `IfcReal`, a Yes/No as `IfcBoolean`, a text or a material as `IfcLabel`.
A property set by a formula has the value the formula gives, and the formula is written as
`IfcPropertyDependencyRelationship`s, one from each property it uses:

| Attribute | |
| --- | --- |
| `Name` | the property the formula sets |
| `DependingProperty` | a property the formula uses |
| `DependantProperty` | the property the formula sets |
| `Expression` | the formula, in the app's formula language (below) |

The formula language: numbers, with a unit where they are lengths (`600`, `0.6 m`, `60cm`, `2'`,
`6"`: a length is in millimetres); the properties by name, as written (`Width`, `Frame Width`) or in
brackets (`[Frame Width]`); `+ - * / ^` and parentheses; the comparisons `< > <= >= = == <> !=`;
`and`, `or`, `not`; `if(c, a, b)`, `min`, `max`, `abs`, `sqrt`, `round`, `roundup`,
`rounddown`, `sin`, `cos`, `tan`, `asin`, `acos`, `atan` (in degrees), `exp`, `ln`, `log`, `pi`,
`true`, `false`, and `"text"` to compare a text property with.

### `openCUBE_Object`

| Property | Type | |
| --- | --- | --- |
| `ObjectId` | `IfcIdentifier` | the object's id in the project |
| `Record` | `IfcText` | on the object's first type only: the object as JSON (its forms, plan symbols, properties with their formulas, and types), as one text or in parts |

The project's JSON lists such an object in `families` with `null` in its place. A custom object
(made in place, for one element) is its element's own and goes with the element's record.

## A long text

A text longer than one property holds is written in parts: `Data` becomes `DataParts`
(`IfcInteger`, how many) and `Data1`, `Data2`... (`IfcText`), read back joined in order. A part is
at most 60 000 characters as the file writes them (a quote or backslash counts twice, a character
outside ASCII as its escape), as IFC readers commonly keep a text's length in 16 bits.

## The project's JSON

The JSON is the project as the app keeps it: an object with `format` (`opencube-bim`), `version` (of
the project format) and one object per collection of records, each record under its id:
`elements`, `types`, `views`, `materials`, `meta` and the others. An element whose record is on an
entity is listed in `elements` with `null` in its place. `shapes`, where present, holds the shape
of each element whose class's plugin the saving edition named (so that an edition without that
plugin can draw it), and `blobs` the data of the project's bulky items (imported geometry, linked
drawings) under their hash.

A record is a plain JSON object with an `id` and, for an element, its class in `cat`; every other
field is the class's own. Records are written by the plugin of their class, and a project file
holds the records of classes whose plugin the saving edition did not have exactly as it opened
them, with `pendingTransform` and `needsRegen` where something was done to them there (see
"A project with elements of a plugin that is not loaded" in `docs/PLUGINS.md`).

## A class's own sets

A class can keep its elements in sets of its own instead of one record (`ifc.psets.register` in
`docs/PLUGINS.md`): its entity then carries `openCUBE_Element` with `ElementId` and `Class` only,
and the sets the class writes, from which its plugin makes the record again. None of the classes
the app has today does; each set it would add is described here when one does.

## The sets an IFC export writes for other programs

These are written in every IFC file the app exports, a project file or not, for the programs that
read it: they repeat what the model's own data says in terms other tools can show and schedule.
A project file is not read from them.

| Set | On | Properties |
| --- | --- | --- |
| `openCUBE_Identity` | every element's entity; MEP fittings | `ElementId`, `Mark`, `Class`; on a fitting `OwnerElementId` |
| `openCUBE_Group` | the members of a model group | `GroupType`, `ElementId`, `ReferenceStorey`, `Mirrored` |
| `openCUBE_Stair` | stairs | `RunWidth`, `MaximumRiserHeight`, `MinimumRunWidth`, `LandingThickness`, `TreadMaterial` (an import reads them back, with each flight's walking line, its `Axis`) |
| `openCUBE_Wall` | walls | `Function` (its type's: `Exterior`, `Interior`, `Retaining`, `Foundation`, `Soffit` or `Core-shaft`; an import reads it back) |
| `openCUBE_Layer` | the material layers of a wall, slab, roof or ceiling type that are its core (material properties of the layer) | `Core` (an import reads it back) |
| `openCUBE_MEP` | ducts, pipes, cable trays, conduits, their fittings, terminals, fixtures, equipment | `Size`, `Diameter`, `Nominal Diameter`, `Outside Diameter`, `Width`, `Height`, `Flow`, `Centre Elevation`, `Start Centre Elevation`, `End Centre Elevation`, `Service Type`, `Angle`, the system's name, type and classification, `Apparent Load (VA)` |
| `openCUBE_EdgeProfile` | slab edges | `Edge`, `Profile`, `Length`, `SectionArea`, `Volume` |
| `openCUBE_RailingProfiles` | railings | `TopRail`, `Rails`, `Baluster` |
| `openCUBE_CustomObject` | custom objects | `Object`, `Class`, `ClassificationCode`, `ClassificationTitle`, `PartType`, `StructuralMaterial` |
| `openCUBE_3DText` | 3D text | `Text`, `Font`, `TextSize`, `Depth` |
| `openCUBE_Steel` | steel members | `PieceMark` |
| `openCUBE_BeamLayout` | beam layouts (the assembly) | `ElementId`, `SpacingRule`, `Spacing`, `NumberOfBeams`, `Justification` |
| `openCUBE_Massing` | masses | `Typology`, `NumberOfFloors`, `Height`, `GrossFloorArea`, `Footprint`, `Functions` |
| `openCUBE_Earthworks` | terrain | `SurveyPoints`, `CutVolume`, `FillVolume` |

A set is written where the plugin of its class is loaded. An edition with classes this one does not have writes
sets of its own for them, under the same prefix; this edition opens such a file and keeps those elements'
records as they were (above).
