# openCUBE BIM at open.cube.ms

The editor is hosted at https://open.cube.ms/bim/ for anyone with a CUBE account, which is free. The page that presents
it, https://www.cube.ms/open/bim, links to it. The site signs people in before it serves anything of the editor.

## What is where

- `.github/workflows/deploy.yml` builds the release (`npm run build`) when the tests of a push to main pass, makes it ready
  for the site, and uploads it to the site's private storage.
- `prepare.mjs` makes the release ready: it adds one script (`start.mjs`), which the page runs before anything else. The app
  itself is the one anybody builds.
- `person.mjs` reads who the site signed in, from a cookie, and gives the page their name. The app then does not ask for one
  (`src/ui/welcome.ts`); a name typed in the app stays.
- `reports.mjs` says what is reported of an error, and `start.mjs` reports it, with Sentry's browser SDK, which
  `package.json` pins and this script alone carries.
- `publish.sh` is the upload. The same file, byte for byte, uploads the company's other apps, so do not change it here
  alone.

## What is reported

At open.cube.ms the editor reports its own errors to its makers by itself. A report holds the kind of error, where in the
editor's code it happened, the version, the browser, and the email address of the CUBE account. Where the editor only told
someone what it cannot do (a name that is taken, a file it cannot read), it holds where in the code that was said, and no
email address. No report holds anything of what people make: no file, no name of one or of anything in it, and nothing they
typed or clicked. The editor you run yourself reports nothing.

## Setting it up (once)

An admin of the repository adds three Actions secrets, which name where the editor goes: `OPEN_CUBE_MS_ROLE` (the role's
ARN), `OPEN_CUBE_MS_BUCKET` and `OPEN_CUBE_MS_DISTRIBUTION`. None is a key: only a run on main is given the role.
Without them a deploy fails and uploads nothing. A fourth, `SENTRY_DSN`, is the address error reports go to; without it
the editor goes up all the same and reports nothing, and the deploy says so.

## Going back

Revert the change on main: once the tests of the revert pass, it is deployed like any other.
