# Publishing the editor to a site

The editor runs anywhere its release is served (`npm run build`, then any web server). This folder is how a site of
your own can serve it, as `.github/workflows/deploy.yml` does for the repository it runs in: everything that names the
site is in that repository's Actions secrets, none of it here. A fork has no such secrets, so its deploy publishes
nothing.

## What is where

- `.github/workflows/deploy.yml` builds the release (`npm run build`) when the tests of a push to main pass, makes it ready
  for the site, and uploads it to the site's private storage.
- `prepare.mjs` makes the release ready: where the site gives a cookie name, it adds one script (`start.mjs`), which the
  page runs before anything else. Without one, the release stays as the build made it. The app itself is the one anybody
  builds.
- `person.mjs` reads who the site signed in, from that cookie, and gives the page their name. The app then does not ask
  for one (`src/ui/welcome.ts`); a name typed in the app stays.
- `publish.sh` is the upload to an S3 bucket behind CloudFront. The same file, byte for byte, uploads other apps of the
  editor's makers, so do not change it here alone.

## Setting it up (once)

An admin of the repository adds these Actions secrets. None is a key: AWS gives the role only to a run of the
repository's main, over GitHub's OIDC.

| Secret | What it holds |
| --- | --- |
| `DEPLOY_ROLE` | The ARN of the AWS role the upload takes. Without it a deploy publishes nothing: it warns on a push, and fails when started by hand. |
| `DEPLOY_REGION` | The AWS region of the bucket, such as `eu-west-1`. |
| `DEPLOY_BUCKET` | The bucket the release goes to. |
| `DEPLOY_PREFIX` | The folder in the bucket, ending in `/`, such as `bim/`. Leave it out for the bucket's root. |
| `DEPLOY_DISTRIBUTION` | The id of the CloudFront distribution in front of the bucket, whose copy each deploy clears. |
| `USER_COOKIE` | Optional: the name of a cookie the site sets after it signs someone in, holding base64url of the JSON `{ email, firstName, lastName }`. The page then gives the editor that name. Without it the deploy warns, and the editor asks for a name. |

The logs show none of these. The build hands the release to the upload as a run artifact, kept for a day, which in a
public repository anyone signed in to GitHub can download: it is the release as the site serves it, so it holds what the
page holds (the cookie's name), and never the role, the region, the bucket, its folder or the CDN's id.

## Going back

Revert the change on main: once the tests of the revert pass, it is deployed like any other.
