#!/bin/bash
set -euo pipefail

# Makes sure the npm config holds a working token, minting a stage-only one for the release's packages when it doesn't:
# a web sign-in, then the token's own 2FA approval, each link sent to RELEASE_NOTIFY (a command taking the text) the
# moment npm prints it. Minting needs the account password in npm_config_password (npm reads it from there).

DEADLINE=270 # s: under the 300 s after which npm's web sign-in falls back to a username prompt
PACKAGES=(bitview-client quickmatch-js)
NPMRC="${npm_config_userconfig:-$HOME/.npmrc}"
REGISTRY="${npm_config_registry:-https://registry.npmjs.org/}"
AUTH_KEY="//${REGISTRY#*://}:_authToken"

if bunx npm whoami >/dev/null 2>&1; then
    exit 0
fi

if [ -z "${npm_config_password:-}" ]; then
    echo "npm: no working token, and minting one needs the account password in npm_config_password" >&2
    exit 1
fi

notify() {
    echo "$1"
    if [ -n "${RELEASE_NOTIFY:-}" ]; then
        $RELEASE_NOTIFY "$1"
    fi
}

OUT=$(mktemp -t npm-token)
trap 'rm -f "$OUT"' EXIT

# Runs one npm step that waits on a link, sending each link as it appears and keeping the output (it may hold a token)
# in $OUT, never on screen. npm asks for 2FA in a browser only when stdin and stdout are terminals, hence the pty;
# --browser=false keeps it from waiting for ENTER and opening the link on this machine.
with_link() {
    local step="$1"
    shift
    local status=0
    : >"$OUT"
    timeout "$DEADLINE" script -q /dev/null "$@" --browser=false --color=false --progress=false </dev/null | while IFS= read -r line; do
        line="${line%$'\r'}"
        printf '%s\n' "$line" >>"$OUT"
        # The link stands alone on its line, boxed for 2FA ("| <url> |"); notices only mention links.
        if [[ "$line" =~ ^\|?[[:space:]]*(https?://[^[:space:]|]+)[[:space:]]*\|?$ ]]; then
            notify "npm $step, open within $((DEADLINE / 60)) min: ${BASH_REMATCH[1]}"
        fi
    done || status=$?
    case "$status" in
        0) ;;
        124) echo "npm $step: not approved within $DEADLINE s" >&2 && exit 1 ;;
        *) echo "npm $step failed (exit $status):" >&2 && grep -v 'Created token' "$OUT" >&2 && exit 1 ;;
    esac
}

with_link "sign-in" bunx npm login --auth-type=web
# Not --json: npm holds a JSON answer's 2FA link back until the command ends.
with_link "token approval" bunx npm token create --name "release $(date +%F)" \
    "${PACKAGES[@]/#/--packages=}" --packages-and-scopes-permission read-write-stage-only --expires 90

TOKEN=$(sed -n 's/^Created token \([^[:space:]]*\).*/\1/p' "$OUT" | tail -1)
if [ -z "$TOKEN" ]; then
    echo "npm token approval: no token in npm's answer" >&2
    exit 1
fi
# The sign-in's two-hour session token makes way for the minted one.
(
    umask 077
    { grep -v "^$AUTH_KEY=" "$NPMRC" 2>/dev/null || true; echo "$AUTH_KEY=$TOKEN"; } >"$NPMRC.tmp"
)
mv "$NPMRC.tmp" "$NPMRC"

bunx npm whoami >/dev/null || { echo "npm: the minted token doesn't sign in" >&2; exit 1; }
echo "npm: minted a stage-only token for ${PACKAGES[*]}, valid 90 days"
