# Maintainers

openCUBE BIM is made and maintained by CDBE Technologies Private Limited. The maintainers are its
team on GitHub, **@cube-ms-Technologies/opencube-maintainers**, rather than named people, so the
list stays right as people join and leave; the team's page on GitHub shows who is in it.

The maintainers:

- review and merge pull requests (`.github/CODEOWNERS` asks the team for a review of every one);
- sort issues and answer questions (`SUPPORT.md`);
- read the reports sent under `SECURITY.md` and the code of conduct (`CODE_OF_CONDUCT.md`), and act on
  them;
- make releases (`CONTRIBUTING.md`, Versions and releases).

## How decisions are made

Most decisions are made in the open, in issues and pull requests: a maintainer merges a pull request
that one maintainer has approved and the checks have passed. What the project takes on (a new
plugin, a change to the plugin API, a breaking change) is discussed in an issue first. Where the
maintainers cannot agree, CDBE Technologies Private Limited decides.

## Becoming a maintainer

Contributors whose pull requests and reviews have helped the project over time may be asked to join
the team. Write to open@cube.ms if you would like to.

## The forbidden-names list

The forbidden-names check (`.github/workflows/names.yml`, `tools/names-check.mjs`) reads its list from
the secret `FORBIDDEN_NAMES`, which a maintainer keeps. GitHub gives pull requests that Dependabot opens
the Dependabot secrets instead of the Actions ones, so the list is kept in both places: under Settings,
Secrets and variables, add `FORBIDDEN_NAMES` to Actions and to Dependabot, with the same text, and change
both together. Without it a Dependabot pull request fails the check, and the check says so.
