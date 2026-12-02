#!/bin/bash
set -euo pipefail

# The npm packages, published with no token handed over: the release stages them and the owner approves them on
# npmjs.com with a passkey (one 2FA for the batch).
#
#   js-publish.sh --check [<version>]  make sure the npm config holds a token that can stage, minting one if not (with
#                                      a version: only if some package still lacks it)
#   js-publish.sh <version>            stage what isn't on the registry yet, then send the approval link
#   js-publish.sh --wait <version>     wait until the owner has approved them all
#
# Minting a stage-only token takes two links the owner opens within DEADLINE (a web sign-in, then the token's 2FA) and
# the account password, kept in the login keychain (service npmjs.com, the package's maintainer as account). Each link
# goes to RELEASE_NOTIFY (a command taking the text) the moment npm prints it. Its default skips ping's link check: the
# check's GET would use up a one-time sign-in or approval link.

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$SCRIPT_DIR/.."
PACKAGE_DIRS=("$ROOT_DIR/modules/bitview-client" "$ROOT_DIR/modules/quickmatch-js")
REGISTRY="${npm_config_registry:-https://registry.npmjs.org}"
REGISTRY="${REGISTRY%/}"
NPMRC="${npm_config_userconfig:-$HOME/.npmrc}"
AUTH_KEY="//${REGISTRY#*://}/:_authToken"
RELEASE_NOTIFY="${RELEASE_NOTIFY-$HOME/Developer/brain/tools/ping --now --no-link-check}"
DEADLINE=270             # s per link: under the 300 s after which npm's web sign-in falls back to a username prompt
APPROVAL_DEADLINE=3600   # s
KEYCHAIN_DEADLINE=30     # s: a locked keychain or an access prompt nobody answers

MODE=stage
case "${1:-}" in
    --check | --wait) MODE="${1#--}" && shift ;;
esac
VERSION="${1:-}"
if [ -z "$VERSION" ] && [ "$MODE" != check ]; then
    echo "Usage: $0 --check [<version>] | [--wait] <version>"
    exit 1
fi

NAMES=()
for dir in "${PACKAGE_DIRS[@]}"; do
    NAMES+=("$(jq -er .name "$dir/package.json")")
done

notify() {
    echo "$1"
    if [ -n "$RELEASE_NOTIFY" ]; then
        $RELEASE_NOTIFY "$1" || echo "npm: ping failed, the link is in this log" >&2
    fi
}

registry_status() {
    curl -s -o /dev/null -w '%{http_code}' "$REGISTRY/$1/$VERSION" || true
}

# Only the registry's 404 means unpublished (a staged version isn't public, so it's 404 too). Auth or network failures
# must stop the release rather than be mistaken for a missing version.
find_pending() {
    PENDING=()
    local i status
    for i in "${!NAMES[@]}"; do
        status=$(registry_status "${NAMES[$i]}")
        case "$status" in
            200) echo "${NAMES[$i]}@$VERSION already published; skipping" ;;
            404) PENDING+=("$i") ;;
            *) echo "Could not check whether ${NAMES[$i]}@$VERSION is published (HTTP $status)" >&2; exit 1 ;;
        esac
    done
}

# The account: the package's one maintainer, which npm view gives without a sign-in.
maintainer() {
    bunx npm view "${NAMES[0]}" maintainers --json | jq -er 'if type == "array" and length == 1 then .[0] | sub(" <.*"; "") else error("not one maintainer") end' ||
        { echo "npm: no single maintainer of ${NAMES[0]}" >&2; exit 1; }
}

# The release's one call needing the token, before anything is tagged: a token that can't stage is refused here.
token_works() {
    bunx npm stage list "${NAMES[0]}" --json >/dev/null 2>&1
}

# The config's auth line for the registry, replaced by the given token, or removed without one.
set_auth() {
    (
        umask 077
        { grep -v "^$AUTH_KEY=" "$NPMRC" 2>/dev/null || true; [ -z "$1" ] || echo "$AUTH_KEY=$1"; } >"$NPMRC.tmp"
    )
    mv "$NPMRC.tmp" "$NPMRC"
}

OUT=""
MINTING=false
cleanup() {
    # A stop between the sign-in and the minted token would leave the sign-in's full-power session token as the
    # release's token.
    if [ "$MINTING" = true ]; then
        set_auth ""
    fi
    if [ -n "$OUT" ]; then
        rm -f "$OUT"
    fi
}
trap cleanup EXIT

# Runs one npm step that waits on a link, sending each link as it appears and keeping the output (it may hold a token)
# in $OUT, never on screen. npm asks for 2FA in a browser only when stdin and stdout are terminals, hence the pty;
# --browser=false keeps it from waiting for ENTER and opening the link on this machine. The password, given only for
# the token step, is in npm's environment alone, not this shell's or the notifier's.
with_link() {
    local step="$1" password="$2"
    shift 2
    local status=0
    : >"$OUT"
    npm_config_password="$password" timeout "$DEADLINE" script -q /dev/null "$@" --browser=false --color=false --progress=false </dev/null |
        while IFS= read -r line; do
            line="${line%$'\r'}"
            printf '%s\n' "$line" >>"$OUT"
            # The link stands alone on its line, boxed for 2FA ("| <url> |"); notices only mention links.
            if [[ "$line" =~ ^\|?[[:space:]]*(https?://[^[:space:]|]+)[[:space:]]*\|?$ ]]; then
                notify "npm $step, open within $((DEADLINE / 60)) min: ${BASH_REMATCH[1]}"
            fi
        done || status=$?
    case "$status" in
        0) ;;
        124) echo "npm $step: not approved within $DEADLINE s" >&2; exit 1 ;;
        *) echo "npm $step failed (exit $status):" >&2; grep -v 'Created token' "$OUT" >&2; exit 1 ;;
    esac
}

