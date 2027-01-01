<p align="center">
  <a href="https://cube.ms/open"><img src="docs/images/hero.svg" alt="openCUBE BIM: building information modelling in the browser" width="100%"></a>
</p>

<p align="center">
  <a href="https://github.com/cube-ms-Technologies/opencube-bim/actions/workflows/tests.yml"><img alt="Tests" src="https://github.com/cube-ms-Technologies/opencube-bim/actions/workflows/tests.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="Licence: AGPL-3.0-only" src="https://img.shields.io/badge/licence-AGPL--3.0--only-4794ba?style=flat-square"></a>
  <a href="docs/IFC-PROJECT-FILE.md"><img alt="openBIM: IFC4" src="https://img.shields.io/badge/openBIM-IFC4-2f7aa0?style=flat-square"></a>
  <a href="#what-it-has"><img alt="Plugins: 40" src="https://img.shields.io/badge/plugins-40-1f5f80?style=flat-square"></a>
  <a href="#running-it"><img alt="Written in TypeScript" src="https://img.shields.io/badge/written%20in-TypeScript-0e1e33?style=flat-square"></a>
</p>

<p align="center">
  <a href="https://cube.ms/open"><b>Website</b></a> &nbsp;&middot;&nbsp;
  <a href="#running-it"><b>Run it</b></a> &nbsp;&middot;&nbsp;
  <a href="docs/PLUGIN-TUTORIAL.md"><b>Write a plugin</b></a> &nbsp;&middot;&nbsp;
  <a href="docs/ACTIONS.md"><b>Actions</b></a> &nbsp;&middot;&nbsp;
  <a href="CONTRIBUTING.md"><b>Contribute</b></a>
</p>

**openCUBE BIM**: building information modelling in the browser for architects and engineers. Free and open source.

<img src="docs/images/screen-hospital.webp" alt="The editor with the sample hospital in four views: the building in 3D, its ducts, pipes and trays, a floor plan and a section" width="100%">

It works on openBIM: the model is made of IFC classes, storeys, types and properties, and is worked on in plans,
sections, elevations, 3D views and schedules, side by side, with a Properties panel, a Project Explorer, temporary
dimensions, grips and sketch mode. The tools are down the left, in a ribbon along the top or in one slim row, as you
choose. It is written in TypeScript and runs as plain ES modules with its types stripped: no bundle, and nothing to
compile while you work on it.

## What you can do with it

<img src="docs/images/features.svg" alt="What it does: model in 3D, draw from the model, openBIM exchange, schedules and print, plugins, runs in the browser" width="100%">

- **Model a building.** Walls, doors, windows, slabs, roofs, stairs, ramps, railings and glazed facades; columns, beams and
  foundations; ducts, pipes, cable trays and the equipment they serve; terrain, parking and early massing studies.
- **Draw from the model.** Plans, sections and elevations are views of the one model, so a change shows in all of them.
  Dimensions, tags, text and hatches go on top, and a view prints or exports to PDF.
- **Take quantities.** Schedules of doors, rooms, walls, ducts and more are worked out from the model and export to CSV.
- **Exchange openBIM files.** A project is saved as an IFC4 file that other IFC tools open, and it opens here again as
  the same project. IFC files from elsewhere open too, PDF and DXF drawings go under a plan, and the model exports to OBJ.
- **Walk through it.** Go round the building at eye level, or cut it open with a clip zone.
- **Add to it.** Every feature is a plugin, and yours can add classes, tools, views and exporters the same way.

## Working in it

Several views are open at once and show the same model. Pick a wall in a plan and it is picked in 3D too; its length,
type and other properties are in the Properties panel, and grips and dimensions on the drawing change it in place. The
Project Explorer lists every view, schedule and type. Views and panels are tabs that can be dragged side by side.

<img src="docs/images/screen-office-dark.webp" alt="The editor in its dark theme with the sample office: a wall selected in the plan and in 3D, its properties, and the room schedule" width="100%">

Your first project asks how you like to work: where the tools are, light or dark, what the mouse does, and whether
shortcuts are two letters or one. File > Set Up the Interface asks again at any time, and a tour of six short steps
shows someone new round the window. Shortcuts of your own can be set, exported and brought to another computer.

## Sample models

Three buildings to look around in and to change, each with its architecture, structure and building services, and its
plans, sections and schedules. The start screen offers them, and so does File > Open Sample Model.

