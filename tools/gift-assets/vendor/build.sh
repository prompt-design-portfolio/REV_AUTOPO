#!/bin/sh
# Rebuilds the 3D library file used by the page. Needs Node. Run by hand, only when changing the library version.
# Usage: sh tools/gift-assets/vendor/build.sh <site folder>
set -e
HERE=$(cd "$(dirname "$0")" && pwd); SITE=$(cd "${1:?name the site folder}" && pwd)
WORK=${WORK:-$(mktemp -d)}; cd "$WORK"
[ -d node_modules/three ] || npm install --no-audit --no-fund three@0.188.0 esbuild@0.28.2
cp "$HERE/three-entry.js" ./three-entry.js
# safari15: without it the file cannot be read by iPhones that stop at iOS 15, which then get still pictures
npx esbuild three-entry.js --bundle --minify --format=esm --target=safari15 --legal-comments=eof --outfile="$SITE/vendor/three.js"