ensure_token() {
    if token_works; then
        return
    fi
    local user password status=0 token
    user=$(maintainer)
    # Read before any link is sent, so a refusal costs the owner no tap.
    password=$(timeout "$KEYCHAIN_DEADLINE" security find-generic-password -s npmjs.com -a "$user" -w 2>/dev/null) || status=$?
    case "$status" in
        0) ;;
        44) echo "npm password not in keychain (service npmjs.com)" >&2; exit 1 ;;
        124) echo "npm password: no answer from the keychain in $KEYCHAIN_DEADLINE s (locked, or an access prompt unanswered)" >&2; exit 1 ;;
        *) echo "npm password: keychain read failed (security exit $status)" >&2; exit 1 ;;
    esac

    OUT=$(mktemp -t js-publish)
    MINTING=true
    with_link "sign-in" "" bunx npm login --auth-type=web
    # Not --json: npm holds a JSON answer's 2FA link back until the command ends. Token names are unique per account.
    with_link "token approval" "$password" bunx npm token create --name "release $(date +%FT%H%M%S)" \
        "${NAMES[@]/#/--packages=}" --packages-and-scopes-permission read-write-stage-only --expires 90

    # Not anchored: script(1) writes ^D and backspaces ahead of the command's first byte.
    token=$(sed -n 's/.*Created token \([^[:space:]]*\).*/\1/p' "$OUT" | tail -1)
    if [ -z "$token" ]; then
        echo "npm token approval: no token in npm's answer" >&2
        exit 1
    fi
    set_auth "$token"
    MINTING=false

    token_works || { echo "npm: the minted token can't list staged versions" >&2; exit 1; }
    echo "npm: minted a stage-only token for ${NAMES[*]}, valid 90 days"
}

if [ "$MODE" = wait ]; then
    # After main is pushed: any answer but 200 (a 5xx, a 429, the network) is "not yet" until the deadline.
    deadline=$((SECONDS + APPROVAL_DEADLINE))
    for name in "${NAMES[@]}"; do
        until [ "$(registry_status "$name")" = 200 ]; do
            if [ "$SECONDS" -ge "$deadline" ]; then
                echo "npm: $name@$VERSION not approved within $((APPROVAL_DEADLINE / 60)) min" >&2
                exit 1
            fi
            sleep 20
        done
        echo "$name@$VERSION is published"
    done
    exit 0
fi

if [ "$MODE" = stage ]; then
    # Both packages follow the workspace release version, set in the release's own commit (cargo-release:
    # bindgen's hook and bitviewd's replacements): what's published is what's tagged.
    bun run - "$VERSION" "${PACKAGE_DIRS[@]}" <<'JS'
import { readFileSync } from 'node:fs';
const [version, ...dirs] = process.argv.slice(2);
const stale = (what, found) => {
  throw new Error(`${what} is at ${found}, not ${version}: the release commit sets it (cargo release)`);
};
for (const dir of dirs) {
  const found = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8')).version;
  if (found !== version) stale(`${dir}/package.json`, found);
}
const constant = readFileSync(`${dirs[0]}/index.js`, 'utf8').match(/VERSION = "v([^"]*)"/)?.[1];
if (constant !== version) stale(`${dirs[0]}/index.js VERSION`, constant);
JS
fi

# Nothing left to stage needs no token, and so no tap.
if [ -n "$VERSION" ]; then
    find_pending
    if [ ${#PENDING[@]} -eq 0 ]; then
        exit 0
    fi
fi

ensure_token
if [ "$MODE" = check ]; then
    exit 0
fi

case "$VERSION" in
    *-alpha*) TAG=alpha ;;
    *-beta*) TAG=beta ;;
    *-rc*) TAG=rc ;;
    *) TAG=latest ;;
esac

# The declarations TypeScript users read, from the client's JSDoc (a type error stops the publish). All of the folder's
# .d.ts are tsc's (gitignored); a resume's tsc would take the first run's as inputs and refuse to overwrite them.
(cd "${PACKAGE_DIRS[0]}" && rm -f ./*.d.ts && bunx --bun -p typescript@5 tsc index.js --allowJs --checkJs --declaration --emitDeclarationOnly --strict --target ESNext --module ESNext --skipLibCheck --outDir .)

for i in "${PENDING[@]}"; do
    name="${NAMES[$i]}"
    # A resume finds the version staged by the first run: the registry refuses staging it twice.
    staged=$(bunx npm stage list "$name" --json)
    if jq -e --arg v "$VERSION" 'any(.[]; .version == $v)' <<<"$staged" >/dev/null; then
        echo "$name@$VERSION already staged"
    else
        echo "Staging $name@$VERSION ($TAG)"
        (cd "${PACKAGE_DIRS[$i]}" && bunx npm stage publish --access public --tag "$TAG")
    fi
done

user=$(maintainer)
notify "npm: approve $(for i in "${PENDING[@]}"; do printf '%s@%s ' "${NAMES[$i]}" "$VERSION"; done)under Staged Packages: https://www.npmjs.com/settings/$user/packages"
