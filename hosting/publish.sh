#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 CDBE Technologies Private Limited
#
# Uploads one built app to its place in its site's private S3 bucket, then clears CloudFront's copy of the app. The job
# that runs it has assumed the app's deploy role, which may upload under the app's key prefix and invalidate its site,
# nothing else.
#
#   publish.sh <built folder> <bucket> <key prefix> <distribution id> <entry page> [<hashed glob>...]
#
#   key prefix   "bim/" for the app at /bim/, "" for the only app of a host
#   entry page   the page the app opens with
#   hashed glob  files named after their content (chunks/*), relative to the folder; `*` matches any characters, `/`
#                included
#
# - Every file gets a Content-Type chosen here from its extension: the CLI's own guess varies by version, and the
#   site sends nosniff, so a module script or a wasm file with the wrong type would not run.
# - A file matching a hashed glob never changes under its name: browsers and CloudFront keep it a year, and it is
#   skipped when an object of the same size is already there. Every other file keeps its name from build to build:
#   browsers check it on each use, and CloudFront keeps it until the invalidation at the end.
# - Pages (.html) go up after everything they load, and the entry page last of all.
# - Nothing is ever deleted, so a page opened before a deploy still finds the hashed files it loads later. A file that
#   keeps its name is the new build's from then on: such a page can load a new part into its old code, which a reload
#   puts right.
# - Settings of other hosts (_headers, _redirects), the file for search engines, which the site answers itself for every
#   app, and what a Mac leaves in folders stay out, wherever they are.
# - Files of the same type and caching go up together in one CLI call, from a folder of links to just those files,
#   so a site of 1,300 files takes about a dozen calls, not one per file.
# - At the end, one invalidation of the app's paths, not waited for: CloudFront finishes it in a minute or two.
#
# Needs only bash (3.2 or later, so its test runs on a Mac too) and the AWS CLI v2.
#
# This same file, byte for byte, is in each repository that uploads an app by itself: a change here goes there too. So it
# carries the licence lines a public repository asks of its files, and names no file of any one of them.
set -euo pipefail

fail() {
  echo "publish: $*" >&2
  exit 1
}

