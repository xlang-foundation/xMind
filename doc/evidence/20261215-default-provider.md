# CantorServe defaults and profile persistence

## Behavior

For a new provider, Settings and the controller prefer an available CantorServe Chat Completions route. Windows advertises `cantorserve.chat`. The approved-edit POSIX web launch uses `https://serve.cantorai.com/v1` when the caller omits the provider base. It retains the stored `openai.compatible` identifier and publishes the provider name separately. A custom base keeps its own identity. The default does not enroll a model, choose a key, or override an active profile. A headless workspace alone does not enable inference.

The POSIX fixture uses a disposable key file to avoid interactive Keychain access. Linux requires OpenSSL Crypto and an absolute `XMIND_CREDENTIAL_KEY_FILE` pointing to a private 64-byte file owned by the current user with mode 0600. On macOS that setting selects file storage. Absent that setting the existing Keychain path remains available. Keep the key separate from the database. Do not change an existing profile's storage mode during an upgrade.

## Native check

From the repository root, set `build` to the existing configured CMake build and `program` to the absolute candidate path. Use an existing portable runtime, browser assets and benchmark workspace.

```sh
cmake --build "$build" --target agentflow_secret_contract
ctest --test-dir "$build" -R '^native_secret_protection_contract$' --no-tests=error --output-on-failure
script="$PWD/Tools/check-default-provider.mjs"
(cd "$build" && node "$script" "$program" "$build/Portable xMind" "$build/ui" "$build/vue-benchmark")
```

The [integration test](../../Tools/check-default-provider.mjs) launched three isolated instances sequentially. The first exposed one CantorServe route with no active profile. A synthetic key and model saved by CLI produced the expected storage marker with no plaintext key in the checked database or WAL. Reopening returned identical metadata. A separate override using fixture.invalid did not present as CantorServe. No provider call, workspace edit, or user credential was involved. The running user service was not replaced.

The initial Mac credential test failed twice. The second run isolated the failure to a one-byte change in the encryption half of the key. The old file format authenticated the ciphertext with only the signing half. The v2 tag additionally binds the encryption half before decryption. Existing v1 data remains readable with the prior algorithm and is not automatically rewritten. A synthetic v1 record generated with the old implementation passed the compatibility check. Both key changes, malformed file length, insufficiently restricted permissions, altered ciphertext and wrong context were rejected in the new test.

The incremental candidate SHA-256 was `ae8d9760f04bbed161dca3cba48b161671f5d37a47fa43d690c0343fb060dacf`. The integration inventory matched before and after at `cd7e3d8774d5b96eac8783927e566096c43a507b53e8f2bb9c7ee598f1d6f0cd`. This binary included existing worktree changes and reused compiled objects. Compilation produced warnings.

## Independent scope

The staged tree before adding this evidence was `37a8a0c5e4ff51e96351a72ccde047d6871ae27a`. A temporary export configured with the existing xlang3 SDK passed the Mac credential CTest and syntax checks of server_main, posix_agent, posix_provider_setup and posix_validation. The OpenSSL implementation also passed the credential contract compiled separately on macOS with `XMIND_OPENSSL_SECRETS`. This is not Linux execution.

Using the [staged view procedure](20261215-view-inventory.md), 621 extension tests and 215 browser controller tests passed with no skips. New cases cover both route identifiers, disabled discovery, saved and explicit selection, and preserving an in-progress choice across refresh. The staged assets and dependency hash stayed `04320ea7995c14f4f878bcde1e12ffd05e95b6840bbd6ba6ba45ea0ab6e4cae0`. Native Windows and Linux, hosted jobs, a complete clean native link and rendered acceptance of this candidate remain open.
