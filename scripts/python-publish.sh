#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$SCRIPT_DIR/.."

# The token is ~/.pypirc's [pypi] password (uv doesn't read the file), unless UV_PUBLISH_TOKEN is set.
pypi_token() {
    if [ -n "${UV_PUBLISH_TOKEN:-}" ]; then
        echo "$UV_PUBLISH_TOKEN"
        return
    fi
    awk '{ sub(/\r$/, ""); sub(/[[:space:]]+$/, "") }
        /^\[/ { pypi = ($0 == "[pypi]"); next }
        pypi && (i = index($0, "=")) {
            key = substr($0, 1, i - 1)
            gsub(/[[:space:]]/, "", key)
            if (key == "password") { value = substr($0, i + 1); sub(/^[[:space:]]+/, "", value); print value; exit }
        }' ~/.pypirc 2>/dev/null
}

if [ "$1" = "--check" ]; then
    [ -n "$(pypi_token)" ] || { echo "No PyPI token: set UV_PUBLISH_TOKEN or the [pypi] password in ~/.pypirc"; exit 1; }
    exit 0
fi

VERSION="$1"
if [ -z "$VERSION" ]; then
    echo "Usage: $0 --check | <version>"
    exit 1
fi

cd "$ROOT_DIR/packages/bitview_client"

# The release's own commit sets both (cargo-release: bitviewd's replacement, bindgen's hook): what's
# published is what's tagged.
PROJECT=$(sed -n 's/^version = "\([^"]*\)"/\1/p' pyproject.toml)
CONSTANT=$(sed -n 's/.*VERSION = "v\([^"]*\)".*/\1/p' bitview_client/__init__.py | head -1)
if [ "$PROJECT" != "$VERSION" ] || [ "$CONSTANT" != "$VERSION" ]; then
    echo "pyproject.toml ($PROJECT) or __init__.py VERSION ($CONSTANT) isn't $VERSION: the release commit sets them (cargo release)"
    exit 1
fi

rm -rf dist

uv build
# A resume skips files already on PyPI.
UV_PUBLISH_TOKEN="$(pypi_token)" uv publish --check-url https://pypi.org/simple/
