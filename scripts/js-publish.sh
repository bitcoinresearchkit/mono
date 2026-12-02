#!/bin/bash
set -euo pipefail

# Stages both packages for the owner to approve on npmjs.com (one 2FA for the batch), sending the approval link to
# RELEASE_NOTIFY (a command taking the text). With --wait, waits until both are on the registry instead.

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$SCRIPT_DIR/.."
REGISTRY="${npm_config_registry:-https://registry.npmjs.org/}"
REGISTRY="${REGISTRY%/}"
APPROVAL_DEADLINE=3600 # s

WAIT=false
if [ "${1:-}" = "--wait" ]; then
    WAIT=true
    shift
fi

VERSION="${1:-}"
if [ -z "$VERSION" ]; then
    echo "Usage: $0 [--wait] <version>"
    exit 1
fi

PACKAGES=("$ROOT_DIR/modules/bitview-client" "$ROOT_DIR/modules/quickmatch-js")

# Only the registry's 404 means unpublished (a staged version isn't public, so it's 404 too). Auth or network failures
# must stop the release rather than be mistaken for a missing version.
published() {
    local status
    status=$(curl -s -o /dev/null -w '%{http_code}' "$REGISTRY/$1/$VERSION")
    case "$status" in
        200) return 0 ;;
        404) return 1 ;;
        *) echo "Could not check whether $1@$VERSION is published (HTTP $status)" >&2 && exit 1 ;;
    esac
}

if [ "$WAIT" = true ]; then
    deadline=$((SECONDS + APPROVAL_DEADLINE))
    for name in bitview-client quickmatch-js; do
        until published "$name"; do
            if [ "$SECONDS" -ge "$deadline" ]; then
                echo "npm: $name@$VERSION not approved within $((APPROVAL_DEADLINE / 60)) min. Approve it, then resume: scripts/quick-release.sh $VERSION" >&2
                exit 1
            fi
            sleep 20
        done
        echo "$name@$VERSION is published"
    done
    exit 0
fi

# Both packages follow the workspace release version, set in the release's own commit (cargo-release:
# bindgen's hook and bitviewd's replacements): what's published is what's tagged.
bun run - "$ROOT_DIR/modules" "$VERSION" <<'JS'
import { readFileSync } from 'node:fs';
const [root, version] = process.argv.slice(2);
const stale = (what, found) => {
  throw new Error(`${what} is at ${found}, not ${version}: the release commit sets it (cargo release)`);
};
for (const name of ['bitview-client', 'quickmatch-js']) {
  const found = JSON.parse(readFileSync(`${root}/${name}/package.json`, 'utf8')).version;
  if (found !== version) stale(`${name}/package.json`, found);
}
const constant = readFileSync(`${root}/bitview-client/index.js`, 'utf8').match(/VERSION = "v([^"]*)"/)?.[1];
if (constant !== version) stale('bitview-client/index.js VERSION', constant);
JS

case "$VERSION" in
    *-alpha*) TAG=alpha ;;
    *-beta*) TAG=beta ;;
    *-rc*) TAG=rc ;;
    *) TAG=latest ;;
esac

"$SCRIPT_DIR/npm-token.sh"

# The declarations TypeScript users read, from the client's JSDoc (a type error stops the publish). A resume's tsc
# would take the first run's declarations as inputs and refuse to overwrite them.
(cd "$ROOT_DIR/modules/bitview-client" && rm -f index.d.ts core.d.ts && bunx --bun -p typescript@5 tsc index.js --allowJs --checkJs --declaration --emitDeclarationOnly --strict --target ESNext --module ESNext --skipLibCheck --outDir .)

PENDING=()
for package_dir in "${PACKAGES[@]}"; do
    name=$(jq -r .name "$package_dir/package.json")
    if published "$name"; then
        echo "$name@$VERSION already published; skipping"
        continue
    fi
    PENDING+=("$name@$VERSION")
    # A resume finds the version staged by the first run: the registry refuses staging it twice.
    staged=$(bunx npm stage list "$name" --json)
    if jq -e --arg v "$VERSION" 'any(.[]; .version == $v)' <<<"$staged" >/dev/null; then
        echo "$name@$VERSION already staged"
    else
        echo "Staging $name@$VERSION ($TAG)"
        (cd "$package_dir" && bunx npm stage publish --access public --tag "$TAG")
    fi
done

if [ ${#PENDING[@]} -gt 0 ]; then
    text="npm: approve ${PENDING[*]} under Staged Packages: https://www.npmjs.com/settings/$(bunx npm whoami)/packages"
    echo "$text"
    if [ -n "${RELEASE_NOTIFY:-}" ]; then
        $RELEASE_NOTIFY "$text"
    fi
fi
