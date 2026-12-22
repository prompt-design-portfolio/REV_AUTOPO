#!/bin/sh
# Rebuilds the 3D library file used by the page. Needs Node. Run by hand, only when changing the library version.
# Usage: sh tools/gift-assets/vendor/build.sh <site folder>
set -e
HERE=$(cd "$(dirname "$0")" && pwd); SITE=$(cd "${1:?name the site folder}" && pwd)
WORK=${WORK:-$(mktemp -d)}; cd "$WORK"
[ -d node_modules/three ] || npm install --no-audit --no-fund three@0.188.0 esbuild@0.25
cp "$HERE/three-entry.js" ./three-entry.js
npx esbuild three-entry.js --bundle --minify --format=esm --legal-comments=eof --outfile="$SITE/vendor/three.js"