[ $# -ge 5 ] || fail "usage: $0 <built folder> <bucket> <key prefix> <distribution id> <entry page> [<hashed glob>...]"
dir=$1
bucket=$2
prefix=$3
distribution=$4
entry=$5
shift 5
globs=("$@")

# (checked, whoever gives them, because they become S3 keys and paths)
bucket_re='^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$'
prefix_re='^([a-z0-9]+(-[a-z0-9]+)*/)?$'
distribution_re='^[A-Z0-9]{1,32}$'
entry_re='^[A-Za-z0-9._-]+\.html$'
glob_re='^[A-Za-z0-9._*-]+(/[A-Za-z0-9._*-]+)*$'
[[ $bucket =~ $bucket_re ]] || fail "bad bucket name: $bucket"
[[ $prefix =~ $prefix_re ]] || fail "bad key prefix: \"$prefix\" (\"<app id>/\", or \"\" for the only app of a host)"
[[ $distribution =~ $distribution_re ]] || fail "bad CloudFront distribution id: $distribution"
[[ $entry =~ $entry_re ]] || fail "bad entry page: $entry (a file name ending in .html)"
for glob in ${globs[@]+"${globs[@]}"}; do
  [[ $glob =~ $glob_re ]] || fail "bad hashed glob: $glob"
  case /$glob/ in */./* | */../*) fail "bad hashed glob: $glob" ;; esac
done
[ -d "$dir" ] || fail "$dir is not a folder: build the app first."
[ -n "$(ls -A "$dir")" ] || fail "$dir is empty: build the app first."
[ -f "$dir/$entry" ] || fail "$dir/$entry is missing: the app opens with it, so nothing is published without it."
root=$(cd "$dir" && pwd -P)

# extensions|Content-Type. text/javascript for scripts: module scripts and module workers refuse other types.
# application/wasm lets the browser compile while it downloads. Compressed files (.gz: a text recogniser's language
# data) go as they are, without Content-Encoding: the app unpacks them itself. IFC models are text, which CloudFront
# compresses. Drawings (dxf, dwg, ccad) are data to the app that reads them. html first: pages go last.
types=(
  "html|text/html; charset=utf-8"
  "js mjs|text/javascript; charset=utf-8"
  "css|text/css; charset=utf-8"
  "json map|application/json"
  "wasm|application/wasm"
  "svg|image/svg+xml"
  "png|image/png"
  "jpg jpeg|image/jpeg"
  "gif|image/gif"
  "webp|image/webp"
  "ico|image/x-icon"
  "woff2|font/woff2"
  "woff|font/woff"
  "ttf|font/ttf"
  "otf|font/otf"
  "glb|model/gltf-binary"
  "txt md csv ifc|text/plain; charset=utf-8"
  "xml|application/xml"
  "pdf|application/pdf"
  "xlsx|application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  "bcmap pfb icc bin data gz dxf dwg ccad|application/octet-stream"
)
octet=$((${#types[@]} - 1))
immutable="public, max-age=31536000, immutable"
revalidate="public, max-age=0, must-revalidate, s-maxage=31536000"

# The type of the licence and notice files that carry no extension (LICENSE, LICENSE_FOXIT, NOTICE, COPYING).
text_type=-1
for i in "${!types[@]}"; do
  case ${types[$i]#*|} in text/plain*) text_type=$i ;; esac
done

# Sets n: the index in `types` of the type of file name $1, or -1 when its extension is not in the list.
type_of() {
  local ext="" i
  n=-1
  case $1 in ?*.*) ext=${1##*.} ;; esac
  if [ -z "$ext" ]; then
    case $1 in LICENSE* | LICENCE* | NOTICE* | COPYING* | AUTHORS*) n=$text_type ;; esac
    return 0
  fi
  shopt -s nocasematch
  for i in "${!types[@]}"; do
    if [[ " ${types[$i]%%|*} " == *" $ext "* ]]; then
      n=$i
      break
    fi
  done
  shopt -u nocasematch
}

work=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/publish.XXXXXX")
trap 'rm -rf "$work"' EXIT
(cd "$root" && find -L . -type f -print0) > "$work/files" || fail "could not list the files of $dir"

# Each file is linked into the folder of its group, numbered so that the groups go up in order: everything but
# pages first (hashed, then the rest), then pages. The entry page is not in any group: it goes up on its own, last.
count=()
files=0
unknown=0
while IFS= read -r -d '' path; do
  rel=${path#./}
  case ${rel##*/} in
    _headers | _redirects | robots.txt | .DS_Store)
      echo "Left out: $rel"
      continue
      ;;
  esac
  case $rel in *[[:cntrl:]]*) fail "$(printf '%q' "$rel"): a file name with a control character cannot be published." ;; esac
  [ "$rel" != "$entry" ] || continue
  type_of "${rel##*/}"
  if [ "$n" -lt 0 ]; then
    echo "warning: $rel has no known type, so it goes up as application/octet-stream." >&2
    n=$octet
    unknown=$((unknown + 1))
  fi
  cache=2
  for glob in ${globs[@]+"${globs[@]}"}; do
    # shellcheck disable=SC2053 # the glob is a pattern on purpose
    if [[ $rel == $glob ]]; then
      cache=1
      break
    fi
  done
  group=$(((n == 0 ? 2 : 1) * 1000 + cache * 100 + n))
  link="$work/$group/$rel"
  [ -d "${link%/*}" ] || mkdir -p "${link%/*}"
  ln -s "$root/$rel" "$link"
  count[$group]=$((${count[$group]:-0} + 1))
  files=$((files + 1))
done < "$work/files"

if [ "${#count[@]}" -gt 0 ]; then
  for group in "${!count[@]}"; do
    n=$((group % 100))
    type=${types[$n]#*|}
    if [ $((group / 100 % 10)) -eq 1 ]; then
      echo "${count[$group]} file(s) as $type, kept a year; those already there are skipped:"
      aws s3 sync "$work/$group" "s3://$bucket/$prefix" --size-only --follow-symlinks --no-progress \
        --content-type "$type" --cache-control "$immutable"
    else
      echo "${count[$group]} file(s) as $type, checked on every use:"
      aws s3 cp "$work/$group" "s3://$bucket/$prefix" --recursive --follow-symlinks --no-progress \
        --content-type "$type" --cache-control "$revalidate"
    fi
  done
fi
echo "The entry page, last:"
aws s3 cp "$root/$entry" "s3://$bucket/$prefix$entry" --no-progress --content-type "${types[0]#*|}" --cache-control "$revalidate"

invalidation=$(aws cloudfront create-invalidation --distribution-id "$distribution" --paths "/$prefix*" \
  --query Invalidation.Id --output text)
echo "s3://$bucket/$prefix holds the $((files + 1)) file(s) of this build ($unknown of no known type)." \
  "CloudFront is clearing /$prefix* (invalidation $invalidation on $distribution), usually within two minutes."
