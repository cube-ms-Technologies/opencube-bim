# Publishing the editor to a site

The editor runs anywhere its release is served (`npm run build`, then any web server). This folder is how a site of
your own can serve it, as `.github/workflows/deploy.yml` does for the repository it runs in: everything that names the
site is in that repository's Actions secrets, none of it here. A fork has no such secrets, so its deploy publishes
nothing.

## What is where

- `.github/workflows/deploy.yml` builds the release (`npm run build`) when the tests of a push to main pass, makes it ready
  for the site, and uploads it to the site's private storage.
- `prepare.mjs` makes the release ready: where the site gives a cookie name, an address for error reports or a
  measurement ID, it adds one script (`start.mjs`), which the page runs before anything else, and lets the page's
  Content Security Policy, and the same policy in the release's `_headers`, go only as far as that needs. With none of
  them, the release stays as the build made it. The app itself is the one anybody builds.
- `person.mjs` reads who the site signed in, from that cookie, and gives the page their name. The app then does not ask
  for one (`src/ui/welcome.ts`); a name typed in the app stays.
- `reports.mjs` says what is reported of an error, and `start.mjs` reports it, with Sentry's browser SDK, which
  `package.json` pins and this script alone carries.
- `measure.mjs` starts Google's tag for Google Analytics, which the page then loads from Google, and says what it is
  told.
- `publish.sh` is the upload to an S3 bucket behind CloudFront. The same file, byte for byte, uploads other apps of the
  editor's makers, so do not change it here alone.

## What is reported

Only where the site gives an address for error reports does the editor report its own errors, and only from the site's
own address. A report holds the kind of error, where in the editor's code it happened, the version, the browser, and the
email address the site signed the person in with. Where the editor only told someone what it cannot do (a name that is
taken, a file it cannot read), it holds where in the code that was said, and no email address. No report holds anything
of what people make: no file, no name of one or of anything in it, and nothing they typed or clicked. The editor you run
yourself reports nothing.

## What is measured

Only where the site gives a measurement ID does the page count its visits, with Google Analytics, and only at the site's
own address. The page then loads Google's tag, which gets what it gets of any page it is on: that the page was opened
and for how long, the site the person came from (not which page there, nor anything after ? in its address), their
browser (its version and language), their device (its maker, model and screen) and its operating system, and their
network address, from which Google works out roughly where they are (their city). It keeps two cookies, for up to two
years, to know a browser that comes back: Google Analytics' own (`_ga`, and `_ga_` with the stream's ID), on the site's
domain, where it keeps them on any site, so that where the site counts its other pages with the same Google Analytics,
someone who goes from them to the editor is one visitor, in one visit. Of the page, it is told the title the page was built with, and its address without what follows
? or #, but for the tags of a campaign that brought someone (utm_source and the others, and gclid). The editor names its
window after the project that is open: Google is never told that name, nor the name of any file, anything typed or made,
or whom the site signed in (no user id, email or name), and the editor sends it no events of its own. Google signals and
ad personalisation are off.

What the tag does by itself is set in the site's Google Analytics property, not in the page, and for the above to hold
four of its settings stay off. In the data stream's enhanced measurement: Form interactions (they send the address a
form goes to, which for a form of the editor's is the page's whole address), Site search (it sends what follows q=, s=,
search=, query= or keyword= in the address) and Page changes based on browser history events (they send the address as
it is then). And User-provided data collection, which can pick up an email typed into a field. The rest of enhanced
measurement (how far a page is scrolled, a click on a link to another site, a download, a video) counts what it says.

The page's Content Security Policy lets it load the tag and send to Google Analytics from the hosts Google lists for its
tag without its ads features, and no others: of google.com, Google Analytics' own alone. That has a cost. No policy can
tell Google's tag from anyone's Tag Manager container, which the tag's own address serves too, so the page's policy then
trusts whatever Google serves from www.googletagmanager.com. A container of anyone's can read what the page's scripts
can, the cookie that names whom the site signed in among it, and send it to Google Analytics, to a data stream of its
maker's. Without counting, markup that a fault of the editor's let into the page (from a project's text, say) could run
nothing; with counting, it can load such a container, so the policy no longer keeps such a fault harmless. The only way
to keep that guard is to run no script of Google's in the page. The release's `_headers` gives the same policy, for the
hosts that send it. A CDN in front of the site that sends a policy of its own must let the page ask the same hosts, and
the reports' host, or the browser keeps them out. The editor you run yourself measures nothing.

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
| `SITE_URL` | The address the site serves the editor at, ending in `/`. Error reports come only from its host, and visits are counted only there. |
| `USER_COOKIE` | Optional: the name of a cookie the site sets after it signs someone in, holding base64url of the JSON `{ email, firstName, lastName }`. The page then gives the editor that name. Without it the deploy warns, and the editor asks for a name. |
| `SENTRY_DSN` | Optional: where error reports go. Without it the deploy warns, and the editor goes up all the same and reports nothing. |
| `GA_MEASUREMENT_ID` | Optional: the measurement ID of the site's Google Analytics data stream (`G-` and capital letters and digits). The page then counts its visits, as "What is measured" says, which names four settings of the property that stay off. Without it the deploy warns, and the page counts none. |

The logs show none of these. The build hands the release to the upload as a run artifact, kept for a day, which in a
public repository anyone signed in to GitHub can download: it is the release as the site serves it, so it holds what the
page holds (where reports go, the cookie's name, the site's host, the measurement ID), and never the role, the region,
the bucket, its folder or the CDN's id.

## Going back

Revert the change on main: once the tests of the revert pass, it is deployed like any other.
