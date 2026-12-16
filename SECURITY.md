# Security

## Reporting a vulnerability

Please report a vulnerability privately, through GitHub's private vulnerability reporting: on this
repository's **Security** tab, choose **Report a vulnerability**, and say what you found, how to
reproduce it and what it lets someone do. Only the maintainers see the report, and you can follow
it and talk with them there until a fix is released.

If you cannot use GitHub, write to **open@cube.ms** with "Security" in the subject, and the same
details. Only the maintainers read the reports sent there.

Please do not open a public issue or pull request for a vulnerability, and do not share it elsewhere
before it is fixed.

## What happens next

- We acknowledge a report within **5 business days**, and say whether we can reproduce it and how
  serious we think it is.
- We fix a critical vulnerability as soon as we can, and **within 90 days** of the report at the
  latest. Others are fixed in the next release.
- We keep you told how the fix is going, agree with you when the vulnerability is made public, and
  name you in the release notes and the advisory unless you would rather not be named.

## Supported versions

Only the latest release is supported: a fix comes in a new release, not in older ones. Please check
that a vulnerability is in the latest release (or on `main`) before reporting it.

## What is covered

The code of this repository: the app that runs in the browser (`src/`, `plugins/`, `index.html`),
the local server `serve.py`, and the tools and tests in `tools/` and `tests/`. A vulnerability in a
component made by others (`THIRD-PARTY-NOTICES.md` lists them) is best reported to its makers too;
tell us as well if it affects this app.
One of them has no makers left to report to: Javascript Clipper (`vendor/clipper.js`, polygon booleans
and offsets) has had no release since 2017, so this project keeps it and tests it (`tests/clipper.mjs`),
and a fault in it is ours to fix: report it here.

Files a user opens (projects, IFC files, DXF drawings, ZIPs) are read by code that is fuzzed in CI
(`tools/fuzz.mjs`, described in `CONTRIBUTING.md`), and each fault found is kept as a test. A file that
makes the app hang, run out of memory or open something it then cannot draw is a fault to report.

## Safe harbour

We will not take legal action against, or ask anyone else to take it against, research done in good
faith under this policy: research that tests only your own copy of the app and your own data, does
not reach or change other people's data or systems, does not disrupt a service, and is reported to
us privately as above, with time to fix it before it is made public. If in doubt whether something
is covered, ask us first at the address above.
