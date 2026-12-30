# Contributing

Thank you for helping with openCUBE BIM. This page says how to run the app and its tests, where the
documentation for plugins is, how comments and commit messages are written here, what a pull request
needs, and how versions are numbered and released.

Everyone taking part, in issues, pull requests and reviews, follows the code of conduct
(`CODE_OF_CONDUCT.md`). Questions go in an issue (`SUPPORT.md` says how), and vulnerabilities privately
(`SECURITY.md`). `MAINTAINERS.md` says who reviews and decides.

## Running the app

The app is written in TypeScript and runs as plain ES modules with its types stripped. Serve the
folder and open it in a browser; it needs Python 3 and Node 22.18 or later:

```bash
python3 serve.py
```

then open http://127.0.0.1:8790 (or double-click `start.bat` on Windows, `start.command` on macOS).
`serve.py` serves each TypeScript module with its types stripped as it is asked for, and adds no-cache
headers, so a reload always picks up what you changed. Any other static web server needs the app
written out as JavaScript first: `npm run build` (into `dist/`) writes the release, which bundles what
the page loads (esbuild, which `npm ci` installs); `node tools/build.mjs` alone writes each module as
it is, its types stripped, and needs nothing installed.

## Running the tests

The tests run under Node 22.18 or later (Node strips the TypeScript's types), each file in its own
process:

```bash
node tools/run-tests.mjs              # every test file, several at a time
node tools/run-tests.mjs walls        # the files whose path holds "walls"
node tests/edition_open.mjs           # one file
```

A few tests open the app in a browser. They need Python 3 (to serve it) and Playwright with
Chromium; without them they say so and are counted as skipped, not passed:

```bash
npm ci                                        # Playwright, TypeScript and axe-core, as package.json pins them
npx playwright install --with-deps chromium   # add firefox webkit for tests/browsers.mjs
```

In CI (where `CI` is set, or with `--strict-skips`) a skip is a failure unless `tests/expected-skips.json`
lists it: the skips of a feature this edition does not have. A test you add that skips for such a
reason goes in that list; a skip because something did not install never does.

### Flaky tests

A test that fails now and then on the same code (it waits on a browser, a timer or a garbage collection)
is a bug, in the test or in the app, and is treated as one:

- Open an issue with the label `flaky-test`, with the run that failed and the check's FAIL line.
- Until it is fixed, a maintainer may quarantine that check in `tests/quarantine.json`: the test, its
  FAIL line as a regular expression, and the issue's address. A test that fails only on its quarantined
  checks is reported as QUARANTINED, with the issue, and does not fail the run; any other failure of it
  still does. `tests/run_tests_quarantine.mjs` checks the list as `tests/expected-skips.json` is checked:
  each entry names a test that is there and an issue. The entry is taken out when the issue is closed.
- A failed run is not re-run until it passes. Nothing re-runs a test by itself, and "Re-run jobs" on a
  red run is for a failure outside the tests (a download that failed), said in the pull request.

`package.json` pins the versions the workflow installs (TypeScript is for `tests/typescript.mjs` and
`tests/plugin_types.mjs`, below), and `npm test` runs the suite; the app itself needs no install.
`.nvmrc` names the Node to use (22: 22.18 or later), and `.editorconfig` how files here are written.

The tests also check the IFC files they write against the schema where a Python with `ifcopenshell`
is found (`IFC_PYTHON` names one; `IFC_VALIDATE=0` leaves it out, and `IFC_VALIDATE=1` requires it, so
that a run without it fails):

```bash
python3 -m pip install "ifcopenshell==0.9.*"
```

The workflow in `.github/workflows/tests.yml` runs the whole suite on every pull request, with the
validation required.

### Crafted files

`tools/fuzz.mjs` reads files a user could be sent: projects, ZIPs, IFC files and DXF drawings the app
made, then changed the way their readers read them. Each case runs in a process of its own with time
and memory limits, and must open or be refused with a reason: a hang, running out of memory, a crash,
a TypeError or ReferenceError (a reader that did not check what it read), or a file that opens and then
cannot be drawn or saved fails it. `.github/workflows/fuzz.yml` runs 300 cases of each kind on every
pull request, from the same seed, and eight minutes of each every night from a new one; a failing
case's file is kept as the run's artifact.

```bash
node tools/fuzz.mjs --cases 300 --seed 1 --strict              # what a pull request runs
node tools/fuzz.mjs --target ifc --seed 7 --case 12 --write x.ifc  # one case made again, to read it
node tools/fuzz.mjs --replay tests/fixtures/fuzz --strict      # the cases kept
```

A case that found a fault, once it is fixed, goes in `tests/fixtures/fuzz/<kind>/` (gzipped when it is
large), named for what it does; `tests/fuzz_corpus.mjs` reads them all each run, and checks on its own
what stopped each.

## TypeScript

Every module of the app (`src/`, `plugins/`) is a `.ts` file, in TypeScript that strips to
JavaScript (`erasableSyntaxOnly`: no enums, namespaces or parameter properties; type-only imports
said so). The modules import one another by the names of the JavaScript they run as (`./doc.js` for
`doc.ts`): `serve.py`, the tests (`tools/overlay.mjs`) and `tools/build.mjs` find the `.ts` file, and
Node strips its types (`tools/strip-types.mjs`), leaving every line and column where it is. Nothing is
bundled. `tsconfig.json` checks the app in strict mode and emits nothing; to check it, with the
TypeScript `package.json` pins (`npm ci` installs it):

```bash
npm run typecheck                             # npx tsc -p .
```

`tests/typescript.mjs` runs the same check with the other tests (it says so and is skipped where
TypeScript is not installed), and `tests/build.mjs` builds the app and opens the build from a plain
static server.

Every module is type-checked, every line of it: none turns the check off (`// @ts-nocheck`,
`// @ts-ignore`, `// @ts-expect-error`), and `tests/typescript.mjs` holds it so. The modules reach what
the app shares through `app` (`src/ctx.ts`), whose `AppContext` says what each member is; a plugin that
keeps something of its own there, or in `app.toolMemory` or `app.prefs`, declares it (the comment on
`AppContext` shows how). A change of types must not change what a module does:
`node tools/same-as-js.mjs <commit>` strips each module and compares it with what it was at that commit,
and reports any difference in what runs. Declare a class's fields with `declare`
(`declare pos: number[];`), never as a field of its own (`pos: number[];` is a field that runs).
`src/plugin-api/` is the plugin API's types (`docs/PLUGINS.md`, Types); `types/globals.d.ts`
declares what the page has beyond TypeScript's own declarations. The libraries in `vendor/` are typed
by the declarations their makers publish, kept in `types/vendor/` (or, for web-ifc, beside it):
`three` through `tsconfig.json`'s `paths` (the page's import map names it so), the others by a
declaration file beside the module, so a module imports each by the path it runs with.

