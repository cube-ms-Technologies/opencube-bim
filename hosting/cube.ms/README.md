# openCUBE BIM at www.cube.ms

The editor is hosted at https://www.cube.ms/open/bim/app for people signed in to CUBE. The pages that present it,
https://www.cube.ms/open and https://www.cube.ms/open/bim, launch it.

## What is where

- **The pages** are the cube.ms site's own, made and published in Webflow. Their custom code loads the script of
  this folder's `page.js`, served as `/open/bim/app/cube-page.js`, which gives their "Launch in Browser" dialog a
  Sign in button for someone not signed in: it signs in at CUBE's sign-in page, https://app.cube.ms/, as cube.ms
  does, and comes back to the editor.
- **The editor** is a Webflow Cloud static app on that site, mounted at `/open/bim/app`, so it is served from the
  same origin as the pages. Its files are the branch `deploy/cube.ms` of this repository: the release
  (`npm run build`, without its source maps) with what `prepare.mjs` adds to it, the gate (`cube-gate.js`), the
  pages' script (`cube-page.js`) and `webflow.json`, which says it is a static app. Webflow Cloud builds nothing.
  www.cube.ms serves the page at `/open/bim/app` alone (it redirects an address with a last slash to it), so
  `prepare.mjs` gives the page a `<base>` of the app's folder, `/open/bim/app/`, where its files are.
- **The gate** (`gate.js`) is the first script the editor's page runs. CUBE sets the cookie `cube_logged_in=1` on
  cube.ms when someone signs in; without it the gate sends the visitor to https://www.cube.ms/open/bim#sign-in. It
  asks people to sign in and locks nothing: the app is free software anyone may run.

## How a change on main gets there

1. A push to main runs the tests (`.github/workflows/tests.yml`).
2. When they pass, `.github/workflows/deploy.yml` builds that commit, runs `prepare.mjs` on the release, scans it
   for secrets as `.github/workflows/secrets.yml` will scan it on the branch, and pushes it to `deploy/cube.ms` as
   one commit of its own (the branch keeps no history).
3. Webflow Cloud deploys the app from that push, in a few minutes. The workflow's last job waits until
   https://www.cube.ms/open/bim/app serves the page stamped with the commit, with its `<base>`, and fails if it
   does not within 15 minutes.

Only main's newest commit is deployed, and only once the tests of its push pass. Actions > Deploy to www.cube.ms >
Run workflow deploys it again.

## Setting it up (once, in this order)

1. Merge this to main.
2. Wait for the first push to `deploy/cube.ms` (Actions > Deploy to www.cube.ms). Its last job fails this once, as
   nothing serves the editor yet.
3. In Webflow Cloud, on the cube.ms site, connect the GitHub repository cube-ms-Technologies/opencube-bim, and make
   the app's environment bound to the branch `deploy/cube.ms`, mounted at `/open/bim/app`. Webflow asks to install
   its GitHub App, which may read and write the contents and the administration of each repository it is given:
   give it this repository alone. Should the dashboard warn that the repository has no `package.json` (a static
   app has none), deploy once with Webflow's CLI from a checkout of `deploy/cube.ms`, choosing the cube.ms site:
   `npx @webflow/webflow-cli cloud deploy --environment deploy/cube.ms --mount /open/bim/app`. If Webflow Cloud
   does not deploy the branch then, run the workflow by hand.
4. Publish the site once the app has deployed: a new mount is served from the next publish, which also drops the
   page-not-found that www.cube.ms keeps for `/open/bim/app` until then.
5. In the custom code of the pages /open and /open/bim, before `</body>`, add this line, then publish the site:

   ```html
   <script src="/open/bim/app/cube-page.js" defer></script>
   ```

In the repository's settings, Environments > cube.ms > Deployment branches can let main alone deploy. The branch
`deploy/cube.ms` must take the workflow's force pushes, so it is left out of branch protection, and that leaves
it open: anyone who can write to this repository, and any token or app with write access to its contents, can
push to it, with none of main's checks, and Webflow Cloud puts what it holds on www.cube.ms within minutes,
`cube-page.js` of the pages /open and /open/bim among it, until the next deploy writes the branch afresh. Closing
that takes a ruleset on the branch that only an identity of this workflow's own may bypass: a GitHub App whose
key is a secret of the environment cube.ms, whose deployment branches are main alone.

## Going back

To undo a change to the editor, revert it on main: once the tests of the revert pass, the workflow deploys it
like any other change. To take the editor off www.cube.ms, disable the workflow (Actions > Deploy to www.cube.ms >
Disable workflow), delete the app's Webflow Cloud environment, take the line above out of the pages' custom code,
and publish the site.
