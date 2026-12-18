# Native build and task retirement on macOS

Tested on macOS 26.7.3 arm64 in the existing isolated Ninja build based on
d52169c4. The build uses the local xlang3 runtime from
`cantorai-macos-arm64-fixed-20261125/bin` and its Python 3.14 library.
The logs below are local to `.agentflow/macos-web-capability`.

## Failed attempts and changes

- The default build compiled the private Windows worker entry point on macOS
  (`all347.log`). A keep-going build also found the authoring contract linking
  the Windows runtime (`all347b.log`). Guard the entry point consistently with
  its caller and link shared configuration code directly. The default build
  then succeeded (`all348.log`). The authoring and SQLite configuration tests
  both passed. The private process worker still requires Windows.
- The first full run passed 55 of 57 (`suite348.log`). A completed root task
  retained its callback owner. Moving a std::function can leave the source
  populated. Swapping with an empty function releases ownership on dispatch,
  withdrawal and shutdown. The executor contract passed 20 consecutive runs
  (`root349-tests.log`).
- The persistence test expected a rejection that never occurred. The isolated
  source lacked the local startup check for empty xlang3 import roots and
  the test's improved diagnostic. The second run included both existing local
  files. They remain separate working tree changes. Their SHA-256 values are

      884cb192fa88de096886486dd9d0ff7b9c92314e88f69878013919415a0f9365  Native/src/persistence_service.cpp
      39fa3893976dd6a0e5e6ca3632b3c2ffbc021b667a4442e8e4188004a80a8cfa  Native/tests/persistence_service_contract.cpp

## Reproduction

From the configured source mirror, with the two persistence files above,
use a temporary credential file to avoid interactive Keychain access.

```sh
set -eu
umask 077
key=$(mktemp "$PWD/build/contract-key.XXXXXX")
trap 'unlink "$key"' EXIT
openssl rand 64 >"$key"
export XMIND_CREDENTIAL_KEY_FILE="$key"
unset XMIND_AUTH_TOKEN XMIND_API_KEY
cmake --build build -j4
ctest --test-dir build -R native_root_work_executor_contract --repeat until-fail:20 --output-on-failure
ctest --test-dir build --output-on-failure
```

The rebuild succeeded with duplicate library warnings (`all349.log`).
All 57 registered tests passed in 91.41 seconds (`suite349.log`).
The candidate xmind SHA-256 was
`1309f7f30c39b6e3f4fbae9a7c08b7bdfe668b63d0e44ffc084730102f9d80ad`.
This run covers the Mac candidate only. The live server was left running
its prior build. Edge, Linux and Windows qualification remain open.
