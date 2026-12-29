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

## Before merging: the contributor agreement

The CLA workflow (`.github/workflows/cla.yml`) checks that the commits' authors and the person who opened
a pull request have signed, but some things only a person can see. Before merging a pull request, a
maintainer checks that:

- both the "cla" and the "opener" checks have passed (they are separate checks; branch protection on
  main must require both);
- every co-author named in a `Co-authored-by:` line has posted the signing sentence on the pull request
  from their own account (the bot does not ask them, but records it);
- the names on the commits fit who opened the pull request: commits that carry a signer's name or
  address, but come from someone else, are not covered by that signer's agreement;
- the Company's own commits are made, committed and signed with the Company's account: a commit with the
  Company's name that someone else rebased or signed fails the "opener" check, and one made on the website
  (as "Update branch" or a committed suggestion, when signed in as the Company) passes only in a pull request
  the Company's account opened: do that from your own account;
- where a contributor works for a company, the company has signed the entity agreement if their job
  covers what they contributed (`docs/cla/entity.md`; the signed copies are with open@cube.ms).

If the two checks are missing from a pull request, look at the CLA workflow's runs under Actions. "Startup
failure" on every one means GitHub is blocking the `pull_request_target` event, as it does in public
repositories unless an Actions policy allows it: the comment at the top of `cla.yml` says which policy to
add. Do not merge until both checks have run.

If anything is unclear, ask in the pull request before merging.

## Becoming a maintainer

Contributors whose pull requests and reviews have helped the project over time may be asked to join
the team. Write to open@cube.ms if you would like to.

## The forbidden-names list

The forbidden-names check (`.github/workflows/names.yml`, `tools/names-check.mjs`) reads its list from
the secret `FORBIDDEN_NAMES`, which a maintainer keeps. GitHub gives pull requests that Dependabot opens
the Dependabot secrets instead of the Actions ones, so the list is kept in both places: under Settings,
Secrets and variables, add `FORBIDDEN_NAMES` to Actions and to Dependabot, with the same text, and change
both together. Without it a Dependabot pull request fails the check, and the check says so.