### Lint

Biome lints the app, its plugins, the tools, the scripts that publish it to a site (`hosting/`), the tests and
the styles, with its recommended rules (`biome.json`), and fails on a warning as on an error:

```bash
npm run lint                                  # npx biome lint --error-on-warnings .
```

CI runs it, and `tests/lint.mjs` runs it with the other tests (skipped where Biome is not installed).
`noNonNullAssertion` is set to an error: it refuses `x!` ("trust me, it is not null"). Show the type
check what is there instead: a guard, a narrower type, or a helper that says what is missing. Three
of the recommended rules are off, each for a reason:

- `useMathMinMax`: `x > 0 ? x : 0` gives 0 for NaN, `Math.max(x, 0)` gives NaN; the code chooses.
- `noConfusingVoidType`: a callback that may return nothing (`boolean | void`) is written so; with
  `undefined` there, a handler written without a `return` is refused.
- `noDescendingSpecificity` (the styles): the stylesheets are ordered by part of the page, not by
  specificity; reordering them would change which rule wins.

`noExplicitAny` is off in `src/plugin-api/declared.ts` alone, the plugin API's declarations, where
`any` is the API's own choice (`docs/PLUGIN-API.md`). Anywhere else, a place that must break a rule
says so in a comment Biome reads, with its reason (`// biome-ignore lint/suspicious/noExplicitAny:
why`). `tests/lint.mjs` fails on one without a reason, and on more of them than there were: say in
the pull request why a new one is needed. A record's fields are open by design (plugins add their
own), and `OpenFields` (`src/model/docTypes.ts`) is the one type that says so. A value from a file
or from storage is `unknown` until it is checked.

