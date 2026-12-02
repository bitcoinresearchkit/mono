#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$SCRIPT_DIR/.."

echo "=== BRK Quick Release ==="
echo ""

if [ -z "$1" ]; then
    echo "Usage: $0 <version|bump>"
    echo "Examples:"
    echo "  $0 0.1.0-alpha.3"
    echo "  $0 patch"
    echo "  $0 minor"
    echo "  $0 major"
    exit 1
fi

RELEASE_ARG="$1"
echo "Release argument: $RELEASE_ARG"
echo ""

# npm and PyPI drop build metadata, and cargo-release's `{{version}}` leaves it out: the packages
# would disagree on their version.
case "$RELEASE_ARG" in
    *+*)
        echo "Build metadata (+...) isn't supported: npm, PyPI and the manifests would disagree"
        exit 1
        ;;
esac

CURRENT_VERSION=$(sed -n 's/^package\.version = "\([^"]*\)"/\1/p' "$ROOT_DIR/Cargo.toml")
RESUME_RELEASE=false

if [ "$RELEASE_ARG" = "$CURRENT_VERSION" ] &&
    git -C "$ROOT_DIR" rev-parse --verify --quiet "refs/tags/v$CURRENT_VERSION" >/dev/null; then
    RESUME_RELEASE=true
    # What's published is what's tagged: only from the tagged commit itself.
    if [ "$(git -C "$ROOT_DIR" rev-parse HEAD)" != "$(git -C "$ROOT_DIR" rev-parse "v$CURRENT_VERSION^{commit}")" ]; then
        echo "HEAD isn't v$CURRENT_VERSION's commit: check it out (git checkout v$CURRENT_VERSION) to resume"
        exit 1
    fi
    echo "Resuming v$CURRENT_VERSION"
    echo ""
fi

# A release commits and tags what's in the tree, and publishes what's tagged: only from a clean one
# (other work in this checkout would ride along), resumed or not.
if [ -n "$(git -C "$ROOT_DIR" status --porcelain)" ]; then
    echo "The working tree has changes: commit or move them first"
    exit 1
fi

# main follows each release, by fast-forward only (branch protection refuses a force push): checked here, before
# anything is published, against HEAD, which the release commit descends from, and moved last.
fast_forwards_main() {
    git -C "$ROOT_DIR" fetch -q origin refs/heads/main:refs/remotes/origin/main
    git -C "$ROOT_DIR" merge-base --is-ancestor origin/main "$1" || {
        echo "origin main ($(git -C "$ROOT_DIR" rev-parse --short origin/main)) isn't an ancestor of $(git -C "$ROOT_DIR" rev-parse --short "$1"): main can't fast-forward to the release"
        exit 1
    }
}
fast_forwards_main HEAD

# Each publisher's token comes from that tool's own store, checked before anything is tagged or published.
echo "=== Checking credentials ==="
echo ""

echo "--- npm ---"
"$SCRIPT_DIR/npm-token.sh"
echo "OK"
echo ""

echo "--- PyPI ---"
UV_PUBLISH_TOKEN="${UV_PUBLISH_TOKEN:-$(awk -F '[[:space:]]*=[[:space:]]*' '/^\[/ { pypi = ($0 == "[pypi]") } pypi && $1 ~ /password$/ { print $2 }' ~/.pypirc 2>/dev/null)}"
if [ -z "$UV_PUBLISH_TOKEN" ]; then
    echo "No PyPI token: set UV_PUBLISH_TOKEN or the [pypi] password in ~/.pypirc"
    exit 1
fi
export UV_PUBLISH_TOKEN
echo "OK"
echo ""

echo "--- MCP Registry ---"
MCP_GITHUB_TOKEN="${MCP_GITHUB_TOKEN:-$(gh auth token)}" || { echo "No GitHub token: set MCP_GITHUB_TOKEN or sign in with gh"; exit 1; }
export MCP_GITHUB_TOKEN
echo "OK"
echo ""

if [ "$RESUME_RELEASE" = false ]; then
    echo "=== Building ==="
    echo ""

    echo "--- Rust ---"
    cd "$ROOT_DIR"
    cargo build --workspace --release
    echo ""

    echo "--- JavaScript ---"
    cd "$ROOT_DIR/modules/bitview-client"
    # JavaScript needs no build step; importing checks the generated module, tsc its types (the
    # declarations published from them).
    bun -e "await import('./index.js')"
    bunx --bun -p typescript@5 tsc -p tsconfig.json --noEmit
    echo "OK"
    echo ""

    echo "--- Python ---"
    cd "$ROOT_DIR/packages/bitview_client"
    uv build
    echo ""

    echo "=== Generating docs ==="
    echo ""

    echo "--- JavaScript ---"
    "$SCRIPT_DIR/js-docs.sh"
    echo ""

    echo "--- Python ---"
    "$SCRIPT_DIR/python-docs.sh"
    echo ""

    cd "$ROOT_DIR"
    DOCS=(modules/bitview-client/docs packages/bitview_client/DOCS.md)
    git add -- "${DOCS[@]}"
    git commit -m "docs: update generated docs" -- "${DOCS[@]}" || echo "No doc changes to commit"
    echo ""
fi

echo "=== Rust release ==="
echo ""

cd "$ROOT_DIR"

if [ "$RESUME_RELEASE" = true ]; then
    echo "Version v$CURRENT_VERSION and its tag already exist; skipping version bump and tag"
    VERSION="$CURRENT_VERSION"
else
    # Version bump, commit, and tag (but don't publish yet)
    cargo release "$RELEASE_ARG" --execute --no-publish --no-confirm
    VERSION=$(grep '^package.version' "$ROOT_DIR/Cargo.toml" | sed 's/.*= *"//' | sed 's/".*//')
fi

# From the tag on, a stop resumes from it: every step skips what's already out.
trap '[ $? -eq 0 ] || echo "Stopped. Resume with: git checkout v$VERSION && scripts/quick-release.sh $VERSION" >&2' EXIT

# Publish crates, skipping versions already available in the registry. A resume runs from the tag's
# own commit (checked above), detached HEAD included.
RELEASE_RESUME="$RESUME_RELEASE" "$SCRIPT_DIR/rust-publish.sh"

echo ""
echo "Released Rust crates at version: $VERSION"

echo ""
echo "=== JavaScript packages: staged for approval ==="
"$SCRIPT_DIR/js-publish.sh" "$VERSION"
echo ""

echo ""
echo "=== Python package ==="
"$SCRIPT_DIR/python-publish.sh" "$VERSION"
echo ""

echo ""
echo "=== MCP Registry ==="
"$SCRIPT_DIR/mcp-publish.sh" "$VERSION"
echo ""

echo "=== main ==="
TAGGED=$(git -C "$ROOT_DIR" rev-parse "v$VERSION^{commit}")
fast_forwards_main "$TAGGED"
git -C "$ROOT_DIR" push origin "$TAGGED:refs/heads/main"
echo ""

echo "=== JavaScript packages: waiting for approval ==="
"$SCRIPT_DIR/js-publish.sh" --wait "$VERSION"
echo ""

echo "Released v$VERSION"
