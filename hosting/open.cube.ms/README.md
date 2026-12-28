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
- `publish.sh` is the upload. The same file, byte for byte, uploads the company's other apps, so do not change it here
  alone.

## Setting it up (once)

An admin of the repository adds three Actions secrets, which name where the editor goes: `OPEN_CUBE_MS_ROLE` (the role's
ARN), `OPEN_CUBE_MS_BUCKET` and `OPEN_CUBE_MS_DISTRIBUTION`. None is a key: only a run on main is given the role.
Without them a deploy fails and uploads nothing.

## Going back

Revert the change on main: once the tests of the revert pass, it is deployed like any other.
