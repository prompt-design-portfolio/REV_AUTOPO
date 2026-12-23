#!/bin/sh
# Turns the models Blender wrote into the small files the page downloads.
# Usage: sh tools/gift-assets/pack.sh <folder with raw models> <site folder>
# Needs Node. Set NODE_MODULES to a folder that already has gltfpack and sharp, or they are installed in a temporary one.
set -e
HERE=$(cd "$(dirname "$0")" && pwd); RAW=$(cd "${1:?name the folder with the raw models}" && pwd); SITE=$(cd "${2:?name the site folder}" && pwd)
if [ -z "$NODE_MODULES" ]; then W=$(mktemp -d); (cd "$W" && npm init -y >/dev/null && npm install --no-audit --no-fund gltfpack@1 sharp@0.34 >/dev/null); NODE_MODULES="$W/node_modules"; fi
mkdir -p "$SITE/models" "$SITE/textures"
for m in window gift; do
  [ -f "$RAW/$m.glb" ] || continue
  # keep names, materials and unused attributes; texture coordinates stay in scene units, and so do the window's positions (the grid shader reads them)
  case $m in window) P="-vpf -vp 15";; *) P="-vp 14";; esac
  node "$NODE_MODULES/gltfpack/cli.js" -i "$RAW/$m.glb" -o "$SITE/models/$m.glb" -cc -kn -km -ke -kv $P -vtf -vt 12 -vn $([ $m = window ] && echo 11 || echo 8)
done
NODE_PATH="$NODE_MODULES" node "$HERE/pack-pictures.cjs" "$RAW" "$SITE"
ls -l "$SITE/models" "$SITE/textures"