### How code is laid out

Every file is laid out as `.editorconfig` says: UTF-8, lines that end in a line feed, one line feed
at the end, no space at the end of a line, and an indent of two spaces (four in Python), never a
tab. JSON is as `JSON.stringify(value, null, 2)` writes it, the form the tools that write JSON here
write it in, and the stylesheets are as Biome formats them. `tools/format.mjs` lays a file out so:

```bash
npm run format                                # node tools/format.mjs --write
```

CI checks it (`node tools/format.mjs`, and `tests/format.mjs` with the other tests).

The TypeScript keeps the layout it is written in, and no formatter rewrites it: short blocks stay
on one line, related statements share one, and a module reads as a page. A formatter's layout
would make the code about half as long again, push two dozen modules past the 1,000 lines a module
may have, and leave `git blame` pointing at the reformat instead of at the change that wrote each
line. What holds the layout instead: `tests/code_health.mjs` counts the lines over 160 characters
and the modules over 1,000 lines and lets neither count grow, and Biome's lint (above) finds what a
formatter would hide. Write new code
as the code around it is written.

## Where things are

- `docs/PLUGIN-TUTORIAL.md`: where to start for a plugin. It builds `plugins/example-kiosks/`, a
  small working plugin with a test, step by step, to copy from.
- `docs/PLUGINS.md`: how the app is made of a kernel and plugins, and every contribution point a
  plugin adds through, each with an example.
- `docs/ACTIONS.md`: every action, with its input.
- `docs/IFC-PROJECT-FILE.md`: the IFC project file and the property sets that carry it.
- `docs/COLLABORATION.md`: change sets, how they merge, and the interfaces for editing together.
- `src/` is the kernel, `plugins/<id>/` a plugin, `editions/open.json` the plugins the app loads.

