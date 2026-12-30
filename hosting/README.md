# Publishing the editor to a site

The editor runs anywhere its release is served (`npm run build`, then any web server). This folder is how a site of
your own can serve it, as `.github/workflows/deploy.yml` does for the repository it runs in: everything that names the
site is in that repository's Actions secrets, none of it here. A fork has no such secrets, so its deploy publishes
nothing.

## What is where

- `.github/workflows/deploy.yml` builds the release (`npm run build`) when the tests of a push to main pass, makes it ready
  for the site, and uploads it to the site's private storage.
- `prepare.mjs` makes the release ready: where the site gives a cookie name or an address for error reports, it adds one
  script (`start.mjs`), which the page runs before anything else; where it gives a feedback form, it writes the form's
  address in the page. With none of them, the release stays as the build made it.
  The app itself is the one anybody builds.
- `person.mjs` reads who the site signed in, from that cookie, and gives the page their name. The app then does not ask
  for one (`src/ui/welcome.ts`); a name typed in the app stays.
- `reports.mjs` says what is reported of an error, and `start.mjs` reports it, with Sentry's browser SDK, which
  `package.json` pins and this script alone carries.
- `publish.sh` is the upload to an S3 bucket behind CloudFront. The same file, byte for byte, uploads other apps of the
  editor's makers, so do not change it here alone.

## What is reported

Only where the site gives an address for error reports does the editor report its own errors, and only from the site's
own address. A report holds the kind of error, where in the editor's code it happened, the version, the browser, and the
email address the site signed the person in with. Where the editor only told someone what it cannot do (a name that is
taken, a file it cannot read), it holds where in the code that was said, and no email address. No report holds anything
of what people make: no file, no name of one or of anything in it, and nothing they typed or clicked. The editor you run
yourself reports nothing.

## Feedback

The editor's Feedback button opens the form of `FEEDBACK_FORM` inside the editor. The form is its own site's page: the
browser asks for it only when someone presses the button, and that site then sees the visit, as any site does, and may
count it in its own way. Of the editor it gets only what they type, paste or upload there. The editor offers them technical details to copy (the version, the browser, the size of the project, the last steps and
errors), which they can read and change first, and a picture of the view and the project only as files they save and add
themselves. Without a form, as in the editor you run yourself, the button offers the email address and the public list of
the edition's branding (`editions/open.json`): the person sends either from their own mail program or account.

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
| `SITE_URL` | The address the site serves the editor at, ending in `/`. Error reports come only from its host. |
| `USER_COOKIE` | Optional: the name of a cookie the site sets after it signs someone in, holding base64url of the JSON `{ email, firstName, lastName }`. The page then gives the editor that name. Without it the deploy warns, and the editor asks for a name. |
| `SENTRY_DSN` | Optional: where error reports go. Without it the deploy warns, and the editor goes up all the same and reports nothing. |
| `FEEDBACK_FORM` | Optional: the https address of a feedback form that lets other sites show it in a frame (an embed address). Without it the Feedback button offers an email and the public list. |

The logs show none of these. The build hands the release to the upload as a run artifact, kept for a day, which in a
public repository anyone signed in to GitHub can download: it is the release as the site serves it, so it holds what the
page holds (where reports and feedback go, the cookie's name, the site's host), and never the role, the region, the bucket, its
folder or the CDN's id.

## Going back

Revert the change on main: once the tests of the revert pass, it is deployed like any other.
