#!/usr/bin/env bash
# Build SnowTest for Windows: the portable folder, then the installer around it.
#
#   source /f/MyWork/dev-tools/env.sh
#   ./packaging/build.sh
#
# The folder is the whole app: a bundled Node runtime, the compiled server, its
# production dependencies, and the conf template the installer fills in. It
# needs nothing from this checkout and nothing on the machine it lands on.
#
# Only this script's own output is ever removed: release/SnowTest-<version> and
# the setup file for that version. release/ itself is never wiped, because
# someone may be keeping a build there.

set -euo pipefail

cd "$(dirname "$0")/.."

VERSION=$(node -p "require('./package.json').version")
RUNTIME=packaging/runtime.json
NODE_URL=$(node -p "require('./$RUNTIME').url")
NODE_SHA=$(node -p "require('./$RUNTIME').sha256")
NODE_VERSION=$(node -p "require('./$RUNTIME').version")

OUT="release/SnowTest-$VERSION"
CACHE="release/.cache"
ZIP="node-v$NODE_VERSION-win-x64.zip"
SETUP="$OUT-Setup.exe"

echo "building SnowTest $VERSION with node $NODE_VERSION"

# The runtime is pinned by hash, not by "latest": a release has to build the
# same bytes next year. A mismatch stops the build instead of shipping.
mkdir -p "$CACHE"
if [ ! -f "$CACHE/$ZIP" ]; then
  echo "fetching $ZIP"
  curl -fL --max-time 300 -o "$CACHE/$ZIP.part" "$NODE_URL"
  mv "$CACHE/$ZIP.part" "$CACHE/$ZIP"
fi
echo "$NODE_SHA  $CACHE/$ZIP" | sha256sum -c -

npm run typecheck
npm test
npm run test:py
npm run test:dbt
npm run build

rm -rf "$OUT" "$SETUP"
mkdir -p "$OUT/runtime"

cp -r dist "$OUT/dist"
cp -r data "$OUT/data"
cp package.json package-lock.json "$OUT/"
cp packaging/SnowTest.cmd packaging/SnowTest.conf packaging/icon.ico "$OUT/"
cp LICENSE "$OUT/LICENSE"

# Production dependencies only, from the lockfile, installed in place so the
# folder is complete on its own.
( cd "$OUT" && npm ci --omit=dev --no-audit --no-fund )

# node.exe and its licence, out of the pinned zip. Python is already on the
# build machine and unzips selectively without the .cmd shims the full archive
# carries for other tools. The binary is written as snowtest.exe: it is Node, and
# Node does not care what its own executable is called, but the process it starts
# is then recognisable in Task Manager and to the uninstaller.
python - "$CACHE/$ZIP" "$OUT/runtime" "node-v$NODE_VERSION-win-x64" <<'PY'
import sys, zipfile

archive_path, into, prefix = sys.argv[1], sys.argv[2], sys.argv[3]
with zipfile.ZipFile(archive_path) as archive:
    for name, as_name in (("node.exe", "snowtest.exe"), ("LICENSE", "LICENSE")):
        with archive.open(f"{prefix}/{name}") as source, open(f"{into}/{as_name}", "wb") as target:
            target.write(source.read())
        print("  runtime/" + as_name)
PY

"$OUT/runtime/snowtest.exe" --version

find_iscc() {
    local candidate per_user=""
    if [ -n "${LOCALAPPDATA:-}" ]; then
        per_user="$(cygpath -u "$LOCALAPPDATA" 2>/dev/null || printf '%s' "$LOCALAPPDATA")/Programs/Inno Setup 6/ISCC.exe"
    fi
    for candidate in "$per_user" \
        "/c/Program Files (x86)/Inno Setup 6/ISCC.exe" \
        "/c/Program Files/Inno Setup 6/ISCC.exe"; do
        if [ -n "$candidate" ] && [ -x "$candidate" ]; then
            printf '%s' "$candidate"
            return 0
        fi
    done
    return 1
}

echo "app folder: $OUT ($(du -sh "$OUT" | cut -f1))"

if ISCC=$(find_iscc); then
    # Git Bash rewrites a /D switch into a Windows path unless told not to.
    MSYS_NO_PATHCONV=1 "$ISCC" "/DAppVersion=$VERSION" packaging/snowtest.iss
    ls -lh "$SETUP"
else
    echo "Inno Setup 6 not found - the folder above still runs as it stands" >&2
    echo "install it with: winget install JRSoftware.InnoSetup" >&2
    exit 1
fi