<table>
  <tr>
    <td width="33%" align="center"><img src="docs/images/sample-office.webp" alt="Office: about 300 elements" width="100%"><br><b>Office</b><br><sub>about 300 elements</sub></td>
    <td width="33%" align="center"><img src="docs/images/sample-clinic.webp" alt="Clinic: about 4,000 elements" width="100%"><br><b>Clinic</b><br><sub>about 4,000 elements</sub></td>
    <td width="33%" align="center"><img src="docs/images/sample-hospital.webp" alt="Hospital: about 18,000 elements" width="100%"><br><b>Hospital</b><br><sub>about 18,000 elements</sub></td>
  </tr>
</table>

The office is the quickest to open and the easiest to learn on. The clinic is a good first look at dense building
services. The hospital has seven levels, from a plant basement to a helipad, and shows how the app does with a large model:
it takes a few seconds to appear.

The clinic and the hospital have views set up for one trade at a time. In the hospital, one shows the concrete frame on
its foundations with the steel of the entrance and the helipad, and another the ducts, pipes and cable trays of every
floor. Walk takes you to the front door and in, up the stairs and through the wards.

<table>
  <tr>
    <td width="33%" align="center"><img src="docs/images/sample-hospital-structure.webp" alt="Structure: foundations, frame and helipad" width="100%"><br><b>Structure</b><br><sub>foundations, frame and helipad</sub></td>
    <td width="33%" align="center"><img src="docs/images/sample-hospital-services.webp" alt="Services: air, water and power" width="100%"><br><b>Services</b><br><sub>air, water and power</sub></td>
    <td width="33%" align="center"><img src="docs/images/sample-hospital-entrance.webp" alt="Entrance: on a walk through the model" width="100%"><br><b>Entrance</b><br><sub>on a walk through the model</sub></td>
  </tr>
</table>

## Running it

```bash
python3 serve.py
```

and open http://127.0.0.1:8790 (or double-click `start.bat` on Windows, `start.command` on macOS). It needs Python 3 and
Node 22.18 or later: `serve.py` serves each TypeScript module with its types stripped, as it is asked for. Any static web
server works too, once the app is built: `npm ci`, then `npm run build` (into `dist/`), which bundles and minifies what the
page loads, so it opens with about a hundred files where it would ask for hundreds. Have that server send
the page's Content Security Policy as a header too, with `frame-ancestors 'none'`: the build writes it into
`dist/_headers`, which Netlify and Cloudflare Pages read (`serve.py` sends it itself).

