#!/usr/bin/env bash
# Download the Geofabrik Philippines extract in parallel byte ranges and check its MD5.
# Geofabrik limits each connection to roughly 0.4-0.7 MB/s from GitHub runners (one connection took 25 minutes for
# 617 MB), so N ranges are fetched at once. Usage: scripts/fetch-pbf.sh <url> <out.osm.pbf> [connections=8]
set -euo pipefail
url=$1; out=$2; n=${3:-8}
final=$(curl -fsSIL --retry 5 --retry-all-errors --retry-delay 3 -o /dev/null -w '%{url_effective}' "$url")
size=$(curl -fsSIL --retry 5 --retry-all-errors --retry-delay 3 "$final" | tr -d '\r' | awk 'tolower($1)=="content-length:"{v=$2} END{print v}')
[ -n "$size" ] || { echo "fetch-pbf: no Content-Length from $final" >&2; exit 1; }
echo "fetch-pbf: $final, $size bytes, $n connections"
mkdir -p "$(dirname "$out")"; tmp=$(mktemp -d); part=$(( (size + n - 1) / n ))
for i in $(seq 0 $((n - 1))); do
  a=$((i * part)); b=$((a + part - 1)); [ "$b" -ge "$size" ] && b=$((size - 1))
  curl -fsS --retry 5 --retry-all-errors --retry-delay 3 -r "$a-$b" -o "$tmp/p$(printf %02d "$i")" "$final" &
done
wait
cat "$tmp"/p?? > "$out"; rm -rf "$tmp"
[ "$(stat -c %s "$out")" = "$size" ] || { echo "fetch-pbf: size mismatch" >&2; exit 1; }
curl -fsSL --retry 5 --retry-all-errors "$url.md5" | awk -v f="$(basename "$out")" '{print $1"  "f}' > "$out.md5"
(cd "$(dirname "$out")" && md5sum -c "$(basename "$out").md5")
