# Plugins

The app is a small core and a set of plugins. The core knows about the document, storeys, views,
tools, the ribbon, units and files. Everything else (walls, doors, stairs, schedules, IFC, the
massing) is brought by plugins, which add what they have through *contribution points*.

This page is the reference for writing one. To write a first plugin, start with
`docs/PLUGIN-TUTORIAL.md`, which builds `plugins/example-kiosks/` step by step. That example is a small
working plugin built from the kiosk examples on this page, and the best thing to copy from: a class with its
properties, type settings and catalog, its geometry, 3D parts, plan drawing, schedule and IFC, the
tool its command starts and its ribbon button, and two actions, with a test that starts it, uses each
of them and unloads it. It is in no edition (a plugin whose id starts with `example-` is an example),
so the app does not load it; its README says how to try it.

> Every feature that is a plugin's is in its own folder under `plugins/`. What is the kernel's own
> (storeys, generic geometry, groups, the plan and 3D views, the ribbon's tabs) is registered by
> the kernel through the same points, in `src/builtin.js`, before any plugin starts.

## A plugin

A plugin is a folder `plugins/<id>/` with two files.

`plugin.json` describes it:

```json
{
  "id": "kiosks",
  "version": "1.0.0",
  "schemaVersion": 1,
  "requires": ["arch-walls"],
  "optional": ["schedules"],
  "description": "Kiosks: a class of element, its tool and its schedule."
}
```

`index.ts` exports what to do when it is switched on (the app is TypeScript, and so are its plugins;
a plugin kept in a repository of its own may be plain JavaScript, `index.js`):

```ts
import type { Plugin } from '../../src/plugin-api/index.js';

export default {
  id: 'kiosks',
  version: '1.0.0',
  schemaVersion: 1,
  requires: ['arch-walls'],
  optional: ['schedules'],
  activate(api) {
    api.categories.register('kiosk', { label: 'Kiosks', one: 'Kiosk', group: 'model', ifc: 'IfcBuildingElementProxy', typed: true });
    // ... everything else it brings
  },
  deactivate() {},   // optional; what was registered through `api` is taken out for you
} satisfies Plugin;
```

- **`schemaVersion`**: the version of the records the plugin writes, a whole number from 1. Raise
  it when the shape of those records changes, and give the plugin a `migrate(json, from)`: it is
  called with a project's JSON before it is loaded when the project was written at an older
  version (`from`): each collection an object of its records by id (`json.elements[id]`), as the
  document saves it. Replace records in it, do not change them in place. A saved project records
  which plugins wrote it and at which version. Where a project's records are newer than the
  plugin that is loaded, they are kept and shown and the document refuses to change them, so an
  older copy of the app never rewrites what it does not understand.
- **`requires`**: plugins that must be loaded first. If one is missing the app does not start, and
  says which plugin needs which.
- **`optional`**: plugins that are loaded first when they are present. Ask `api.has('schedules')`
  and register what depends on them only then.
- **`activate(api)`** may be `async`. Everything registered through `api` is remembered and taken
  out again when the plugin is unloaded, so there is nothing to clean up by hand. For anything
  else (a listener, a timer), `api.onDeactivate(fn)`.
- A class registered through `api.categories.register` remembers the plugin that brought it: its
  elements and types are that plugin's records.
- A plugin can offer a point of its own for the plugins that require it: a registry it exports
  (`listed` or `keyed`, from `src/plugin.js`). Whoever adds to it hands what `add` returns
  to `api.onDeactivate`, so it is taken out with the rest. The MEP base takes more steps to work
  out on a network this way (`networkSteps`, which `plugins/mep-core/public.js` offers and other plugins
  add to), and never names who adds them. Where several plugins share a base (the MEP
  disciplines, the civil plugins, the massing plugins), the base offers such points for whatever
  the others bring: a class with its geometry, plan graphics and IFC, types and materials, tabs
  and rows of a settings dialog. The base then works alone, and the others add to it.
- Dialogs are built from the same small pieces everywhere: `src/plugin/ui.js` (`h`, `row`,
  `numIn`, `textIn`, `select`, `check`, `pickFile`). Text from a project (a name, a mark, a note)
  goes into markup only through its `esc`, which escapes quotes too; `h` sets text safely itself.
- `api.plugin` is `{ id, version }`; `api.config` is the settings the edition gave this plugin.
- A plugin that throws while starting leaves nothing behind.

Nothing in `src/` imports from `plugins/`.

### What a plugin imports

Besides the `api` its `activate()` is given, a plugin's modules import from this repository only what
the plugin API offers, in two parts:

- **Stable**: the `api` itself, the types of `src/plugin-api/` and `src/plugin.js`. They keep their names
  and their meaning; taking a name out or changing what it means is a breaking release
  (`CONTRIBUTING.md`, Versions and releases).
- **Provisional**: the modules of `src/plugin/`, the plugins' `public.js`, and the helpers of `src/core/`
  that hold no state. They are what the plugins kept here use of the core and of each other. A plugin
  may import them, but any release may change them. A name moves to the stable part by a change to
  `src/plugin.js`, reviewed as a change to the plugin API.

Everything else is the core's own, or another plugin's, and may change without notice. Each module's
header says which part it is in, in the same words. The stable part alone does not yet make a plugin
like `plugins/example-kiosks`, which this guide follows: it uses provisional names too.
`docs/PLUGIN-API.md` lists every name, with where it comes from, what it is and which part it is in,
and ends with what the example uses of each part.

- **`src/plugin.js`**: the app's state and the registries a plugin's modules use outside `activate()`:
  `app` (the open project: `app.doc`, `app.regen`, `app.selection`, `app.bus`, and `app.ui`, which is not
  there until the app has started, so not in `activate()`: `app.ui?.` in JavaScript), `actions`
  (`actions.run(id, input)`), `checkSchema` (a value against an action's input schema), `commands`
  (`commands.get(id)`, `commands.run(id)`), `lazy` and `lazyTool`, which make a command's `run` that
  loads its module first, `listed`, `keyed`, `grouped` and `mirror` for a point of the plugin's own
  (above), and `toBase64` and `fromBase64` for bytes kept as text:

  ```js
  import { app, lazy } from '../../src/plugin.js';
  api.commands.register('kiosk', { label: 'Kiosk', run: lazy(() => import('./tool.js'), 'startKiosk') });
  ```

- **`src/plugin/*.js`** (provisional), by what they are for: `model.js` (element operations, classes and their
  labels, hosts, properties, records kept one per item, views, materials), `geometry.js` (solids,
  sweeps, regeneration), `views.js` (what a view shows, paper and viewports, painting, picking),
  `tools.js` (the base class `Tool`, sketches, placing points), `ui.js` (dialog pieces such as `h`,
  `row`, `numIn`, `select`, dialogs, icons, the app's names) and `io.js` (IFC values, saving and
  opening, zip, the project file). Each also offers, as types only, the core's types for what it is
  about that the plugins here use (`ElementRec`, `ViewRec` and `Param` in `model.js`, `Vec2`, `Vec3` and
  `PartData` in `geometry.js`, `ViewController` and `OverlayGfx` in `tools.js`, ...): a plugin imports
  them with `import type`. They are the core's own types, typed as loosely as the core types them;
  `src/plugin-api/` (Types, below) is the strict typing of the plugin API.
- **A plugin's `public.js`**: what the plugins that require it may use of it besides what it registers
  (a base such as `massing-modelling`, `civil-terrain` or `mep-core` offers its catalog, its classes'
  helpers and its points there). Its other files are its own.
- **The helpers in `src/core/` that hold no state** (provisional): `geom.js` (2D geometry), `vec3.js`
  (3D vectors), `clip.js` (clipping) and `units.js` (lengths and their units), imported from where they
  are.

A name a plugin needs and none of these offers is added to the module it belongs in, and to
`docs/PLUGIN-API.md` with it (`node tools/plugin-api.mjs --write`): that is a change to the plugin API,
and reviewed as one. `tests/plugin_module.mjs` checks the modules and the list.

**The plugins in this repository do not all keep to this yet.** They were written before the plugin
API, and many still import values from the core's own modules (`src/model/params.js`,
`src/geometry/solids.js`, `src/tools/tool.js` and others) and other plugins' own files. Those imports are not part of the
API and can break with any change to the core: do not copy them into a plugin of your own. Where you
need a name the API does not offer, ask for it to be added (an issue, or a pull request that adds it
as above). `tests/plugin-imports.json` holds how many such imports each plugin has, and
`tests/plugin_imports.mjs` fails when one has more, so the number only goes down as the plugins move
onto the API.

### Types

`src/plugin-api/` holds the plugin API's types, in one place: the plugin's own fields, the `api`
that `activate` is given with every point on it, what each point takes, and the records a plugin
reads and writes. `src/plugin-api/declared.ts` declares every point as the kernel describes it;
`types/plugin-api.d.ts` re-exports it, for plugins in JavaScript and for
`tools/check-plugin-types.mjs`, which checks every plugin's index against it. A plugin in plain
JavaScript (one kept in a repository of its own) needs no build; one comment on its export is enough
for an editor that reads TypeScript's types (VS Code, WebStorm, Zed) to complete and check every call
to `api`. The comment goes between `export default` and the parenthesised object: over the `export`
line, TypeScript does not apply it and `api` is left with no type.

```js
import { app } from '../../src/plugin.js';

export default /** @satisfies {import('../../types/plugin-api').Plugin} */ ({
  id: 'kiosks',
  version: '1.0.0',
  requires: ['arch-walls'],
  activate(api) {
    api.categories.register('kiosk', { label: 'Kiosks', one: 'Kiosk', group: 'model', typed: true });
    api.commands.register('kiosk', { label: 'Kiosk', run: () => app.ui?.startTool('kiosk') });
  },
});
```

The editor completes every call to `api` from it. With `// @ts-check` at the top of the file, a
mistake also shows where it is made: a point that does not exist (`api.categoreis`), a command
with no `run`, an action with no `title`, a ribbon panel that is not `[title, items]`. Without it
a JavaScript file is not type-checked.
`types/plugin.schema.json` is the JSON Schema of `plugin.json`. Where the app hands a plugin
something of its own (an element's geometry, a drawing context, a tool), the type is left open:
that shape belongs to the class that makes it.

A record's fields are typed too. `src/model/fields.ts` declares the fields that the core, or more
than one plugin, reads (`ElementFields`, `ViewFields`, `TypeFields`, `MaterialFields`, and those of
the meta, family and file records); a field none declares reads as `unknown`, so it is checked
before it is used. A plugin in TypeScript declares the fields only it reads by adding to those
interfaces, in its index:

```ts
import type { declared } from '../../src/plugin-api/index.js';

declare module '../../src/model/fields.js' {
  interface ElementFields { kioskSigns?: string[] }
}

export const signsOf = (el: declared.ElementRecord): string[] => el.kioskSigns ?? [];
```

Every field is optional, since a record has only the fields of its class, and one from a damaged
file may lack even those. Code that reads a field checks it is there: `hasEnds(el)` and
`hasPoint(el)` (`src/plugin/model.js`) for a line's ends and a point, a guard or a default
(`el.width ?? 0`) for the rest. The linter refuses `x!` (biome.json). A name has one type whatever the
class: a plugin cannot give a name `fields.ts` declares another type, and where two classes keep
different values under one name, the name is typed as all of them and each class's code says which
it reads (`el.d as number`). TypeScript adds to an interface only in the module that declares it, so
this, and `src/ctx.js` for a member a plugin adds to the app (`AppContext`), are the two core modules a
plugin names in a `declare module`; `tests/plugin_imports.mjs` counts one of any other module as an
import of the core.

The rest of `src/plugin-api/` types some points strictly, in TypeScript: what a plugin uses to
register tools, commands and UI panels (`Plugin`, `PluginApi`, `CommandDefinition`, `PluginTool`,
`PanelDefinition`, ...) and to read and change the model (`ModelDocument`, `ElementRecord`, ...).
It is types only: the app never loads it. It gives those points exact types, which `declared.ts`
takes for them (so a plugin in JavaScript is checked against them too), and takes the other points
from it: records come out of the document read only,
`app.doc` may be null (plugins are activated before a project opens), a panel's object must have
`shown()`. A point moves from `declared.ts` to a strict file as it gets strict types.
`src/plugin-api/checks.ts` holds the strict types to the kernel's own code, and the declared
document, regeneration and action context to what the app hands a plugin, so `tsc -p .` fails when
they stop describing it. A plugin in TypeScript, as the plugins in this repository are, imports them
(the declared ones as `declared.CategoryDef` and so on), and uses `app` from `src/plugin.js` as it
is, as the tutorial (`docs/PLUGIN-TUTORIAL.md`) and every plugin here do:

```ts
import type { Plugin } from '../../src/plugin-api/index.js';
import { app } from '../../src/plugin.js';

export default {
  id: 'kiosks',
  activate(api) {
    api.commands.register('kiosk', { label: 'Kiosk', run: () => app.ui?.startTool('kiosk') });
  },
} satisfies Plugin;
```

`app` comes typed as the app itself (`AppContext`, `src/ctx.js`), and its `doc` as the document
(`declared.Doc`), which is what a plugin's own functions and the helpers of `src/plugin/` take.
`PluginApp` (`src/plugin-api/app.ts`) says which of its members a plugin may rely on, and when (no
project and no interface inside `activate()`), and `checks.ts` holds `app` to it; but do not type
`app` as `PluginApp`: its `doc` is then a `ModelDocument`, which a function taking `declared.Doc`
does not take and which lacks some of the document's functions (`addEl`), so code such as the
tutorial's no longer compiles (`tests/plugin_tutorial.mjs` checks that it does as it is written).

It runs as every module of the app does: imported by the name of the JavaScript it runs as
(`./tool.js` for `tool.ts`), with its types stripped (`serve.py`, `tools/build.mjs`; CONTRIBUTING.md,
TypeScript). Write only TypeScript that strips so: no enums, namespaces or parameter properties, and
a class's fields declared with `declare`. `tsconfig.json` checks every `.ts` file in `src/`,
`plugins/` and `types/` in strict mode and emits nothing; `tests/typescript.mjs` checks the
configuration, the program and the plugin API's types. three.js is imported as `three`, the name
the page's import map gives `vendor/three.module.js`, and typed by its declarations
(`types/vendor/three`), which `tsconfig.json`'s `paths` give that name: a tree laid over this one
with a `tsconfig.json` of its own gives `three` the same `paths`. web-ifc and pdf.js are typed by
their declarations beside them in `vendor/`, by the paths their modules have there.

## Editions

An edition is a manifest in `editions/`: which plugins a build loads and what the build is
called.

```json
{
  "id": "open",
  "plugins": ["datums", "arch-walls", "https://example.org/kiosks/index.js"],
  "branding": {
    "name": "...", "about": "...", "links": [{ "label": "...", "url": "https://..." }], "maker": "", "mark": "opencube",
    "copyright": "Copyright © 2026 ...", "licence": { "label": "AGPL-3.0-only", "url": "https://..." }, "sourceUrl": "https://...", "email": "...",
    "logo": { "src": "editions/<id>/logo.svg", "alt": "...", "height": 22, "aspect": 4.4 }, "icon": "editions/<id>/icon.svg"
  },
  "kiosks": { "roofed": true }
}
```

- **`plugins`**: the plugins to load, in the order they register (what registers first comes
  first in the app's lists). An entry is a plugin's id, its folder under `plugins/`, or the
  address of its module. That is how a third-party plugin is loaded, from wherever it is served;
  a relative address is taken from `plugins/`.
- **`branding`**: the product's name (the window's title, the portal bar, the welcome, About),
  the line About says of it, the links About shows, and `maker`: the maker's name where the
  interface names it beside the product (the names of the themes, as in "Acme Light"), or "" for
  none; and `mark`: "opencube" for the openCUBE mark in the portal bar, the welcome and About and
  as the page's icon, or "" for none (no mark, and a plain cube icon). What About says the
  build opens and exports comes from the plugins that are loaded, and the format it says projects
  are saved in is the one Save writes (the kernel's `projectFile` setting).
  About also shows the build's terms, from three more keys: `copyright`, the copyright line;
  `licence`, the licence's name (`label`, such as "AGPL-3.0-only") and the address of its text (`url`), or
  `null` for none; and `sourceUrl`, the address of the build's source code, which About links as
  "Source code". An edition under the AGPL-3.0 needs `sourceUrl`: the licence asks a program that
  people use over a network to offer them its source (section 13), so whoever runs a changed copy for
  others points it at their changed source (`tests/edition_open.mjs` fails without it). A build made with
  `tools/build.mjs` from a git checkout with no changes is stamped with its commit, and About then links
  the source at that commit (on GitHub or GitLab), so what it offers is what runs; a checkout with changes
  is stamped "modified" and links `sourceUrl` as it is. Under a licence, About also says the program comes
  with no warranty. After these, About links the third-party notices that every build carries beside its
  page (`THIRD-PARTY-NOTICES.md`, from `vendor/manifest.json`).
  `email` is the address people can write to the makers at, which the Feedback button (the plugin `feedback`) offers.
  Whoever serves a changed copy puts their own there, or leaves the plugin out.
  An edition can show its own logo and page icon, from files of its own, with two more keys: `logo`,
  the image the portal bar shows in place of the mark, and `icon`, the page's icon (the browser tab).
  Each names its file by its path in the app's folder, where `index.html` is: an SVG or PNG file the
  build carries, such as one an overlay keeps in `editions/<name>/`. Only such a path is taken: an
  address (`https://...`, `data:...`), a path from the top (`/`), out of the folder (`..`) or to a hidden
  name is left out, and said so on the console, so the files are the edition's own, never the
  network's or a project's. `logo` is `{ "src", "alt", "height", "aspect" }`: the file; its alt text (the
  maker's name, else the product's, where none is given); the height it is drawn at in pixels (22, as
  the mark, where none is given; 12 to 34, as the portal bar is 34 pixels high at its smallest); and its
  width over its height, which keeps its place in the bar while it loads (the file's own where none is
  given). Where a file does not load, the app shows what it would without it: the openCUBE mark where
  `mark` names it, else no logo, and the openCUBE mark or the plain cube as the page's icon. Without
  `logo` and `icon`, both are as `mark` says. The welcome and About show the mark as `mark` says,
  with a logo or without.
  `tools/build.mjs` carries the files an edition in `editions/` names into the build, wherever they are
  in this folder. `types/plugin.schema.json` gives the manifest's shape under `$defs.edition`.
- **What's new** can leave out notes that are not true of an edition: one built on this repository
  with names and a sample of its own, say, leaves out the notes that say the names are plain and the
  sample neutral. The kernel's settings name them, each as its entry's id and its place in the entry
  (from 0, as in `src/ui/whatsnew.js` or a plugin's `whatsnew.js`), a core note or a plugin's:

  ```json
  "kernel": { "whatsNew": { "leaveOut": ["2026-11-29-plain-names-neutral-sample:0", "2026-11-29-plain-names-neutral-sample:1"] } }
  ```

  A note left out is not shown and does not count against its entry: the entry shows whole, under
  its own title, with its other notes, and one whose notes are all left out is not shown. What is
  not such a text is ignored.
- **Every other key** is the settings of the plugin of that name, which reads them as
  `api.config`.

The app reads the manifest before anything else of it is loaded (`src/main.js`), then imports
the plugins it lists and activates them in dependency order (`src/kernel/editions.js`). If a
plugin cannot be loaded, or requires one the manifest does not list, the app does not start and
the page says which.

Which edition a page runs: the one its address names (`?edition=open`), else the one the page
names (`<meta name="opencube-edition" content="open">` in `index.html`), else `open`. The name
is a manifest in `editions/`, never an address. The tests run in the edition `OPENCUBE_TEST_EDITION` names,
else the open one (`tests/harness.mjs` loads it); `tests/edition_open.mjs` always runs in the open one.

What an edition has is written in its manifest and nowhere else: no code asks which edition it
is in. A plugin asks whether another plugin is there (`api.has`), or whether a class or a
command is registered.

### Plugins in a folder of their own (an overlay)

Plugins and editions can be made in a repository of their own and run on this one, as if their
files were in it. That folder, an *overlay*, is laid out like this repository: `plugins/<id>/`,
`editions/<name>.json`, `tests/`, `vendor/`. Its modules import this repository's by the paths
they would have in one folder (`../../src/plugin.js`, `../mep-core/public.js`), and
this repository finds its plugins and editions where it looks for its own.

```bash
OPENCUBE_OVERLAY=../my-plugins OPENCUBE_EDITION=mine python3 serve.py   # or: serve.py --overlay ../my-plugins --edition mine
OPENCUBE_OVERLAY=../my-plugins node tools/run-tests.mjs                 # this repository's tests and the overlay's
```

- **One owner per path.** An overlay only adds files: a file it has that this repository has
  too (or a plugin's folder of both) is an error, and `serve.py` and the tests stop and say
  which. A folder may be in both (`plugins/`, `editions/`, `tests/`): its listing is both.
- **Its own files** are not part of the tree: its `README`, `LICENSE` and start scripts, the
  names at its top that start with a dot, and a copy of this repository inside it, where it
  keeps one (a git submodule, say).
- **`serve.py`** serves the overlay's files and loads its plugins' `server.py`.
  `OPENCUBE_EDITION` names the edition the page starts: `index.html` is served with that name
  in its edition line.
- **The tests**: `tools/run-tests.mjs` runs the overlay's `tests/` and `plugins/*/tests` too, with
  `tools/overlay.mjs` loaded first in each, so their imports of this repository resolve. A test
  that reads files rather than importing them finds them with `locate(path)` and `list(folder)`
  (from `tests/harness.mjs`). `OPENCUBE_ROOT` names this repository for Python tests.
- **A built site** of an overlay's edition is the two folders copied into one.

`tests/overlay.mjs` and `tests/overlay_test.py` run the overlay in `tests/fixtures/overlay`.

### A project with elements of a plugin that is not loaded

A project made with more plugins than an edition has opens there with everything in it. The
records of a plugin that is not loaded stay as they are and are saved back unchanged, with the
record of which plugin wrote them and which plugin each class belongs to.

Such elements are drawn from the shape that was saved for them: their display parts, with their
materials, in 3D, cut in plans and sections, and written to IFC as proxies. They can be picked,
hidden, isolated, printed and deleted (with their host, or on their own). Properties and the
hover card say which plugin they require and show the record's own values, plain and read-only.
They cannot be made there.

They can be moved, raised, rotated, mirrored, copied and pasted, and their host carries them.
None of their own fields changes: what was done is kept on the record as `pendingTransform`, a
4x4 matrix (sixteen numbers, row by row) composed with any earlier one, and the shape is drawn
through it. A copy is the same record under a new id, with the composed transform. Where the
host of one changes shape, it is marked `needsRegen: true` and keeps its shape. When the
project is opened where the plugin is loaded, each such element is moved by its transform
through the rules of its class, the same Move, Rotate and Mirror use (`moves`, `ops.transform`
and `ops.raise`; nothing for one placed by its host), and both fields are taken
off. A class whose rules move nothing keeps the transform pending. Opening a project goes
through `project.opening(fn(json))`, which any plugin can add a step to.

Shapes are saved when a project is saved to a file, for the elements of the plugins the saving
edition names: the settings of the kernel's own part in its manifest.

```json
"kernel": { "shapes": ["kiosks"] }
```

A class whose elements are hidden inside their host, or too heavy to carry, says
`shape: 'box'` in its definition, and its box is saved alone. Shapes are no part of the
document: they are worked out from it at each save, and a file keeps only the ones of elements
its edition cannot make (`src/model/shapes.js`, `src/model/foreign.js`).

### The format a project is saved in

The other setting of the kernel's own part is the format Save writes projects in: a format a plugin
registers with `files.projectFormat`. The plugin `io-ifc-export` registers `ifc`, the IFC project file
(`docs/IFC-PROJECT-FILE.md`), and `io-ifc-import` opens one as the project it carries. The open
edition keeps its projects that way:

```json
"kernel": { "projectFile": "ifc" }
```

Open takes the kinds of file the edition's plugins open (`files.opener`), and the browser's autosave
and recent projects keep the project as the app does internally (its JSON). A plugin whose format is
that JSON, packed by `packProject`, opens its files with `app.files.openProjectJSON(file, handle)`,
and has the format id its files name read as a project with `acceptFormat(id)`. A project opened from
a file of another format than the edition saves is saved as a new file. Where an edition names no
format, Save writes the project's JSON (`.json`).

The third setting is `"walkPeople": false`, for an edition that leaves Walk's people out (models
this repository does not carry, so the open edition says it): Walk is then in first person only.

The fourth is `"startScreen": false`, for an edition that opens a project at once: the one this
browser autosaved last, or else the sample. The app otherwise starts on the start screen
(`src/ui/startScreen.js`), which offers the project left last, the others the browser keeps, a new
project, a file and the projects to start from (`starters.register`), after a first visit's choice of
layout, theme, mouse and keyboard (`src/ui/setup.js`), and says who the edition is from
its `branding`: its `about` in the welcome, its `links` at the foot, and, where `sourceUrl` is a
repository on GitHub, that repository's documentation and issues. The event `ready` comes when a
project is open, not when the screen shows. File > Start Screen shows it in either kind of edition.

The fifth is `"mobileViewer": false`, for an edition that starts in the editor on every device. The app
otherwise starts in a viewer (`src/ui/mobile/viewer.js`) on a phone or a tablet, which it knows by a
finger as the main pointer and by the size of the screen, never by the browser's name
(`src/ui/device.js`). It says, once on each device, that the app is made for laptops and desktops, and
then has models to open and look at: views, layers, a cut at any height, measuring, a walk, and the
details of what is tapped. Nothing in it changes a project: the editor's commands, keys and tools do not
run there, an edit made in any other way is refused, and what the browser keeps of a project stays as
it is. Its menu goes on to the full editor, and the main menu there comes back (Back to the Viewer).
`?viewer` in the address shows it on a computer too, and `?nostart` leaves it out. A plugin does nothing
for it: its elements and its kinds of view show there as in the editor, and its commands, tools and
panels stay in the editor.

### What an edition's earlier builds kept

The app keeps its settings in the browser under one name, `opencube` (`opencube.prefs`,
`opencube.layout`, ...), with the browser database its projects are kept in; a project's JSON says
the format `opencube-bim` and an object file's `opencube-object` (`src/kernel/namespace.js`). An
edition whose earlier builds kept them under another name says so, and what those builds kept
carries over:

```json
"kernel": { "formerly": "older-name" }
```

At start-up, before anything reads them, the browser settings of that name (`older-name.prefs`)
are copied to the new ones that hold nothing yet; the old database is read wherever the new one
holds nothing, and a key deleted from the new one stays deleted; projects and objects whose JSON
says the old format open, and are saved under the new one. The old keys are left as they were, for
an earlier build still open in another tab. An edition that names none carries nothing over.
Load Object takes `.ocobj` files; an edition whose earlier builds wrote objects under another
extension adds it in the plugin's settings: `"object-editor": { "alsoOpens": [".ext"] }`.

## Contribution points

Each call returns a function that undoes it.

### Classes of element

```js
api.categories.register('kiosk', { label: 'Kiosks', one: 'Kiosk', group: 'model', ifc: 'IfcBuildingElementProxy', typed: true });
```

`group` is where Graphic Settings lists it (`model`, `annotation` or `imported`). `typed` says its
elements have types; a number places the class in the type picker's order.

The definition can also say how the core's own tools treat the class's elements. Each is optional:

```js
api.categories.register('kiosk', {
  label: 'Kiosks', one: 'Kiosk', group: 'model', ifc: 'IfcBuildingElementProxy', typed: true,
  metrics: (el, geo) => [['Side', '3000']],            // the figures over its properties; or { tiles, warn, warnOn }, or { note }
  warnings: (el, geo, { doc, regen }) => ['...'],     // what Review Warnings says of one
  grips: (el, view) => [{ id: el.id, p, drag, drop }],   // what drags on one in a plan, a 2D view or a sheet (view: the one it is selected in)
  viewGrips: (el, view) => [...],                     // grips it has in every kind of view (viewGripsOnly: true: no others)
  surfaceAt: (geo, p) => z,                           // its top under a point: spot levels, slope arrows
  tag: (el, geo, { doc, type }) => ({ anchor, lines: [el.mark], shape: 'box' }),   // what a tag of one reads: a class that says it can be tagged
  volume: (el, geo) => mm3,                           // what the Volume column shows
  byHost: true,                                       // its elements are placed by their host (see below)
  hostOffset: 'off',                                  // with byHost: the field of its offset of its own from its host (a tag; see below)
  shape: 'box',                                       // where shapes are saved for editions without the plugin, its box alone
  typeSettings: (typeId) => handled,                  // what Type Settings opens for one of its types in place of the dialog (true: it took it)
  beforeTypeSettings: (type, doc) => { ... },         // before Type Settings shows one of its types: bring what its types pick from into the project
  ifcType: ['IFCBUILDINGELEMENTPROXYTYPE', 'NOTDEFINED'],   // its types in an IFC file (ifcTypes: { kind: [...] } for several)
  icon: 'furniture',                                  // its icon (src/ui/icons.js) in Properties, Type Settings and Filter Selection; 'family' when not said
  pickPriority: 2,                                    // which of the elements under the pointer a click takes first: lowest first, 5 when not said
  groupable: false,                                   // its elements cannot go into a model group
  selectSwitch: 'selLinks',                           // the switch at the end of the status bar that stops a click selecting them ('selLinks', 'selPdfs')
  pickLines: true,                                    // tools that pick a line take its straight lines; 'trace': all but Mirror by Edge
  partShared: true,                                   // an annotation of a plan that the plan's parts show and Detach Part copies
  contextTab: (els, doc) => ({ kind: 'kioskOpen', title: 'Selected: Open Kiosks' }),   // the tab a selection of its elements takes, or null
  typeProfiles: ['frameProfile', 'posts.profile'],    // the fields of its types that hold a profile (see Profiles, below)
  moves: 'point',                                     // how it moves by its shape: 'point' (p, turned by rot), 'line' (a to b), 'outline' (boundary)
  insert: true,                                       // an insert in its host (a door in its wall): placed along it by its distance t
  flip: (el) => ({ facing: !el.facing }),             // what Flip Orientation changes on one
  undimmed: true,                                     // a discipline's plan draws it as it is, not halftone
  height: (el, geo) => mm,                            // what the Height column shows (geo: its geometry, if it has any)
  walkMap: 'fitting',                                 // Walk's map draws it in a storey's plan as it draws furniture (or a layer of the site: below)
  walk: 'floor',                                      // Walk stands on it ('pass': walks through it)
  ground: true,                                       // its top is ground: what is placed on the ground in 3D lands on it
  pointDims: true,                                    // placed at a point: temporary dimensions to the nearest grids and walls ('top': lifted to its top)
  snaps3d: (el, geo) => [[el.p, geo.z1, 'center']],   // its points that snap in a 3D view while drawing
  alignToDrawing: true,                               // Align takes the edges of its plan drawing as references (a linked model)
  flipField: 'flip',                                  // Flip Orientation turns this boolean field (in place of flip)
  copiesWithHost: true,                               // its elements go with their host when it is copied, and not without it
  edges3d: false,                                     // drawn without edges in 3D views (thin bars would be all edges)
  xrayHost: true,                                     // shows through its host in 3D: the host drawn see-through (or (view) => boolean)
  scheduled: 'room',                                  // New Schedule offers it: after the class named (true: at the end)
  faceHost: true,                                     // Roof on Face goes on the faces of its elements (a mass)
});
```

The core asks these instead of naming classes. (`tests/kernel_classes.mjs` fails when the core names a class
that no plugin here brings, in a comparison, a list of classes, a `case` of a switch on a class or
`doc.byCat`; `tests/kernel-classes.json` lists any it still names. What the core does for a class goes on
the class's definition.)

A project keeps, for each class of its elements that a plugin brought, what an edition without that plugin
needs to treat them as the plugin would: `groupable`, `selectSwitch`, `hostOffset`, `partShared`,
`flipField`, `walk`, `walkMap`, `copiesWithHost`, `edges3d` and `xrayHost`, the plain values of its
definition (`meta.plugins.traits`; read with `classTrait(doc, cat, key)` from `src/model/foreign.js`).
Opened where the plugin is not loaded, its elements stay out of groups, follow their selection switch,
go to the clipboard with their host, are shared by a plan's parts, flip, are walked on or through, lie
on Walk's map, go with their host when it is copied, and are drawn in 3D as they were. A hook
(`flip(el)`, `metrics`, an `xrayHost` that asks the view) is not kept: where a class's Flip is a boolean
field, say `flipField` rather than `flip`, so that it is. A class whose elements show through their host
(`xrayHost`) has the host drawn see-through in a 3D view that shows them, and a click on the host takes
what is inside it first; given as a function, it is asked for each view (it can read a property of the
view that its plugin adds with `params.forViews`, such as whether the view shows the class). A linked DXF drawing (`io-dxf-link`) says it is
drawn under everything else, stays out of groups, follows the Linked models switch, has lines the
line tools pick and is shared by the parts of its plan:

```js
api.categories.register('cadLink', { order: 760, label: 'Imported CAD', one: 'CAD Link', group: 'imported', viewSpecific: true, icon: 'linkcad', pickPriority: 8, groupable: false, selectSwitch: 'selLinks', pickLines: true, partShared: true });
```

`pickLines` is read by Pick Lines in the line and sketch tools, by Align and by Mirror by Edge;
an imported PDF says `'trace'`, so that its lines are drawn along and aligned to but are not an
axis to mirror about. `contextTab` is asked when everything selected is of the class: the tab
takes the panels registered for that kind (`ribbon.addContextual({ kind })`) and the title given.
Roofs (`arch-roofs`) say it for roofs by profile and on faces:

```js
contextTab: (els) => (els.every((e) => e.form === 'profile') ? { kind: 'roofProfile', title: 'Selected: Roofs by Profile' } : els.every((e) => e.form === 'face') ? { kind: 'roofFace', title: 'Selected: Roofs on Faces' } : null),
```

A class of the MEP disciplines says its discipline, `mep` (`'mechanical'`, `'plumbing'` or
`'electrical'`: the plans that show it), and, for a duct, a pipe, a tray or a conduit, how it runs
(`run`). One with `mep` and no `run` is a component (a terminal, a fixture, equipment): the core
moves and turns it by its point, raises it by its offset (its type's where it has none), gives it
an Offset dimension in 3D and snaps to it there (`mepComponent(cat)` in
`src/model/categories.js`). `mep-hvac` registers air terminals so, through `mep-core`:

```js
mepClass(api, 'airTerminal', { order: 470, typed: 210, label: 'Air Terminals', one: 'Air Terminal', ifc: 'IfcAirTerminal', mep: 'mechanical', ceiling: true, schedule: [...] });
```

Elements are also moved, rotated and mirrored by their shape, as their class says (`moves`): at a
point (`'point'`: `p` moves, and `rot` turns with a rotation and is mirrored with a mirror, about the
element's own x axis unless its `ops.transform` gives `rot` itself: `turnOver` (`src/model/ops.js`)
turns it over left to right, `mirrored`, which its geometry then draws so, as placed objects, columns,
MEP components and custom objects do; 3D Text takes its mirror image's place and still reads), along a
line (`'line'`: `a` and `b`, which Split and Offset take as well) or by an outline (`'outline'`: the
`boundary` and its `holes`, reversed in a mirror so that it keeps its sense). `runs` of `{ a, b }`
move whatever the class. A class with a shape of its own says how with `ops.transform`, and how it
rises (a move up or down in a section or an elevation) with `ops.raise`; a class that says none of
these stays where it is. Columns (`struct-framing`) stand at a point and rise by their base and top
offsets, beam layouts are outlines and keep their direction edge when mirrored:

```js
api.categories.register('column', { ..., moves: 'point' });
api.categories.register('beamLayout', { ..., moves: 'outline' });
api.ops.raise('column', raiseBaseTop);     // raiseField(k, def), raiseBaseTop and raiseEnds: src/plugin/model.js
api.ops.transform('beamLayout', layoutXf); // (what else a mirror changes: plugins/struct-framing/beamLayout.js)
```

An MEP run (a class with `mep` and a `run`: `mepRun(cat)` in `src/model/categories.js`) moves and
rises by its two ends, is split and offset as a line, snaps in 3D by its ends, has an Elevation
dimension in 3D, and its ends drag the runs of its connector domain (`run.domain`) joined there.

A door, a window and a wall opening (`arch-openings`) say `insert: true`: an insert is placed along
its host by its distance `t` from the host's start. It slides along its wall when moved on its own,
rides with the wall when that rises, lands in the wall where its copy goes, is not mirrored or
pasted without its wall, and is left out of a group's extents. What Flip Orientation does to one is
its class's to say (`flip`): a wall turns its layers inside out, a door or a window faces the other
side; a class whose elements flip by a boolean field of theirs names it (`flipField`), which a project
keeps for an edition without the plugin:

```js
api.categories.register('bench', { ..., flipField: 'flip' });   // Flip turns el.flip
api.ops.raise('bench', raiseField('offset'));
```

In a discipline's plan (an MEP plan) the classes outside its own are drawn halftone, but for those
that say `undimmed: true`: storeys, grids and reference lines (`datums`), dimensions and spot
heights, text, keynotes, riser numbers, 2D lines and hatch areas, and tags. The Height column is
what a class's `height` says where it says it (rooms, `arch-rooms`, and spaces:
the height they enclose, `height: (el, g) => g?.height`), and the Volume column what its `volume`
says (walls, slabs, roofs, rooms, edge profiles, custom objects each say theirs). Walk's map draws
a class that says `walkMap: 'fitting'` in a storey's plan as it draws furniture, after the
fittings it names: `mep-plumbing` says it for sanitary fixtures. A class can instead be a layer of
the site under the map, in its own colours: `walkMap: { ground: 3, dark: [stroke, fill, width],
light: [...], trees: true }`, where `ground` places it among the core's ground layers (2 parking,
6 planting, 7 site elements, 8 floors, 9 roofs, 10 furniture, 11 casework) and `trees` draws its
circles as trees. Walk walks through the elements of a class that says `walk: 'pass'` (what is
inside its host, a site's limits) and stands on those of one that says `walk: 'floor'`.

An element says its host in `hostId`: one id, or a list where it has several (a steel
connection lists the member it is on and what supports it). Read it with `hostsOf(el)` from
`src/model/hosts.js`, which gives the list either way. The core does the
same for every class from that alone: an element is deleted with its host; when a host is moved,
rotated or mirrored, what it hosts gets the same transform; and the geometry of a hosted element
is made again when its host changes (`regen.hostedOf(id)` lists what an element hosts). A class
whose elements are placed by their host (a door on its wall: its place is a distance along the
wall, not a point of its own) says `byHost: true`: the core leaves those alone when the host is
transformed, since they follow anyway, and does not rotate one on its own. A copy of a hosted
element is hosted by the copy of its host where that is copied or pasted too. A class whose
elements are placed by their host at an offset of their own (a tag beside its element) says
`hostOffset` as well, the field that holds the offset (`hostOffset: 'off'`): one moved on its own
moves its offset, it is not mirrored on its own, and it is copied only with its host. Where code needs the storey of an element that has none of
its own, it asks its host's: `hostOf(doc, el)` (same module) is the host, the first where there
are several.

An annotation can have a host as well (a tag, a keynote placed on an element, a stair's riser
numbers): it is deleted with it. One with a point of its own (the keynote) is carried with its
host in plans, whose coordinates are the model's; in a section it stays where it is. An
annotation whose class is not loaded is left as it is.

### Properties and schedule columns

```js
api.params.register('kiosk', {
  instance: [{ key: 'side', label: 'Side', group: 'Dimensions', kind: 'len', get: (e) => e.side ?? 2000, set: (v) => ({ side: v }) }],
  type: (t, doc) => [{ key: 'roofed', label: 'Roofed', group: 'Construction', kind: 'bool', get: (t) => !!t.roofed, set: (v) => ({ roofed: v }) }],
  fields: { kioskSide: { label: 'Side', kind: 'len', get: (e, ctx) => e.side ?? 2000 } },
});
api.params.forAll({ instance: (cat) => (isMine(cat) ? [...] : []), fields: { ... }, columns: (cat) => ['kioskSide'] });
api.params.forAll({ fields: { kioskRent: { label: 'Rent', get: (e) => e.rent || '' } }, fieldsAfter: 'locMark' });   // columns listed after another
api.params.forViews((view) => (view.kind === 'plan' ? [{ key: 'kioskShow', label: 'Kiosks', kind: 'enum', ... }] : []), { order: 150 });
api.views.standardSetting({ key: 'kioskShow', label: 'Kiosks', fields: ['kioskShow'], kinds: ['plan'] });   // a View Standard can carry it
api.params.input('kioskSwatch', (value, onChange, param) => element);   // the input of a kind of property the core has none for
api.types.refs((type) => (type.cat === 'kiosk' && type.sign ? [type.sign] : []));   // the types a type uses: Purge Unused keeps them
```

`instance` are the element's Properties, `type` its Type Settings, `fields` the columns its
schedules (and view filters) can use. `set` returns the fields to change, never changes the
element itself. `params.forAll` adds to every class: this is how phases put *Built in Phase* on
every model class. What is added follows the class's own properties, lowest `order` first (0 when
none is given), so a plugin's rows keep their place whatever order plugins load in. Its `columns`
are the schedule columns on offer for a class besides the class's own. Columns are offered in the
order they are registered; `fieldsAfter` lists a registration's `fields` after the column it names
(curtain walls, `arch-curtain-walls`, put a facade's four columns after Grid Location so:
`api.params.forAll({ fields: FACADE_FIELDS, fieldsAfter: 'locMark' })`). `params.forViews` adds
properties to views, after their own (phases put *Phase* and *Phase Display* on plans, sections,
3D views and schedules this way), lowest `order` first (100 when none is given). A row goes at the
end of the group it names when the view has that group already, and after the rest otherwise:
Properties makes a card of each run of rows of one group. A View Standard carries such a property
where the plugin says it can, with `views.standardSetting({ key, label, fields, kinds })` (`kinds`:
'plan', 'section', '3d'; `props`, the rows it decides, are its fields when not said; `off: true`, not
carried by a new standard unless chosen): it is listed after the core's own settings.

A row's `kind` says which input it gets (`text`, `len`, `bool`, `enum`, `level`, `button` and
the others the core has). `params.input` brings the input of a kind the core has none for: the
function is handed the value, what to call with a new one, and the row, and returns the element
shown in Properties and in Type Settings (a property of kind `profile` gets its picker so). A row
of kind `button` says what it does with `action` (`'cmd:<id>'` runs a command) or, in Type
Settings, with `edit(type, apply)`: `apply(patch)` changes the type with the dialog's other
changes, on OK (the rails of a railing type are edited so). A row whose change reaches beyond its
own record (other records to change with it) says so with `apply(value, record, ctx)`: Properties
runs it in the change instead of `set`, and Type Settings runs it on OK, after the dialog's
patches, with `set` giving what the dialog shows until then. `types.refs` says which other types
a type uses, so that Purge Unused keeps them.

Profiles (the sections that railings, facade bars and slab edges are swept from, and other plugins' classes) are the
plugin `profiles`: a plugin whose types pick profiles requires it, gives its rows the kind
`profile` (`usage` says which profiles are offered, `none` what an empty choice reads), and
reads a section with `profileShape(doc, id)`. Its class says which fields of its types hold a
profile, `typeProfiles`: each a field, or `'outer.field'` for that field of an object or of each
item of a list. Purge Unused keeps those profiles, and deleting one points the types that use it
at its replacement; with `needsProfile: true` its types cannot do without one, so a profile they use is not
deleted without a replacement. Railings (`arch-railings`) say
`typeProfiles: ['topRailProfile', 'rails.profile', 'balProfile']`. A plugin adds a usage of its own
(`profileUsages.register(id, { label, family, anchor, hint, start, order })`: what profiles of it are called, the
family they go in, the insertion point its presets are made around, what the Profile Editor says at that point and
which way is out, and the preset a new one starts from) and presets of its own (`profilePresets.register(kind,
{ label, usage, params, make })`, one made for its usage alone keeping its own insertion point); `presetProfile` makes
a built-in profile from a preset. Built-in types that should be in a project the
first time something needs them go into one of its two kits, each loaded whole, once:
`profileContent.add({ kit: 'profiles' | 'envelope', order, types, defaults })` (in
`plugins/profiles/profiles.js`; `ensureProfiles(doc)` and `ensureEnvelopeKit(doc)` load them).
A class says with `beforeTypeSettings` that its kit is wanted before its types are shown.

### What a new project starts with

```js
api.catalog.register({
  materials: [{ id: 'm-kiosk', name: 'Kiosk Panel', cls: 'Metal', color: '#3366aa' }],
  types: [{ id: 'kt-std', cat: 'kiosk', family: 'Kiosk', name: 'Standard' }],
  defaults: { kiosk: 'kt-std' },        // the type a new element gets
  marks: { kiosk: 1 },                  // the first mark
  plans: (doc, storeys) => [...],       // more plans, listed after the floor plans
  views: (doc, storeys) => [...],       // more views: elevations, schedules
});
```

With `order`, a plugin's materials and types go where they belong among the others in a new
project (lowest first; the core's types are in runs of a class at 10, 20, ...).

### Geometry

```js
api.regen.register('kiosk', { geometry: (regen, el) => ({ z0, z1, bbox, sig, ... }) });
api.regen.addRule(({ doc, regen, changes, ids, cats, addCat }) => { if (cats.has('wall')) addCat('kiosk'); }, { order: 300 });
api.solids.register('kiosk', (el, geo, detail) => [part, ...], { cut: true, meshPick: true });
api.solids.register('kioskRail', railParts, { instanced: (el, geo, detail) => [{ mat, pos, matrices }, ...] }); // repeated shapes held once in 3D views

api.regen.share('kioskRoutes', (regen) => buildRoutes(regen.doc));        // regen.shared('kioskRoutes'), regen.drop('kioskRoutes')
api.regen.modify('beam', (regen, el, raw) => ({ a: { setback: 300 } }));  // change another class's geometry
api.regen.after((regen, el, geo) => { if (el.kioskSigns) geo.signs = signsOf(el, geo); }); // add to any element's geometry
api.solids.override('beam', (el, geo, detail) => parts || null);          // parts in place of another class's own
api.regen.ground({ at: (regen, x, y) => z, existing: (regen, x, y) => z });  // where the ground is
api.regen.path('kiosk', (regen, geo, { side }) => [[x, y, z], ...]);          // the line another element follows along one
api.regen.path('steps', line, { foot: (regen, geo, [x, y, z]) => z });        // and the height of what is under a point of it
```

`geometry` works out everything derived about an element from its record; return `null` when
there is nothing to make (a reference that points at nothing must not throw). Where it cannot be
worked out, throw: the element is not drawn, and the user is told and finds it in Model Checks with
your error's message. Where only a part fails, draw the rest and say what you left out with
`partFailed('its sign could not be placed', err)` (from `src/plugin/geometry.js`): the element is listed
the same way, and a helper of yours that is called while any element's geometry or 3D parts are made
can say so too, since the failure goes to that element. `sig` is a string
that changes when the geometry does. A rule says what else has to be worked out again after a
change: add ids to `ids`, or call `addCat(...classes)`; rules run lowest `order` first (1000 when
none is given), so a rule that reads what another added says so with its number. A rule that adds
only what can read the change keeps an edit cheap in a large model: `arch-walls` adds the walls with
an end near a changed wall, in a grid of wall footprints (`wallsReading` in its `geom.js`), and what
those walls host, not every wall; `addCat` works out every element of the classes, as before.

What a class works out from an element's record alone can be kept in `regen.base` (a Map by element
id): it stays until that record is written, even when the element is worked out again because of
another one (a wall's base: its line, layers and heights). A storey's enclosed areas
(`regen.levelRegions(levelId)`, which a room's and a space's geometry read through
`regen.regionGeo(el)`) are looked at again after a change to what bounds them and kept where the
outlines that bound them are the same; an element whose geometry read them is worked out again
when they come out different, without a rule, and kept otherwise:

```js
api.regen.register('room', { geometry: (regen, el) => regen.regionGeo(el) }); // arch-rooms: a room follows its storey's areas by itself
```

`solids` gives the 3D parts, and says how the views treat the class: `cut: true` lets sections cut the parts,
`meshPick: true` means a 3D view picks the element by its mesh only (not also by its plan symbol
on the working plane), and `in3d: false` keeps the class out of 3D views (a wall opening is only a
hole). IFC bodies are made from the parts too. A class whose elements repeat one shape many times
(a column's ties) can also give `instanced`: the same triangles for 3D views to hold, where a
part with `matrices` (16 numbers for each place, column-major as three.js keeps them, in world
millimetres; a `Float64Array`, so a place far from the origin keeps its precision until the view
measures it from its own origin) is one shape drawn at each, its `pos` about the shape's own origin, so
the view keeps the shape once instead of a copy for each place. Parts that give the same `pos` (the
same array) are held once however many elements draw them, and a part drawn at one place (16
numbers) is a mesh moved there: a linked model gives its baked triangles at each of its placements
this way. Such a part is drawn without edges unless it gives `edges` (segment ends,
in the shape's own coordinates); the cut of a section, exports and everything else still take the parts.

Five more points are for geometry that crosses classes. `regen.share` is for something worked out
once for many elements (a network of pipes): `regen.shared(name)` builds it when first asked and
keeps it until a rule calls `regen.drop(name)`. `regen.modify` lets a plugin change the geometry
of another plugin's class while it is worked out, in the terms that class sets (a beam takes
`{ a, b }` with `setback`, `ext`, `abs` and `cope` for each end; steel connections use it).
`regen.after` runs once an element's geometry is made, whatever its class, and adds to it (face
finishes put an element's finishes there); it should leave alone the elements it has nothing for.
`solids.override` answers for an element's parts in the cases it knows (a beam a connection has
coped) and returns `null` for the rest. `regen.ground` says where the ground is: `regen.groundZ(x, y)`
and `regen.existingZ(x, y)` ask every provider in turn, so anything can stand on the terrain
without knowing which plugin made it.

Geometry is never stored in the document. It is always derived, so two people editing at once
cannot disagree about it.

`regen.path` is how one class runs along another without either importing the other: a railing
hosted on a stair or a ramp asks the host's class for the line up its left or right side. Where
the line runs over what it is on, as a railing's does along the noses of the treads, `foot` gives
the height of what is under a point of it, and the balusters stand on that.

### Plan, section and elevation graphics

```js
api.planDisplay.register('kiosk', (ctx, el, geo) => { ctx.push({ id: el.id, cat: 'kiosk', t: 'poly', pts, stroke: '#000000', w: 'proj', z: 30, pick: 'area' }); ctx.pt(el.p, 'center', el.id); });
api.planDisplay.register('kiosk-notes', { order: 220, draw: (ctx) => { ... } });
api.planDisplay.register('kiosk-shelves', { order: 125, elements: [{ cats: ['kshelf'], draw: (ctx, el, geo) => { ... }, reads: (ctx, el, geo) => ... }] });
api.sectionDisplay.register('kiosk-datum', { order: 90, draw: (ctx) => { ... } });
```

A function is called for each visible element of the class it is registered under. An object
with `draw(ctx)` is a pass that can draw anything; passes run in `order`. In plans, a pass at
`OVERRIDES_AT` (from `src/plugin/views.js`) or later runs after the view's Graphic
Overrides, so they leave it alone. `ctx` has `doc, regen, view, R` (the view range), `paper(mm)`,
`detail`, `push(item)`, `pt` and `seg` (snap points and lines), `shown(el)`, `halftone(el)`.
Sections get the cut of every class from its solids; a pass adds what is drawn besides.

A plan view keeps what it drew between drawings, so that an edit draws again only what it
reaches. A pass with `elements` is drawn one element at a time: each part names its classes
(`cats`, or `test(el, ctx)`), and its `draw(ctx, el, geo)` is called for each element the view
shows, in the order of the document. The view keeps what an element drew while the element, its
geometry (compared by value), the view drawn and the project's records that are neither elements
nor views (types, materials, families, settings, storeys) stay the same, and while what
`reads(ctx, el, geo)` returns stays the same: a part whose drawing depends on other elements, or
on views other than the one drawn, says so there (an opening reads whether its wall is cut; a beam
whether a slab covers it). So a change to another view (a sheet, a schedule, a section) leaves
what a plan kept alone, but for what reads that view. `draw` can `ctx.keep(value)`, and the pass's
`after(ctx, kept, memo)` draws what comes of the elements together (the outline of the cut walls),
with `memo` to keep its own work in from one drawing to the next. A pass with `draw(ctx)` and
`reads(ctx)` is kept whole until what `reads` returns changes (the markers of other views read
the views that mark themselves in the plan, where each is placed and the model's extent); any
other pass, and a function per element, is drawn again every time. Annotations are kept one at a
time too, as their classes say (`annotations.register` below). What a plan's display list holds
is shared with the next one, so nothing changes its items afterwards. Sheets, the walk view's map
and Tag All keep the plans they draw in the same way (`keptPlans` in `src/views/display.js`).

### Schedules

```js
api.schedules.register('kiosk', { fields: ['mark', 'level', 'kioskSide', 'count'], available: [...], totals: true });
api.schedules.register('kioskVisit', { fields: ['count'], rows: (doc, regen) => [...], rowUI: { noun: ['visit', 'visits'], empty: 'No visits.', click, open } });
api.schedules.filter((doc, view, el) => !el.kioskClosed);                  // false leaves an element out of every schedule of elements
api.schedules.action({ id: 'kioskMail', label: 'Mail', title: 'Send the schedule', order: 35, run: (view) => { ... } }); // a button over every schedule
```

`fields` are the columns a new schedule of the class starts with, `available` the ones on offer.
`rows` is for schedules of things that are not elements, and `rowUI` says what their rows do.

### IFC

A class's plugin reads its IFC class in with a reader of its own (`plugins/<id>/ifcRead.js`), handed
the importer: what reads the file, what it keeps and the helpers classes share.

```js
api.ifc.export.register('kiosks', { order: 900, run: (ifc) => { for (const k of ifc.doc.byCat('kiosk')) ifc.S.add('IFCBUILDINGELEMENTPROXY', ifc.pgid(k), ifc.oh, 'Kiosk', ...); } });
api.ifc.export.element('kiosk', (ifc, el, geo, { st, t, pl, name }) => ifc.S.add('IFCBUILDINGELEMENTPROXY', ifc.pgid(el), ifc.oh, name, null, name, pl, body, null, null));
api.ifc.import.register('kiosks', { order: 50, classes: ['IFCFURNITURE'], read: (importer, id) => made });
api.files.opener('.kiosk', { label: 'Kiosk list', mime: 'text/plain', open: (file) => { ... }, read: (bytes, doc, opts) => { ... } });   // a kind of file Open takes
```

An export pass writes its elements with the writer and helpers on `ifc` (the writer is the plugin
`io-ifc-export`; the values a pass hands it, `E`, `I`, `T`, `bool`, `label`, `ident`, `real`, and
`ifcGuid` are in `src/plugin/io.js`, so a class's plugin does not need the writer's); a
property set of the app's own is named with `psetName('Kiosk')` (`openCUBE_Kiosk`: one prefix for
all of them, `PSET_PREFIX`), and a reader looking one up with the importer's `pset` also finds it
under the names such sets had in older files; a pass
that writes flows adds `units: (doc) => ['flow']` so the file declares their unit. A
reader is given each entity of the IFC classes it names and returns whether it made something
from it; what nothing reads comes in as generic geometry. The frames and rounding a
reader works with (`IDENT`, `fx`, `round1`, `round2`, `round6`, `lowOf`, `highOf`) are in
`src/plugin/io.js`, and its vectors in `src/core/vec3.js`. `files.opener` is for a kind of file besides the
app's own: Open offers it in its dialog (by `label` and `mime`), looks for it in a zip, and hands
the file to `open` with the handle to save it back to (`open(file, handle, { asks })`; the handle is null
where the browser gives none, or the file came out of a zip; `asks: false` says that the file is only to be
looked at, in the viewer on a phone or a tablet: open it as it is, with no questions and no report but of
what failed); `read`, where the kind has it, reads one into a document (a linked model is read this way). An `.ifc` file is opened and read through it
by the plugin `io-ifc-import`: an IFC project file opens as the project it carries, any other IFC
file is imported.

```js
api.files.projectFormat('kiosk-json', { ext: '.kiosks', label: 'Kiosk project', mime: 'application/json', write: (doc, regen, { json, extras }) => JSON.stringify({ json, extras }) });
api.files.projectExtra('kiosk-notes', { write: async (doc, { store }) => ({ notes: [...] }), read: async (data, doc, { store }) => { ... } });
api.files.browserCache('kshelfCache', { label, info: async () => ({ count, bytes }), clear: async () => {}, note, order });   // what it keeps in this browser outside the project: File > Browser Storage
api.ifc.psets.register('kiosk', { write: (record) => ({ Kiosk: { Size: label(record.size) } }), read: (sets, { id, cat }) => ({ id, cat, size: sets.Kiosk.Size }) });
```

`files.projectFormat` is a format Save writes the project in, where the edition names it (the
kernel's `projectFile` setting): `write` is handed the project as it is saved (`json`, its
collections by id as in `migrate`, with the shapes of the elements an edition may lack) and what
plugins keep in a project file besides (`extras`), and returns the file: its text, its bytes (a
`Uint8Array`, saved as a Blob) or a Blob; reading such a file back is its `files.opener`'s, which
hands `app.files.loadProject({ json, extras }, name, handle)` what it read. A format that keeps no
`extras` says so (`extras: false`): they are then not worked out when it is saved.
`files.projectExtra` is what a plugin keeps in a project file besides the records, such as data it
keeps in the document store rather than in the project: it goes wherever the file goes (what its
`read` returns is awaited and not read). In the IFC project file an element's record is on its entity
in one set; `ifc.psets` lets a class keep it in sets of its own instead, `write` giving them (named
without the prefix) and `read` making the record again from them. An entity a pass writes for the
project that is no one element's (the `IfcGrid` of all the grid lines) is pushed to
`ifc.written`, so that the project file marks it as the app's and does not read it again as
something another program added.

`ifc.export.element` is for a class written one element at a time, in the order of the document,
among the others written so. The writer adds the entity and returns it; its storey (`st`), type
(`t`) and placement (`pl`) are found for it, and its material, its place in the storey and its
type's objects are filled in after.

### A class of MEP element

The plugins of the disciplines bring their classes through `mepClass(api, cat, def)` from
`plugins/mep-core/public.js` (and require `mep-core`). The network, geometry, solids, properties,
plans, tools and IFC of `mep-core` are the same for every class: what differs is what the class
says in its definition, which `mep-core` reads and never names. Pipes, from `mep-plumbing`:

```js
mepClass(api, 'pipe', {
  tag: runTag, order: 490, typed: 180, label: 'Pipes', one: 'Pipe', ifc: 'IfcPipeSegment', mep: 'plumbing', systems: true,
  run: {
    domain: 'pipe', fitting: 'Pipe Fitting', belowSlab: 250, slope: true,
    section: { shape: 'round', sizes: PIPE_SIZES, d: 50, od: pipeOD, showOD: true },
    ifc: { pre: 'RIGIDSEGMENT', port: 'PIPE', fitting: 'IfcPipeFitting', qto: ['Qto_PipeSegmentBaseQuantities', 'GrossCrossSectionArea'],
      type: (text) => (/pvc|dwv/.test(text) ? 'pt-pvc' : /copper/.test(text) ? 'pt-copper' : 'pt-steel'), size: (text) => ... },
  },
  schedule: ['systemType', 'systemName', 'type', 'size', 'length', 'level', 'count'],
});
mepClass(api, 'sprinkler', { ..., ifc: 'IfcFireSuppressionTerminal', ifcPre: 'SPRINKLER', ceiling: true, systems: true, flow: true, ifcRead: { IfcFireSuppressionTerminal: () => 'sp-pendent' } });
```

A class with `run` is a run (ducts, pipes, trays, conduits), joining others of its connector
`domain` and the connectors of components in it; one without is a component. A run's `section`
says how it is sized: by width and height (`shape` `'rect'` or `'channel'`), by diameter (where
the shape is `'round'`, or a function of the type gives it, as ducts' does), or by nominal
diameter (`sizes`, with the outside diameter `od(dn, type)`; such a run draws single-line except at
High detail); `w`, `h` and `d` are what a run without its own size takes. `slope` lets the tool lay
it to a fall. `systems` puts its elements on systems that have a system type: a run shows its
System Type and carries a flow, a component the systems it is on; a run without it has a Service
Type and its runs are named after the class. A component says `flow` (a design flow of its own),
`load` (an apparent load), `ceiling` (it hangs under the slab above and shows in ceiling plans),
`ceilingAbove` (a type set higher than this hangs there as well), `onWall` (placed near a wall, it
sits on its face) and `source` (equipment a system starts from: supply leaves it, return comes
back to it). For IFC, a run's `run.ifc` gives its predefined type, its ports' kind, its fittings'
class and its quantities, and, reading one in, the type it takes from the words of its names
(`type`) and its nominal size (`size`); a segment is read as the class with its IFC class and
predefined type, else the first with its IFC class. A component's `ifcRead` names the IFC classes
it is read from and the type each takes, from the predefined type, the words and the
classification of its system; `ifcPre` is the predefined type it is written with when its type's
shape has none of its own.

### Commands, ribbon, shortcuts, tools

```js
api.commands.register('kiosk', { label: 'Kiosk', icon: 'furniture', keys: ['KI'], creates: 'kiosk', run: () => app.ui?.startTool('kiosk') });
api.commands.setState('kiosk', { disabled: true, reason: 'Open a plan first' });   // or { hidden: true }
api.commands.register('kioskPanel', { label: 'Kiosks', run: toggle, active: () => isOpen() });   // its button shows as on while active() says so
api.commands.register('kioskRow', { label: 'Kiosk Row', creates: 'kiosk', makes: (el) => !!el.row, run });   // Create Same Type on a kiosk in a row starts this one
api.commands.register('kioskSheet', { label: 'Kiosk Sheet', typed: false, exports: 'KSK', run: (viewId) => { ... } });   // not offered in the command line; About lists the format
api.tools.register('kiosk', { create: (...args) => new KioskTool(...args), creates: 'kiosk' });
api.tools.idle(() => (editingKiosk ? new KioskEditTool() : null));   // what runs when no tool is set, in place of Select, while it gives one
api.shortcuts.register('KK', 'auditKiosk');
api.ribbon.addTab({ id: 'kiosks', label: 'Kiosks', panels: [['Place', ['kiosk']]], mode: 'build', at: 1 });   // a tab of its own, in a mode
api.ribbon.addPanel('architecture', ['Kiosks', ['kiosk']]);
api.ribbon.addContextual({ kind: 'kiosk', panels: [['Kiosk', ['auditKiosk']]] });   // while a kiosk is selected
api.ribbon.addPanel('architecture', ['Rooms', [null, [null, 'kioskTag']]], { at: 4 });   // a tool in the stack of Architecture's Rooms panel (its fifth)
api.styles.add(new URL('./kiosks.css', import.meta.url));   // a stylesheet of its own, while it is loaded
api.ribbon.addQuick('kiosk', { at: 5 });   // a button on the quick access bar, at its place among the kernel's
api.views.explorerItem('sheet', { label: 'Kiosk Sheet', command: 'kioskSheet', order: 35 });   // in a sheet's menu in the Project Explorer
api.fileMenu.add({ label: 'Kiosks to CSV', command: 'exportKiosks', order: 155 });   // the main menu: or { label, run, icon }, { head }, { separator: true }
api.settings.addDialog({ command: 'kioskSettings', group: 'Kiosks' });
api.settings.addSection({ key: 'kiosks', title: 'Kiosks', order: 50, rows: ({ sw, div, esc, refresh }) => [sw('Open late', on, set, 'After hours')] });   // the Settings panel
api.contextMenu.add(({ view, event, selection }) => ['-', { label: 'Audit kiosks here', run }]);   // the right-click menu in a view
api.properties.addSection('kiosk', { id: 'audit', render: (els, ctx) => element });
api.panels.register('kiosks', { label: 'Kiosks', icon: 'furniture', spot: { dock: 'right' }, el: () => new KiosksPanel() });
api.icons.register('kiosk', '<rect x="7" y="9" width="18" height="16" rx="1"/><path d="M5 9h22l-3-4H8z"/>');   // an icon of its own (icon: 'kiosk')
```

The main menu's entries go in the group their `order` puts them in: File from 10, Export 90, Import 165,
Objects 195, Project 215, Interface 245, More 400 (where an entry with no `order` goes) and Help 790. A `head`
of your own starts another group, which holds the entries after it, up to the next heading. An entry shows its
command's icon, or the `icon` it names.

A panel is `[title, items]`; an item is a command id (a large button), an array of ids (a stack of
small ones) or `{ split: [...], labels: [...] }`. A tool brings a tab of its own while it runs with
`contextTab()`: `{ title, panels: [{ title, items }] }`, its items command ids or buttons of its own
(`{ label, icon, big, on, run }`), or stacks of them; a class's `contextTab` is another thing, the
kind of panels a selection of its elements takes and the tab's title. A tool that draws in 3D gives
what it would make now with `ghosts(view)`, handed the 3D view it previews them in. `creates` names
the class a command or tool makes, so that someone who may not add that class sees it switched off
with the reason, and Create Same Type on an element of that class runs it. `typed: false` keeps a
command that needs something picked first (a view, a sheet, a place) out of the command line;
`exports` names the format a command writes, as About lists it. `icon` names one of the app's
icons (`src/ui/icons.js`) or one the plugin registers with `icons.register(name, body)`: the inside
of a 32 by 32 drawing, drawn as the app's are (lines in `currentColor`, no fill; `fill="#fff"` takes
the theme's paper colour), under a name no icon has. `ribbon.addQuick` puts a button on
the quick access bar beside Undo and Redo, at its place among the kernel's (counted from 0 with the
lines between them; at the end without one). `views.explorerItem` adds an entry to the Project
Explorer's menu of a view of a kind, which runs its command with the view's id (or with
`arg(view)`); entries go by `order` around the kernel's own (Export PDF at 20, Export to CSV for a
schedule), and a sheet's end with a line.
A command's `keys`, and those of `shortcuts.register`, are what it comes with: two or three letters or digits
(`'KI'`), a function key (`'F9'`) or a key with Ctrl or Alt (`'Ctrl+Shift+E'`, `'Alt+K'`; Ctrl is also a Mac's
Command). Whoever uses the app may choose others in Keyboard Shortcuts, and a key they chose for another command is
that command's, so a plugin's text should not promise a key.
`commands.setState` is how anything hides or switches off a command; the ribbon, shortcuts, the
command line and command search all follow it. A panel is a part of the window that docks, tabs
and floats with the others; `spot` says where it opens the first time, and `app.ui.win.toggle(id)`
shows and hides it.

A tab of a plugin's own (`addTab`) is in the mode it names (`mode`: `build`, `concept`, `analyze`,
`document`, `exchange` or `project`, from `src/ui/modes.js`; Build when it names none), at `at` among
the mode's tabs, counted from 0 (after them when not said). `at` gives a panel its place: among a tab's panels, counted from 0, where the tab's own panels are
at their index in `addTab`'s list (a `null` there keeps a place free), or among the panels a
selection adds (`addContextual`, whose panels go at `at`, `at + 1`, ...). Panels at one place with
one title are one panel, and their items are laid over each other by place the same way: each item
at its index, a `null` leaving that place to another plugin or the kernel, a stack at the same place
as another stack being one stack; the places left empty close up. A panel without `at` goes after
the others. This is how a plugin that an edition can be without puts its tools among the kernel's:
the kernel's layout (`BUILTIN_TABS` and `BUILTIN_CONTEXT` in `src/ui/ribbon.js`) names only the
commands every edition has, with a `null` where such a plugin's panels go. `styles.add(url)` puts a
stylesheet the plugin carries in the page (a `<link>` after the app's own) while the plugin is
loaded; the windows panels pop out to copy it.

### Sketches

```js
api.sketch.registerKind('kioskYard', {
  label: 'Kiosk Yard', typeCat: null, closed: true, pick: 'lines', in3d: true, ghost: true,
  edits: (el) => el.cat === 'kiosk' && !!el.yard,             // Edit Outline opens this kind for such an element
  init(tool) { tool.kioskSide = 2500; },                      // its settings, kept on the tool
  load(tool, el) { tool.kioskSide = el.side; return el.yard; }, // editing: the settings, and the outline's points
  options: (tool) => [opt.len('Side:', tool.kioskSide, (v) => { tool.kioskSide = v; })],
  elements: (tool, r) => r.loops.map((l) => ({ cat: 'kiosk', levelId: tool.levelId, yard: l.pts, p: centre(l.pts) })),
});
app.ui?.setTool(new SketchTool('kioskYard'));                 // from src/plugin/tools.js
```

The sketch tool draws closed loops (`closed: true`) or one path, in a plan or on a plane in 3D,
with Pick Walls, the Edit commands and Finish and Cancel; the kind says what the outline becomes.
`elements(tool, r)` is given the loops (`r.loops`, each `{ pts, slopes }`) or the path (`r.path`) and
returns the elements; Finish adds them in one transaction, or, when an element is being edited,
replaces its outline. `ready(tool)` is called once the tool has started, with an edited element
loaded and the prompt set (a ceiling starts in Pick Room there). The other hooks (`start`,
`planeZ`, `prompt`, `draw`, `ghosts`, `keep`, `finish`) and the options of a kind (`room`,
`toCore`, `editInPlan` and the rest) are listed at the top of `src/tools/sketch.js`.

### Actions

```js
api.actions.register('kiosks.count', {
  title: 'Count Kiosks',
  description: 'How many kiosks the project has.',
  input: { type: 'object', additionalProperties: false, properties: { storey: { type: 'string' } } },
  example: (ctx) => ({}),                                   // an input it runs with
  run: (input, ctx) => ({ n: ctx.doc.byCat('kiosk').length }),
});
```

An action is something the app can do, with a name, a JSON schema for its input and a plain
result. `actions.run(id, input)` runs one without the interface, `actions.list()` describes them
all, and `actions.guards.register(fn(id, input, ctx))` lets anything refuse one by returning the
reason. Guards are also asked by `actions.why(id, input)`, which runs nothing, so a guard only
answers; to do something when an action that was run is refused (tell the user more, log it),
listen for `app.bus` `'actionRefused'` (`{ id, input, reason }`). `ctx` is `{ app, doc, regen }` of the app unless the caller passes its own; an interface
may add what is not data, as a panel that runs actions for a while does: `signal` (an AbortSignal, for Stop) and
`emit(event)` (progress as the action goes). The input
schema is checked for `type`, `enum`, `required`, `properties` (and `additionalProperties: false`),
`items`, `minItems`, `minimum`, `maximum`, `minLength` and `maxLength`, and every number anywhere in
the input must be finite (NaN and Infinity cannot be saved). Give a size, a height or a count its
`minimum`: the schema is what stands between an odd value and the action's code.

A command that does something is a thin wrapper over an action: it gathers the input (the
selection, what a dialog asks), runs the action and shows what came of it (a message, the new
selection, a file saved, a view opened). What the action does is all in the action, so a script,
a test or another plugin gets the same result without the interface. A plugin keeps its actions
in its own `actions.js`; `plugins/io-obj-export/actions.js` and `ui.js` are the pattern (Export
OBJ runs `io.exportOBJ` and saves the file it gives). A tool that is drawn or picked
in a view stays a tool. Every action says an example input (`example(ctx)`), and
`tests/actions.mjs` checks that each one's example fits its input schema.

### What follows an edit

```js
api.ops.transform('kiosk', (el, map, opts) => ({ p: map(el.p) }));        // how it moves, turns, mirrors
api.ops.raise('kiosk', (el, dz, typeOf) => ({ offset: (el.offset || 0) + dz })); // how it rises (a move up or down in a section)
api.ops.onCopy('kiosk', (copy, original, ctx) => { copy.mark = ''; });     // before the copy is added
api.ops.onDelete('kiosk', (el, { doc }) => { ... });                       // what goes with it
api.ops.onMove('kiosk', (el, { doc, set, delta }) => { ... });             // what follows it
api.ops.onEdit('kiosk', (el, { view, event }) => handled);                 // what Edit (a double-click) does
api.ops.clip('kiosk', { carry: (el, { doc }) => extra, paste: (copy, extra, { doc }) => { ... } }); // what goes to the clipboard with it
api.ops.stamp((doc, obj) => { if (obj.cat === 'kiosk') obj.season = seasonNow(doc); }); // what a new element is given before it is stored
api.ops.settle((doc, regen, tx) => { ... }, { order: 20 });                // what follows any edit, at its end and inside it
api.integrity.register((doc) => [{ coll: 'elements', id, field, ref, message }]);   // references that point at nothing
```

These run inside the transaction of the edit that caused them, so the edit and what follows it
are one undo step and reach other people as one change. Never write to the document from a
`change` listener: that makes a second change that others may receive without the first.

`ops.settle` is for what has to hold after any edit, whatever made it: the function is called
once at the end of the outermost edit, with its transaction still open (`tx.changes` is a Map of
what changed, `{ coll, id, before }` for each record: `tx.changes.values()`), and what it writes is
part of that edit. Steps run lowest `order` first (100 when not said), among the core's own: views
that follow a View Standard, a
Clip Zone or their parent plan (50). Locked and equally spaced dimensions settle this way, before
views follow (10), and a Beam Layout that changed lays its beams out again after them (60). A step must leave alone what is already as it should
be, or edits would never end.

`ops.clip` is for a class whose elements need more than themselves to be pasted: `carry` gives
what goes to the clipboard beside the element on Copy and Cut, and `paste` is handed it with the
copy, before the copy is added (a custom object carries its definition, so it can be pasted after
it was cut, and the copy gets a definition of its own).

### The working plane of views

```js
api.views.workPlane({
  frame: (view) => ({ o, u, v, n, set, horizontal, vertical, levelId, label }),   // the plane of a view's controller
  place: (view, levelId) => ({ levelId, offset }), z: (view) => elevation,        // where something placed in the view goes
  params: () => rows,                                                             // its rows in a view's Properties
  draw2d: (g, view) => { ... }, draw3d: (ctx, view) => { ... },                   // how it shows over a view
});
```

Each view has a plane it places and models on (Set Working Plane). One plugin brings it. Each
function is handed the view's controller (as a tool is: `view.kind`, and `view.view` the view's
record), and `params` is asked for every view's rows. A tool that places on it asks
`viewWorkPlane()` (from `src/plugin/tools.js`) for the `frame` of the view it works in: `set` says
the view has a plane of its own, and without one the tool goes on as it would in a plain view. The
maths of a frame is `src/core/vec3.js`, and picking in a view (the face
under the pointer, the ray of a screen point, the point of a plane at a pointer event) is
`src/views/pick3d.js`; neither needs the plugin. A kind of view is handed the plane's rows with
the other rows views share (`params(view, { name, opening, scale, detail, vg, style, workPlane })`)
and puts them where it wants them; they are none where no plugin brings the working plane.

### Objects

```js
api.objects.runtime({
  geometry: (doc, type, el, family) => ({ parts, ... }),      // a type made from an object definition, for one element
  typeParams: (type, doc) => rows, instanceParams: (el, doc) => rows,   // the type's settings; its elements' occurrence properties
  field: (name, doc) => def, fieldKeys: (doc, cat) => ['fp:Width'],    // the properties of objects as schedule columns
  classes: () => ['furniture', 'generic'],                    // the classes a custom object can be made in
});
```

Object definitions are records of the document (`doc.c.families`, `doc.family(id)`), and a type
made from one names it (`type.familyId`). What turns a definition into geometry and properties
is the objects' runtime, which one plugin brings. A class whose types can be made from objects
asks `regen.familyOf(type, element)` for the geometry (doors, windows and placed objects do) and
needs no more than that; Type Settings, Properties and schedules ask the runtime for the rest, so
it gives every function above (`field` is asked without `doc` for the open project).
Without a runtime such a type has no geometry and shows only the settings every type has.

### Keynotes

```js
api.keynotes.list({ options: (doc) => [['', 'None'], ['A1', 'A1 Blockwork'], ...] });   // the project's keynotes, as choices
```

Every element and every type has a Keynote row among its identification rows, and a material has
a keynote in the Materials dialog. What can be chosen there is the project's keynote list, which
one plugin brings (a second is refused). The row itself is the core's, so it keeps its place in
each class's rows; without a plugin that brings the list it is not shown, and what elements, types
and materials have stored (`keynote`) stays as it is.

### What's new

```js
import NOTES from './whatsnew.js';   // [[entry id, place in it, text], ...]
api.whatsNew.notes(NOTES);           // this plugin's notes in the app's entries (src/ui/whatsnew.js)
api.whatsNew.entry({ id: '2026-12-01-kiosks', date: '2026-12-01', title: 'Kiosks', items: ['...'] });   // or an entry of its own
```

What's new shows the notes of the plugins that are loaded. The app's entries say how many notes
each has in all; an entry with only some of them shows those under a plain title, since its own
names features that are not there, and one with none is left out. An edition leaves out by name the
notes that are not true of it, and they do not count against their entry (Editions). A change a user
can see comes with a note: in `src/ui/whatsnew.js` for the core, in the plugin's `whatsnew.js` for a
plugin.

### Views, the sample

```js
api.views.registerKind('timeline', { controller: (viewId) => new TimelineView(viewId), params: (view, { name, opening, scale, detail, vg, style }) => [{ key: 'span', label: 'Span', group: 'Identification', kind: 'text', ... }, name, opening], paper: { info: (view, { doc, regen, scale }) => ({ w, h, ... }), items: (info, frame) => [item] }, marker: (view, { doc, regen, range, push, paper, ref }) => { ... }, title: (view) => `Timeline: ${view.name}`, icon: () => 'schedule', explorer: { folder: 'Timelines', one: 'Timeline' } });
api.commands.register('timelineOfWorks', { label: 'Timeline of Works', opens: 'timeline', run });   // a command that makes or opens a view of a kind
api.views.onDelete((view, { doc }) => { ... });   // what else goes with a view that is deleted, in the same edit
api.annotations.register('kioskFlag', (doc, el, push, paper, { regen, view, kind }) => push({ id: el.id, cat: 'kioskFlag', t: 'text', p: el.p, text: 'FLAG', size: paper(2), z: 95, pick: 'area' }));   // an annotation of a view draws itself
api.annotations.register('kioskLabel', drawKioskLabel, { reads: (doc, el, { regen }) => regen.get(el.hostId)?.p ?? null });   // kept by a plan view while what it reads stays the same
api.legends.register('kiosks', { label: 'Kiosk List', order: 45, layout: (doc, view) => ({ items, w, h }), params: (view) => rows, icon: 'legend' });   // a kind of legend
api.colourFill.subject('kiosk', { label: 'Kiosks', order: 15, fields: ['mark'], presets: [['kioskMark', 'Kiosks by Mark', { by: 'mark', mode: 'value' }]] });   // a class Colour Fill can colour
api.selection.register('kshelf', { view: (id) => view, remove: (id) => { ... }, properties: (id, body, props) => { ... } });   // something selected that is neither an element nor a view
api.views.output('timeline', { print: (view, dpi) => { ... }, pdf: (view) => { ... } });   // what Print and Export PDF do with a view of this kind
api.views.registerPlanKind('kiosks', { discipline: 'Retail', range: { top, cut, bottom, depth }, hidden: ['furniture'], scale: 50, own: (cat) => cat === 'kiosk' });
api.views.overlay3d({ key: () => stamp || null, points: () => tiles, color: (tile) => [r, g, b], shown: (view) => true });
api.planDisplay.solid('kioskBlock', { pos: (el, geo) => triangles, below: (ctx, el, geo) => { ... } });   // drawn in plans from its solid
api.planDisplay.element('kioskPad', (ctx, el) => { ... });   // drawn in plans one element at a time, among the floors
api.display.registerItem('kioskSign', { draw: (ctx, item, xf, opts) => { ... }, lineAt: (item, p, tol) => segment, snaps: (items, p, tol, pts, segs) => { ... } });
api.views.object3d('kioskSign', { sig: (doc, el, dark) => text, build: (doc, el, dark, origin) => ({ group }), style: (obj, el, override, opts) => { ... }, dispose: (obj) => { ... } });
api.nested.register('kiosk', { noun: 'Kiosk', prefix: 'Kiosk', plural: 'Kiosk shelves', icon: 'furniture', source: (el) => name, inner: (el, i) => info, card: (el, i, max) => card, readOnly: (el) => text, locked: text });
api.views.overlay2d((g, view) => { ... });          // drawn over a plan or section, with the view's painter
api.views.markers3d((ctx, view) => { ... });        // drawn over a 3D view, on its 2D canvas
api.views.scene3d((view) => (reviewing ? { ghost: true, keepIds, tints } : null));   // how a 3D view draws while the plugin shows something in it
api.views.drawnFrom(() => kioskSignsRead);           // something the views draw from besides the project's records: they draw again when it changes
api.views.sun((doc, view) => ({ pos: { alt, az }, dir: [x, y, z] }));
api.views.graphics((doc, view) => ({ hidden: (el) => false, ov: (el) => override || null, styled: true }) || null); // what a view hides, and a Graphic Override for each of the rest, under the view's own (phases)
api.project.location((doc) => ({ lat, lon, elevation, north }) || null);
api.catalog.library({ family: (type) => family || null, conns: (type) => connectors });
api.sample.contribute(({ doc, storeys, add, made }) => { doc.run('Sample kiosk', () => { made.kiosk = add({ cat: 'kiosk', ... }); }); }, { order: 250 });
api.starters.register('kiosk-mall', { label: 'Kiosk mall', about: 'Forty kiosks on two floors', elements: 900, order: 30, build: (identity) => doc, opened: 'Kiosk mall opened.' });
```

A plan kind is a kind of plan besides the floor plan (`planView(doc, levelId, 'kiosks')`): its cut
range, the classes it hides to begin with, the scale and detail it starts at, and the discipline it
is listed under. With `own`, it is a discipline's plan: its own classes draw as usual and the rest
of the building is halftone under them. `overlay3d` lays coloured tiles over the model in 3D views
(values worked out on the model, say; `key()` changes when the tiles do, and `shown(view)`, asked of every
one, says whether they show over a view). `scene3d` says how a 3D view draws while the plugin
shows something in it (all ghosted but `keepIds`, some elements in `tints` of their own), unless the
running tool says (its `sceneOpts`); what plugins give is merged. `sun` says where the sun is in a
view that shows it (null where it does not), and the view casts shadows from it; and `project.location` where on earth the project is, which IFC writes on the
site, and where true north is (degrees clockwise from the plan's up), which IFC writes as the model's (a north set
where the place is not comes without `lat` and `lon`). A kind of view may say its own properties with `params`: the rows in the order Properties shows
them, among them the two every view has (`name`, and `opening` for the view a project opens on);
it is handed those and the other rows views share (`scale`, `detail`, `vg` for Graphic Settings,
`style` for Visual Style) to put among its own.
With `paper` it says how it goes on paper (on a sheet, a printed page, a PDF page, in DXF): `info`
gives its size in paper millimetres (`w`, `h`) and whatever `items` needs, and `items` gives it as
display-list items in paper millimetres inside the frame it is handed (`{ x0, x1, y0, y1 }`); a
schedule goes on paper as its table this way. A drawing at a scale says more in `info`: its
`scale` (the one asked for, `scale`, when the view is fitted to a page), the middle of what it
shows (`mc`) and its `items` in its own coordinates; the model behind them is `image(info, res)`
(`modelImage` in `src/views/paper.js` renders one through a camera) or, where lines are wanted,
`edges(info, { lines3d })`, items in the view's coordinates or `null` to keep the image; a section
goes on paper this way. With `marker` a kind marks its views in the plans: the function is called
for each view of the kind while a plan is drawn, with `push(item)` in the plan's coordinates,
`paper(mm)`, the plan's cut range and where the view is placed (`ref`). It draws from those, the
view it is handed and the model's extent alone, and reads no other view: a plan view keeps the
markers until one of them changes (`sectionMarker` in `plugins/views-sections/marker.js` reads its
section's line, depth, heights and name). The core names no kind of view it does not bring, so a
kind says what the rest of the app needs of it: `title` and `icon` for its tab and the Project Explorer;
`explorer`, a heading of its own in the Project Explorer and a group in the Opening View's list (`folder`,
what one is called, `one`, and how its views are named and ordered, `label` and `compare`); `drafting`, that
2D lines, text, hatch and leaders can be drawn in it; and `holds(view, doc)`, the views placed on one
(a sheet). A kind that holds views is paper: it is drawn in paper millimetres, has no Level of Detail and
takes no View Standard, the commands of its Properties act on it, the views on one fold under it in the
Project Explorer, and a keynote legend placed on one can list the keynotes of the views on it.
A command that makes or opens a view of a kind says
so with `opens`: it is hidden while nothing shows that kind (a plugin's schedule command, where
schedules are not loaded).
`annotations.register` is for a class of annotation, an element that belongs to one view
(`viewId`): the function draws it wherever annotations are drawn (plans, sections, 2D views,
legends), with `push(item)` in the view's coordinates and `paper(mm)` for paper millimetres.
`kind` says which is asking ('plan', 'section', or 'plain' for 2D views, legends and sheets), so a
class can draw differently in each or not at all. It is also handed the view's `scale`,
`pt(point, kind, id)` and `seg(a, b, id)` for what the pointer snaps to, `shown(element)` in plans
and sections (whether the view shows another element: riser numbers are not drawn over a hidden
stair), in a plan the height of its cut (`cut`) and its whole range (`range`), and in a section
its geometry (`geo`). Annotations are drawn in the order of the document, whatever plugin their
class comes from, and nothing else is drawn for them: a text note draws its own leaders. A plan
view keeps what an annotation drew while its record stays the same and, where its class gives
`reads(doc, el, { regen, view, scale, shown, cut, range })`, while what that returns stays the
same: what its drawing in a plan reads besides its own record, the view drawn and the project's
records that are neither elements nor views (a tag reads what its element's class says of it; a
dimension where its references are; riser numbers where they go on their stair, if the view shows
it; a drawing reference whether the view it names is there, its name and where it is placed). An
annotation whose class gives no `reads` is drawn again every time (a spot elevation, which reads
every surface under it).
`colourFill.subject` makes a class one that Colour Fill can colour in plans, among the others by
its `order` (rooms 10, spaces 20, services zones 30): `fields` are the properties it can be
coloured by, beside the columns of its schedules (`numeric` names those that are numbers though
their field does not say so, so they can be coloured by ranges); `presets` are the fills offered
ready-made in the Colour Fills dialog (`steps`: the bounds of a preset's ranges);
`elements(doc, levelId)` says which elements a storey's fill takes, where that is not those on
the storey; `colourOf(doc, fill, value)` gives a value a colour of its own; `automatic` is a fill
that needs no record, offered by a plan's Colour Fill under its `id` (`colour(el)` gives the
colour). The engine is `src/model/colourFill.js`: the class's own plan drawing asks it for an
element's fill (`fillColour(doc, regen, view, el)`), and the legend, the dialog and the choices
of a plan follow from what is registered.
`legends.register` adds a kind of legend among the others by its `order`; `layout` gives its items
in paper millimetres from the top-left corner (`tableItems` in `plugins/annotate-drafting/legend.js`
makes a table: legends are shown by that plugin, so a plugin that brings a kind names it in
`requires` or `optional`), and `params`, where it has any, the rows it adds to the Properties of a legend of its
kind. `selection.register` is for things that are selected by an id of their own,
`<prefix>:...`, and are neither elements nor views: `view(id)` is the view such a thing stands
for, `remove(id)` is what Delete does with it, and `properties(id, body, props)` fills the
Properties panel; with `context: { kind, title }` the ribbon shows, while one is selected, the
contextual panels of that kind (`ribbon.addContextual`) under "Selected: title" (a sheet's layout grid
picked on the sheet is one). `views.onDelete` is told of a view about to be deleted, inside
the edit that deletes it, so what depends on the view goes with it in one undo step (what is drawn
in the view, the elements whose `viewId` it is, goes anyway). `views.output` says what Print and
Export PDF do with a view of a kind: each function takes
the whole of it over from the page a view is otherwise fitted to, so a kind of view with a paper
size of its own goes out at that size.

`planDisplay.solid` draws a class in plans from its solid: cut where the plan cuts it, and below
the cut whatever `below` draws (imported geometry and 3D text use it). Like `planDisplay.element`
below, it is kept element by element, so `pos` and `below` read only the element and its geometry.

`planDisplay.element` is for a class that lies under the rest of a plan, as floors, ceilings, roofs
and shafts do. These are drawn before everything else, in one loop over the elements in the order
of the document, each by its class's `draw(ctx, el)`; so what they draw at one depth, and the
points and edges they give to snap to, keep the order of the document whichever plugins their
classes come from. `draw` is called for each element of the class that the view shows; it asks
for the geometry itself (`ctx.regen.get(el.id)`) and returns without drawing where the plan does
not reach the element. A plan view keeps what each element drew until the element, its geometry
or the view changes, so `draw` reads nothing else of the project (other than its types, materials
and settings; no other view). A class drawn over the others registers a function or a pass with
`planDisplay.register` instead.

Three more are for things the core's own drawing does not cover. `display.registerItem` adds a kind
of item to plans and sections that the plugin paints itself (a picture); with `lineAt` the line
tools can pick a line of it, and with `snaps` the pointer snaps to it. `views.object3d` shows a
class in 3D as an object the plugin builds, where parts would not do; `build` is handed the 3D
scene's origin (`[x, y, z]` in mm, zero for a model near the project's zero) and gives its
positions in mm measured from it, so that 32-bit buffers stay exact far from the project's zero;
`style` gives each object shown its look in the frame, and `dispose` lets go of one taken out.
`nested.register` says that elements of a class hold elements of their own, which can be picked
one at a time (Tab) and read but not changed, as a linked model's are: one is selected as
`<element id>:<index>`, and the hover card, Properties and the status line ask the class what it is
(every function of the example; `card` is handed `i` null for the element itself).

`catalog.library` is for types that come
from a library of objects (`type.lib`): furniture and fixtures get their geometry and connectors
from it.

The sample project is put together from parts in `order`: the building is 100, services 200 and
its drawings 300, so a plugin's part goes where it belongs (1000, after everything, when none is
given). A starter is a project to start from: it is offered where projects are opened, and the
one registered with `startup: true` is what the app opens on when there is nothing to restore.

### Server-side code

The app needs no server of its own: `serve.py` serves it on your computer, and a build
(`node tools/build.mjs`) can be put on any static web server. A plugin that needs code on a server
(to keep a key off the browser, say) brings it in its own folder as `server.py`, whose
`register(routes)` adds its endpoints under `/api/` to those `serve.py` answers:

```python
def count(body):                       # body: the request's JSON object
    return {"n": len(body.get("ids", []))}            # sent as JSON with 200; or (status, object)

def register(routes):
    routes.get("/api/kiosks/status", lambda: {"ready": True})
    routes.post("/api/kiosks/count", count, max_body=100_000)   # bytes (2 MB when not given)
```

`serve.py` loads every `plugins/<id>/server.py` there is when it starts, a plugin after those it
requires (`plugin.json`), so a build of an edition serves the endpoints of its own plugins. The
plugin's folder is on Python's import path, so its other modules are imported by their names (give
them names of their own); `routes.plugin(id)` is the server module of a plugin it requires, for
what that one offers (a part of its status, say). Every endpoint answers only the app's own pages:
a request needs the `X-OPENCUBE: 1` header, the same origin, and to be made to the computer by its
own name (`127.0.0.1`, `localhost` or `[::1]`: a page whose name has been pointed at 127.0.0.1 is
turned away), or it gets 403, before any plugin's code runs. A body that is not a JSON object gets
400 before the handler is called, so a handler can rely on `body.get`; it checks the types of the
fields it reads. A handler that raises is answered 500 (its traceback goes to the console). An
endpoint registered twice, or outside `/api/`, is refused at start. Of the files, `serve.py`
serves only the app's: no folder listings, nothing whose name starts with a dot, no Python source.

## Rules a plugin keeps

These make a plugin safe when several people edit one project. `docs/COLLABORATION.md` (The
plugin contract) explains each one with a right and a wrong example.

1. All persistent state lives in document records.
2. All writes go through transactions (`doc.run`, `doc.add`, `doc.patch`, `doc.remove`); a record
   is never changed in place.
3. Derived data (geometry, solids, graphics) is never stored or synced.
4. Regeneration and display are deterministic and have no side effects.
5. Never write in response to a change: what follows an edit goes in the same transaction (the
   hooks above).
6. Tolerate what a concurrent edit can break: a reference may point at nothing, so geometry
   returns `null`, graphics draw nothing, and an integrity check lists it.
7. Allow duplicate names and numbers.
8. Things people edit independently are separate records, not entries of an array on one record.
   For a list kept in the project's meta records, `src/plugin/model.js` keeps one record per item
   (`items`, `putItem`, `patchItem`, `removeItem`, `setItems` to save an edited list writing only
   what differs, and `listToItems` for the migration).
9. Shared view definitions and per-user view state are different things.
10. Version your schema, with migrations (`schemaVersion`, `migrate`).
11. User operations are actions.
12. An element's host is in `hostId` (one id, or a list); a class names its other references in `refs`.

## Checking a plugin

```
node tools/run-tests.mjs plugins        # the registry, every contribution point, and each plugin's own tests
node tools/check-plugin-types.mjs       # every plugin's index.js against the plugin API's types (types/)
```

The last two need TypeScript to read the code with (`npm install typescript`, or `TS_LIB` set to the
`typescript.js` an editor ships); nothing is compiled. `tests/plugin_types.mjs` runs the type check
with the other tests, and checks that the types declare the `api` the kernel builds, no more and no
less.

A plugin's own tests go in `plugins/<id>/tests/*.mjs`; `tools/run-tests.mjs` finds them.
`tests/plugins_each.mjs` starts every plugin with only what it requires, makes and draws a new
project with it, and unloads it: every contribution point must be as it was before. A plugin
that leans on one it does not name fails there.