Some files are written from others and a test checks that they are current. After changing a
plugin's description, the plugins of `editions/open.json`, an action or What's new, run
`node tools/readme.mjs --write` (it writes `README.md`, `docs/ACTIONS.md` and `CHANGELOG.md`); after changing
what the plugin API exports (`src/plugin.js`, `src/plugin/*.js` or a plugin's `public.js`), or a doc comment of a
name it exports, run `node tools/plugin-api.mjs --write` (it writes `docs/PLUGIN-API.md`); after changing
`vendor/manifest.json`, run `node tools/notices.mjs --write` (it writes `THIRD-PARTY-NOTICES.md` and
`sbom.cdx.json`, the same list as a CycloneDX software bill of materials). The manifest also records the
SHA-256 of every file in `vendor/` and `types/vendor/` (the declarations of the vendored code), and a test
checks each one: files there are kept byte for byte as their authors publish them (but for the few lines
beside a vendored module that point to its declarations in `types/vendor/`). For what was taken from a
package on npm, it records the package, its tarball and the tarball's integrity, and which of the package's
files each one is; `node tools/notices.mjs --upstream` downloads those packages and checks every such file
against them (the tests on GitHub run it). After adding or replacing a vendored file on purpose (a new
release, say), record where it came from in the manifest, run `node tools/notices.mjs --upstream` for one
from npm (or check it by hand against the release it comes from), then `node tools/notices.mjs --hashes`.
For one from npm, run `node tools/notices.mjs --advisories` too: it asks npm's advisory database whether an
advisory affects the version carried of any of those packages, and says which are behind their latest
release. It also runs each week (`.github/workflows/advisories.yml`). The same workflow fails while the
gitleaks that the secret scan downloads is behind gitleaks' latest release
(`node tools/gitleaks-version.mjs`): Dependabot does not follow that download, so change both of its lines
in `.github/workflows/secrets.yml` by hand.

Some tests hold a measure of the code that is not to get worse, against a file beside them: modules
over 1,000 lines, functions of a cyclomatic complexity over 50 and lines over 160 characters
(`tests/code_health.mjs`), members read from untyped values (`tests/typescript.mjs`), what plugins
import besides the plugin API (`tests/plugin_imports.mjs`) and the classes the kernel names
(`tests/kernel_classes.mjs`). One fails when your change makes its measure worse: split the function
or the module, type what is read, or use the plugin API instead. When your change makes one better,
run that test with `--write` so it stays so.

How much of each part of the app (`src/<folder>`, `plugins/<id>`) the tests run is one of them too:
the workflow counts the lines of code that run as the tests do, in Node and in the pages the browser
tests open, and fails when a part runs less of its code than its floor in `tests/coverage.json`. A
floor is what CI measured of that part, less half a point, as a browser can take another path; each
run keeps what it measured as its `coverage-summary` artifact. Code you add with no test brings its
part down; a new plugin needs a line there. To see it, and which lines of a part did not run:

```bash
node tools/coverage.mjs --run                          # the suite, counted (tests/out/coverage)
node tools/coverage.mjs --files plugins/object-editor  # its modules, least run first, with the lines
node tools/coverage.mjs --write                        # raise tests/coverage.json to what ran here
node tools/coverage.mjs --from coverage-summary.json --write  # or to what a CI run measured
```

Raise the floors from a green CI run's `coverage-summary` where you can: a run on your own machine can
take other paths through a module, and floors set from it can be above what CI measures.

What the page loads before the app is ready has a budget, `tests/first-load.json`: how many files and how
many megabytes, with some room above what it loads now. `tests/first_load.mjs` opens the app in Chromium
and fails when either is over it, as `serve.py` serves it; `tests/build_bundle.mjs` does the same with the
release (`npm run build`), from a plain static server, against the budget's `bundled` part, and checks
that the release loads each module of the app once. A change that needs more raises the budget in the
same pull request, where the review sees it.

## How comments and commit messages are written

The maintainers write comments and commit messages in plain sentences, as the notes below say. They
describe how this repository reads; they are not a bar your contribution has to clear. The usual
technical terms (deny list, regression, refactor, race condition) are welcome, and so are commit
messages in the Conventional Commits form (`fix(walls): keep joins when a wall is moved`). A
maintainer may reword a commit message or a comment when merging.

- Comments say what a thing does or why it is there, not how it came to be: "the walls near a
  changed wall are worked out again", not "fixed the slow edit".
- A commit message starts with one line that says what the change does ("A plan keeps what it drew
  when another view changes"). The lines after it say what changed, what it leaves as it was, and
  how it was checked (the tests added, and that they fail without the change).
- Most commits on `main` end with a `What's new:` line: what users of the app see of the change, in
  a few words. It is for whoever reviews the change and makes the next release, and matches the
  entry the change adds to What's new (below). You may leave it out; a maintainer adds it on merge.
- A change users see nothing of says so in one form, on a line of its own: `What's new: none (why)`,
  as in `What's new: none (a type on a loop counter)`. Editions built on openCUBE check that What's
  new is no older than the last change to `src/`, `styles/`, `index.html` or a plugin (its tests
  aside), and that line is how they know a change needs no entry: "nothing users see", or any other
  wording, counts as a change they see. Write it before the change is merged, in the squashed
  commit's message too: a commit on `main` keeps the message it was merged with.
- A change of behaviour comes with a test that shows it. Tests are not deleted or made weaker to let
  a change through.
- A change its users see adds an entry at the top of What's new (`WHATS_NEW` in
  `src/ui/whatsnew.ts`), and a plugin's own note to its `whatsnew.ts`, in words its users would use.
  `CHANGELOG.md` is written from them.

## Pull requests

- Run `node tools/run-tests.mjs` before you open one; the workflow runs it again.
- Keep a pull request to one change, and say in it what the change does and how you checked it.
- GitHub scans it too: the code and the workflows with CodeQL (`.github/workflows/codeql.yml`), and the
  packages it brings in through `package.json` and `tests/requirements.txt` against the GitHub Advisory
  Database (`.github/workflows/dependency-review.yml`). A serious finding in what it changes, or a package
  version with a known vulnerability, is dealt with before it is merged. Until something of yours has been
  merged here, these checks wait for a maintainer to read the pull request first.
- Someone without write access can have three pull requests open at a time, drafts among them.
- Every pull request needs the contributor licence agreement to be signed (`docs/cla/individual.md`). A
  bot asks for it on your first pull request (CLA Assistant) and records the answer; once signed, it
  covers your later pull requests too. You keep the copyright of what you contribute; the agreement lets
  CDBE Technologies Private Limited publish it under the AGPL-3.0-only and under other licences, its
  commercial editions among them. In return, the company promises that what it includes in a published
  release stays available to everyone under that release's licence, or under another licence approved by
  the Open Source Initiative, so a later change of licence can never take your contribution out of open
  source. If you contribute as part of your job, your employer may need to sign the entity agreement
  (`docs/cla/entity.md`) first: ask them, and write to open@cube.ms.
- Everyone who wrote part of a pull request signs, not only the person who opened it. The bot asks the
  authors of its commits; a co-author named only in a `Co-authored-by:` line is not asked, so each one
  posts the same sentence as a comment on the pull request themselves, from their own GitHub account,
  before it is merged. Whoever opens a pull request must have signed too, whoever its commits name. Each
  of these signatures is recorded like the bot's; comment `recheck` afterwards to run the checks again.

## Versions and releases

The app's version is `VERSION` in `src/ui/brand.ts`. Help > About shows it, with the commit and the
day a build was made from (`tools/build.mjs` stamps them). Versions follow semantic versioning
(MAJOR.MINOR.PATCH), counted against what others build on:

- the stable part of the plugin API: the contribution points that the `api` given to a plugin's
  `activate()` offers (`docs/PLUGINS.md`), the types of `src/plugin-api/`, and the names of
  `src/plugin.js` (`docs/PLUGIN-API.md`). Its provisional part, the modules of `src/plugin/` and the
  plugins' `public.js`, can change in any release;
- the actions and their input (`docs/ACTIONS.md`);
- the project file (`docs/IFC-PROJECT-FILE.md`) and what the app keeps in the browser: a release
  that cannot open what an earlier one saved changes them.

A release that takes something out of these or changes what it means is a breaking release; one that
adds to them is a minor release; one that does neither is a patch. Until 1.0.0, a breaking release
raises the minor version (0.1.0 to 0.2.0) and its notes say what breaks; from 1.0.0 it raises the major
version. The core's own modules and the plugins' own files, which the above do not include, can change
in any release. Until the first release, `VERSION` is 0.1.0, the version that release will have.

A release is made from `main`, with its checks passing:

1. Set `VERSION` in `src/ui/brand.ts` to the new version, and add the release at the top of
   `RELEASES` in `src/ui/whatsnew.ts` with the day: `{ version: '0.2.0', date: '2027-01-15' }`. What
   the release is, in a few sentences for someone new to the app, goes in `RELEASE_SUMMARIES` beside it
   (0.1.0's is there); `CHANGELOG.md` gives it above the release's entries.
2. Run `node tools/readme.mjs --write`: `CHANGELOG.md` puts the entries of What's new made since the
   last release under the new version. Commit the three files as "Release 0.2.0".
3. Tag that commit (`git tag -a v0.2.0 -m "openCUBE BIM 0.2.0"`) and push the tag.
4. Publish a GitHub release from the tag, with the version's section of `CHANGELOG.md` as its notes.

`tests/repo_docs.mjs` checks that the releases are newest first, each a version and a day, and that the
newest is `VERSION`.

## Licence

openCUBE BIM is under the GNU Affero General Public License, version 3 only (AGPL-3.0-only: `LICENSE`,
and `NOTICE` for the copyright). The code, fonts and models made by others that it carries keep their own
licences (`THIRD-PARTY-NOTICES.md`).

Every source file starts with two lines that say so, in its own comments, and then a blank line:

```
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited
```

A file you add gets them from `node tools/licence-headers.mjs --write`; `tests/repo_docs.mjs` fails on a
source file without them. Code you copy from elsewhere keeps its own notice and goes in `vendor/`.

A file that cannot carry them (JSON, Markdown, a picture) is covered by `REUSE.toml`, so every file
says its licence and copyright as the REUSE specification (reuse.software) asks, and `LICENSES/` holds
the text of each licence named. `REUSE.toml` is written from `vendor/manifest.json` by
`node tools/reuse.mjs --write`: what others made is described there, not in `REUSE.toml`. CI runs
`node tools/reuse.mjs --lint`, which also runs `reuse lint`.
