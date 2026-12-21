# Example plugin: kiosks

A small, working plugin to copy from when you write your own. It adds kiosks: square booths placed
at a point on a storey, with an optional canopy. It uses the contribution points most plugins need,
each in a few lines, in TypeScript as the app's own plugins are, and imports only what the plugin API
offers (`docs/PLUGIN-API.md`).

| File | What it shows |
| --- | --- |
| `plugin.json` | The plugin's description (`types/plugin.schema.json`). |
| `index.ts` | `activate(api)`: the class, its properties and type settings, what a new project starts with, geometry, 3D, plans, IFC, a schedule (only where the optional `schedules` plugin is loaded), the tool, its command and ribbon button, and the actions. |
| `kiosk.ts` | Geometry worked out from the record, 3D parts, the plan drawing kept one element at a time, and the IFC entity. |
| `catalog.ts` | The material and type a project needs, and how a project made before the plugin was loaded gets them. |
| `tool.ts` | Place Kiosk, a tool built on `PointTool`. |
| `actions.ts` | `kiosks.add` and `kiosks.count`: what scripts and tests run without the interface. |
| `tests/kiosks.mjs` | Starts the plugin, uses each thing it brings, and checks that unloading it leaves nothing behind. |

It is in no edition, so the app does not load it. To try it in the app, add `"example-kiosks"` to
the `plugins` list of `editions/open.json` on your machine (leave that change out of a pull request),
serve the app with `python3 serve.py`, open a plan, type `KI` and press Enter (or use Architecture >
Kiosks > Kiosk).

To run its test, first take `"example-kiosks"` out of `editions/open.json` again: the tests check that no
edition loads the example, and its own test and others fail while one does. Then
(`node tools/run-tests.mjs kiosks` runs it through the test runner):

```bash
node plugins/example-kiosks/tests/kiosks.mjs
```

`docs/PLUGIN-TUTORIAL.md` builds this plugin step by step, file by file. `docs/PLUGINS.md` describes every
contribution point in full.