It runs in a desktop browser: Chrome or Edge 111 or later, Firefox 121 or later, or Safari 16.4 or later (it needs
import maps, module workers, WebGL 2, WebAssembly, IndexedDB and CSS `:has()`). The browser tests run in Chromium, and
`tests/browsers.mjs` opens the app in Firefox and in WebKit (Safari's engine) too. Saving back to the file a project
came from is Chrome's and Edge's: in Firefox and Safari, Save downloads the file.
The interface is in English only, for now.

### On a phone or a tablet

The app is made for laptops and desktops, and says so the first time it is opened on a phone or a tablet. There it is a
viewer: open a sample model or a file, turn it with one finger, move and zoom with two, and tap an element to read its
sizes and properties. It cuts the building open from above, below and every side, measures between two points, walks
through it, and shows its plans, sections and elevations. Nothing in it changes the project.

<img src="docs/images/screens-phone.webp" alt="The viewer on a phone: its first page, the details of the green roof, the office cut open from its side, and a walk to the clinic" width="100%">

The tools are in a bar along the bottom, behind one round button, or in a column at the side: Tool position, in its menu.
The menu also opens the full editor on the same screen, and the main menu there goes back to the viewer. With `?viewer` at
the end of the address a computer shows the viewer too, and with `?nostart` a phone opens the editor.

## How it is made

<img src="docs/images/architecture.svg" alt="How it is made: an edition names its plugins; a small kernel with contribution points; plugins by discipline" width="100%">

A small kernel and plugins. The kernel holds the document (records, transactions, change sets, undo), the views, the
tools, the shell and the contribution points; the features (the classes of element, the exporters, the panels) are
plugins that register what they add and take it back out when they are unloaded. An edition is a manifest that names
the plugins it loads (`editions/`). The kernel registers a few classes of its own (`src/model/categories.ts`): storeys,
groups, clip zones, view markers and colour fill legends, generic objects, and the classes a custom object can be made
in that no plugin brings (built-in and system furniture, equipment, site elements, vegetation, parking, people and
vehicles). It asks a class's definition what to do with its elements rather than naming the class: `tests/kernel_classes.mjs`
fails where it names one that no plugin here brings (`tests/kernel-classes.json` lists any it still does).

- **Writing a plugin:** `docs/PLUGIN-TUTORIAL.md` builds a working plugin step by step, and `docs/PLUGINS.md` is the
  reference: every contribution point, with an example.
- **Actions:** every operation as a named function with a JSON schema for its input and a plain result (45 in this edition): `docs/ACTIONS.md`.
- **The IFC project file:** projects are saved as IFC4 files that any IFC tool opens, and that open again as the same
  project; the property sets that carry it are specified in `docs/IFC-PROJECT-FILE.md`.
- **Collaboration-ready document:** field-level change sets, a server-ordered merge, presence, permissions and history
  interfaces anyone can implement: `docs/COLLABORATION.md`.

## What it has

<details>
<summary><b>Architecture</b> (11 plugins)</summary>

- **arch-walls**: Walls: the class with its properties and types, its geometry, plans and IFC, the Wall and Tapered Wall tools, Edit Wall Outline, Connect.
- **arch-curtain-walls**: The facade of curtain walls: the grid with its panels and profile bars, editing it, what it adds to a wall's properties and a type's settings.
- **arch-openings**: Doors, windows and wall openings: the three classes with their properties and types, their geometry, plans and IFC, the tool that places them.
- **arch-slabs**: Slabs, ceilings and shafts: the three classes with their properties and types, their geometry, plans and IFC, their sketch kinds and Edit Shape; edge profiles along the edges of a slab.
- **arch-roofs**: Roofs: by outline, by profile and on faces; the class with its properties and types, its geometry, plans and IFC, the sketch kind and the tools.
- **arch-rooms**: Rooms: placed in the areas enclosed by walls and room boundary lines, with their area, volume and finishes.
- **arch-stairs**: Stairs: flights and landings between storeys, drawn run by run.
- **arch-ramps**: Ramps: sloped runs and landings, checked against the maximum slope of their type.
- **arch-railings**: Railings: along a sketched path, or up the sides of a stair or a ramp.
- **arch-components**: Placed objects: furniture, fittings and other objects placed at a point.
- **arch-model-text**: 3D Text: letters in the model, for signs, names and labels seen in every view.

</details>

<details>
<summary><b>Structure</b> (2 plugins)</summary>

- **struct-framing**: Structural framing: columns, pillars, beams and braces; Beam Layouts.
- **struct-foundations**: Foundations: pad footings, strip footings under walls, and rafts.

</details>

<details>
<summary><b>Building services</b> (5 plugins)</summary>

- **mep-core**: MEP: what the disciplines share. Networks of runs with fittings and systems; the drawing and placing tools; plans, solids and IFC.
- **mep-system-assignment**: System assignment: system types with their colours and materials, which system a run belongs to, and what systems are called.
- **mep-hvac**: HVAC: ducts, air terminals and mechanical equipment.
- **mep-plumbing**: Plumbing: pipes, sanitary fixtures and sprinklers.
- **mep-electrical**: Electrical: cable trays, conduits, light fixtures, outlets and electrical equipment.

</details>

<details>
<summary><b>Site and massing</b> (3 plugins)</summary>

- **civil-terrain**: Terrain: the ground as a surface through survey points, with contours; and what the other civil plugins bring their classes through.
- **site-parking**: Parking bays: four corners on a storey, drawn as painted lines with the bay's number.
- **massing-modelling**: Massing: masses with their typologies, floor stacks and roofs, and Massing Settings; the base of the massing plugins.

</details>

<details>
<summary><b>Documentation</b> (8 plugins)</summary>

- **datums**: Datums: grids, reference lines and 3D lines; the Storey tool and storeys in sections; the working plane of views, with its commands.
- **annotate-dimensions**: Dimensions, spot heights, Slope Indicators and Coordinate Labels: the classes, how they draw in plans, sections and 2D views, and their tools.
- **annotate-drafting**: Drafting: 2D lines, hatch areas, text and 2D symbols; leaders; keynotes with their list; riser numbers; 2D views and legends.
- **tags**: Tags: the label of an element in a plan, by the Tag tool or for every door, window and room at once.
- **schedules**: Schedules: tables of a class's elements as a kind of view, Schedule Settings (fields, filters, sorting and grouping) and the Table Style.
- **views-sections**: Sections and elevations as a kind of view: the cut, the model beyond it, the Section and Elevation tools, markers in plans, on paper as an image or as lines.
- **schedules-export**: Schedules as CSV: Export Schedule (CSV) and the Export CSV button of a schedule.
- **print-view**: Printing a view: Print and Export PDF of the view that is open; a schedule prints as a table.

</details>

<details>
<summary><b>Objects</b> (3 plugins)</summary>

- **profiles**: Profiles: the sections that railings, facade bars and slab edges are swept from; the Profile Editor, the Profiles dialog, Import Profile, and the kits of built-in ones.
- **families-runtime**: The objects' runtime: geometry and properties from object definitions, loading objects into a project, and Custom Objects.
- **object-editor**: The Object Editor and Custom Objects: forms, voids, plan symbols, types and properties of objects.

</details>

<details>
<summary><b>Exchange</b> (5 plugins)</summary>

- **io-obj-export**: Export OBJ: the model as an OBJ file with its materials.
- **io-pdf-import**: Import PDF: a page of a PDF under plans, in sections and in 3D, lined up and scaled to the model; its lines snap.
- **io-ifc-export**: IFC export: the IFC4 writer, the Export IFC command and its File menu entry. What each class writes is its own pass.
- **io-ifc-import**: IFC import: web-ifc and the importer, Import IFC, and opening an .ifc file. What reads each IFC class is registered.
- **io-dxf-link**: Link DXF: a DXF drawing under the plans of a storey, to trace and to snap to.

</details>

<details>
<summary><b>Project</b> (3 plugins)</summary>

- **sample-project**: The sample project: a two-storey office to try the app on, put together from the parts each plugin contributes.
- **sample-healthcare**: The sample clinic and the sample hospital: projects with their architecture, structure and dense building services, one small and one large, made when they are opened.
- **feedback**: The Feedback button: a report on GitHub, or an email, with details and a picture people can add. It sends nothing by itself.

</details>

## Tests

The tests cover the document core and its merge, every plugin on its own, every action run with its example input,
the IFC project file round trip, imports and exports, drawings and schedules. They run under Node 22.18 or later, each file
its own process:

```bash
node tools/run-tests.mjs
```

or one at a time (`node tests/edition_open.mjs`). How much of each part of the app they run is counted on every
pull request, and may not go down (`node tools/coverage.mjs --run`, `tests/coverage.json`).

## Privacy

What you make stays on your computer: the app asks its server only for its own files, and keeps your projects,
settings and autosaves in the browser.
A site that serves it can have it report its own errors, with no file names or contents (`hosting/README.md` says
what a report holds). The app you run yourself reports nothing.
Such a site can also have its page count visits with Google Analytics, without the name of any project or file
(`hosting/README.md` says what Google is told); the app you run yourself counts none.
The Feedback button sends nothing by itself: you see what goes, and send it yourself, on GitHub or by email.
The files you save and export carry what Project Details holds, the author (your name, when you start a project)
and organization among them, also in an IFC file's header and a PDF's properties; clear them there to leave them
out. The ids of the elements in a file are made afresh each time the app starts, so they do not tie files made in one
browser together.

## Contributing

Issues and pull requests are welcome. `CONTRIBUTING.md` says how to run the app and the tests, how code and commit
messages are written here and what a pull request needs. For a new plugin, start with `docs/PLUGIN-TUTORIAL.md`, which
builds a working one step by step; `docs/PLUGINS.md` is the reference.
To report a vulnerability, follow `SECURITY.md` (privately, not in an issue). Questions go in an issue
(`SUPPORT.md`); everyone taking part follows the code of conduct (`CODE_OF_CONDUCT.md`), and `MAINTAINERS.md`
says who reviews and decides.

## Licence

openCUBE BIM is free software under the GNU Affero General Public License, version 3 only (AGPL-3.0-only): the
full text is in `LICENSE`, and `NOTICE` says who holds the copyright. The code, fonts and models made by others
that it carries keep their own licences, listed in `THIRD-PARTY-NOTICES.md`. Contributions are made under a
contributor licence agreement: see `CONTRIBUTING.md`.

The licence covers the code, not the names: a changed version takes a name and look of its own, and may say it is
"based on openCUBE BIM". `TRADEMARKS.md` says what may be done with the names and the logos.

---

<p align="center"><sub>openCUBE BIM is made by <a href="https://cube.ms">CUBE</a> &nbsp;&middot;&nbsp; <a href="https://cube.ms/open">cube.ms/open</a></sub></p>
