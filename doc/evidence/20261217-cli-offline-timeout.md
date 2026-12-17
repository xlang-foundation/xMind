# Recovering a timed-out retry in the reference host

The first unit test failed because the saved request omitted response_body.
The CLI had already delivered the field. The Node store now restores it
from the validated terminal event alongside timeout kind, output presence,
response format and timer values. The store can read existing diagnostic
journals without a migration or another model request.

## Controlled Mac check

The [application CLI contract](../../Native/tests/application_cli_contract.mjs)
used the native ARM64 executable with SHA-256
`f13740b36421da7587cab6bad0776a8709e836309a6fd6dc88af5e5d7fcae690`.
Run from xMind using the existing build and SDK.

```sh
set -e
root="$PWD"
build="$root/.agentflow/macos-web-capability/.native-source-179/build/Native"
bin="$root/../out/artifacts/cantorai-macos-arm64-fixed-20261125/bin"
node --test Native/tests/application_session_usage.test.mjs
cd "$build"
node "$root/Native/tests/application_cli_contract.mjs" "$build/xmind" "$bin/modules" "$bin/lib/python3.14"
```

All seven usage tests passed. The CLI contract exited 0. The CLI binary,
host and client modules, contract inputs, schemas and Ajv files checked
before and after matched. The local log is cli-recovery-78.log.

The retryDiskTimeout fixture disconnected after event 4 following an
empty reply. The observer exited 5. After reopening the parent database,
the only resumed event page started after 4. Request two reported an
idle timeout while reading JSON response data. Output had started after
420 ms. The idle limit was 1,000 ms and the deadline was 30,000 ms.
The two finished intervals were 3,500 and 1,500 ms. The 1,490 ms timeout
measurement added no extra model time. Usage remained 24 input, 8 output,
12 cached and 32 total tokens.

The terminal failure returned 1. There was one submission, one retry,
one terminal event and zero tool or operation events. A further offline
reopen produced identical request history and no backend calls. Separate
outcomes checks confirmed that the host retains nonzero exits, reported
test failures, unresolved operations and failed browser checks.

This fixture exercises the CLI and parent store with a controlled peer.
It does not establish live provider behavior or execution on other systems.
