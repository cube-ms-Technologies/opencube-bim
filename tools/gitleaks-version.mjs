// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Says whether the gitleaks the secret scan downloads is its latest release: node tools/gitleaks-version.mjs
//
// .github/workflows/secrets.yml downloads a pinned gitleaks release (GITLEAKS_VERSION, with its SHA-256),
// which Dependabot does not follow, so a new release would go unnoticed. This asks gitleaks' repository
// (git ls-remote, at GITLEAKS_REMOTE or https://github.com/gitleaks/gitleaks.git) for its release tags,
// takes the highest vX.Y.Z (a pre-release such as v9.0.0-rc1 is left out), and fails where the pinned
// version is lower, naming both: then change both lines of secrets.yml, with the SHA-256 from that
// release's checksums.txt. .github/workflows/advisories.yml runs it each week.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

/** The version GITLEAKS_VERSION gives in a workflow's text ('8.30.0'), or null where it gives none. */
export function pinnedVersion(text) {
  return /^\s*GITLEAKS_VERSION:\s*['"]?(\d+\.\d+\.\d+)['"]?\s*$/m.exec(text)?.[1] ?? null;
}

/** -1, 0 or 1 as version a is lower than, the same as or higher than b (each 'X.Y.Z'). */
export function compareVersions(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

/** The highest release among the tags git ls-remote --tags gives ('8.30.1'), or null where there is none. */
export function latestRelease(lsRemote) {
  const versions = lsRemote.split('\n').map((l) => /\trefs\/tags\/v(\d+\.\d+\.\d+)$/.exec(l)?.[1]).filter((v) => v !== undefined);
  return versions.reduce((best, v) => (best === null || compareVersions(v, best) > 0 ? v : best), null);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = '.github/workflows/secrets.yml';
  const pinned = pinnedVersion(fs.readFileSync(path.join(ROOT, file), 'utf8'));
  if (!pinned) { console.log(`${file} gives no GITLEAKS_VERSION`); process.exit(1); }
  const remote = process.env.GITLEAKS_REMOTE || 'https://github.com/gitleaks/gitleaks.git';
  let tags;
  try {
    tags = execFileSync('git', ['ls-remote', '--tags', remote], { encoding: 'utf8', timeout: 60_000, env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } });
  } catch (e) { console.log(`could not ask ${remote} for its tags: ${e.message.split('\n')[0]}`); process.exit(1); }
  const latest = latestRelease(tags);
  if (!latest) { console.log(`${remote} has no release tag (vX.Y.Z)`); process.exit(1); }
  if (compareVersions(pinned, latest) < 0) {
    console.log(`${process.env.CI ? '::error::' : ''}${file} downloads gitleaks ${pinned}, and its latest release is ${latest}: `
      + 'change GITLEAKS_VERSION and GITLEAKS_SHA256 there, with the SHA-256 from that release\'s checksums.txt');
    process.exit(1);
  }
  console.log(`${file} downloads gitleaks ${pinned}, its latest release.`);
}
