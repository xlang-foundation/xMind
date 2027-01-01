#!/usr/bin/env bash
# Exercise the product binary without touching a pre-existing owner.
set -eu -o pipefail
umask 077
binary=$1
modules=$2
stdlib=$3
curl=$4
unset XMIND_AUTH_TOKEN XMIND_BACKEND_PORT
if initial=$("$binary" server-status) || [[ $initial != '{"state":"offline"}' ]]; then
    echo 'Existing or unavailable machine endpoint. Leaving it untouched.'
    exit 77
fi
root=$(mktemp -d /tmp/xmind-owner.XXXXXXXX)
pid=
shutdown() {
    if [[ -n $pid ]] && jobs -pr | grep -Fxq "$pid"; then
        kill -TERM "$pid"
        wait "$pid" || [[ $? == 143 ]]
    fi
    pid=
}
finish() {
    status=$?
    shutdown
    if [[ $status == 0 ]]; then
        rm -rf -- "$root"
    else
        echo "Preserved failing owner fixture in $root" >&2
        tail -n 12 "$root"/server.log >&2 || true
    fi
}
trap finish EXIT
mkdir "$root/one" "$root/two"
XMIND_AUTH_TOKEN=$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')
export XMIND_AUTH_TOKEN
start() {
    "$binary" serve --db "$root/store.sqlite" --port 0 --workspace "$root/one" \
        --modules "$modules" --stdlib "$stdlib" >"$root/server.log" 2>&1 &
    pid=$!
    for ((attempt=0;attempt<200;attempt++)); do
        jobs -pr | grep -Fxq "$pid" || return 1
        if current=$("$binary" server-status 2>/dev/null) &&
            [[ $current == *"\"process_id\":$pid,"* && $current == *'"state":"ready"'* ]]; then
            return 0
        fi
        sleep 0.1
    done
    return 1
}
start
first=$current
[[ -z $("$binary" serve --db "$root/unused.sqlite" --workspace "$root/two" --port 0 \
    --modules "$modules" --stdlib "$stdlib") ]]
[[ ! -e "$root/unused.sqlite" && $("$binary" server-status) == "$first" ]]
catalogue=$("$binary" workspaces)
[[ $catalogue == *"$root/one"* && $catalogue != *"$root/two"* ]]
port=$(sed -n 's|^xMind Server listening on http://127.0.0.1:\([0-9]*\)$|\1|p' "$root/server.log")
[[ $port =~ ^[1-9][0-9]*$ ]]
printf 'Authorization: Bearer %s\n' "$XMIND_AUTH_TOKEN" | \
    "$curl" -q --noproxy '*' --max-time 10 -fsS -H @- -H 'Content-Type: application/json' \
    --data '{"id":"ipc_fixture","title":"Cross-client fixture"}' \
    "http://127.0.0.1:$port/v1/sessions" >"$root/result"
[[ $("$binary" --workspace "$root/one" sessions --json) == *'"ipc_fixture"'* ]]
if "$binary" --workspace "$root/two" sessions --json >"$root/denied" 2>&1; then exit 1; fi
if XMIND_AUTH_TOKEN="wrong$XMIND_AUTH_TOKEN" "$binary" workspaces >"$root/bad-auth" 2>&1; then exit 1; fi
! grep -q ipc_fixture "$root/denied" "$root/bad-auth" || exit 1
shutdown
start
[[ $current != "$first" && $("$binary" sessions --json) == *'"ipc_fixture"'* ]]
echo "One owner, REST to native IPC, workspace and token isolation, restart and session restore passed"
