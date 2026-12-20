# Linux ARM64 persistence, HTTP and CLI verification

On December 19, 2026 a diskless Linux 6.12.115-0-virt guest on this
Apple Silicon Mac booted the same archive three times. Five executables
or test drivers returned zero on each boot. The guest had two CPUs,
1,280 MiB of RAM and only loopback networking. Its filesystem held
disposable fixtures. No host secrets, user database, benchmark checkout
or host directories were mounted. The HTTP driver generated its own
random local token.

| Driver | Evidence |
| --- | --- |
| sqlite | Embedded xlang3 loaded the ARM64 native SQLite module. Binary data, embedded NUL, rollback and thread ownership checks passed. |
| repository | SQLite-backed sessions, migrations, queue limits, cancellation and reopen checks passed. |
| persistence_service | Ownership, contention, concurrency and recovery checks passed. |
| mcp_dispatch | The actual stdio client, independent Node peer, repository, workspace and HTTP handler exercised 22 cases including interruption, schema changes and form input. |
| http_cli | Separate Linux xmind_server and xmind_cli processes shared sessions over authenticated HTTP, handled concurrent writes and preserved history after server restart. Unconfigured execution failed before admission. CLI queue and usage tests include synthetic responses. |

The MCP fixture now reads the pending form from the authenticated API
and posts the decision through the same route the browser uses.
Unauthenticated requests returned 401, wrong-run requests 404, a string
in place of a boolean 400 and duplicate answers 409. The invalid requests
left the form pending. Four valid decisions returned 200. Yes wrote one
marker. No, Decline and Cancel each left the marker unchanged. The peer
checked the original arguments, exact answers and continuation state.
The Mac ran the same test, then passed its 60-test native suite.

## Reproduce

Use a trusted existing build directory, Apple Silicon, Xcode command line
tools, Node, Ninja and Zig 0.15.2. Use absolute paths without whitespace.
Follow the [guest setup](20261219-linux-arm64-guest.md#reproduce) and
[stdio dependency instructions](20261219-linux-arm64-guest.md#live-mcp-subprocess-on-linux-and-macos)
including the first `--mcp` run to prepare the verified Linux kernel and
Node executable. Set `out`, `zig`, `image` and `xlang` to that directory,
Zig executable, uncompressed kernel and xlang3 checkout. This run used
xlang3 commit `6186ffa61203789ed8ff18669c81fff32125259c`.

From xMind's repository root, use the following commands to prepare
the remaining pinned packages and run the validation. Only use a cache
you control. An already populated cache works offline.

```zsh
set -eo pipefail
sources="$PWD/Tools/linux-journal-libraries.txt"
(
  cd "$out"
  fetch_debian_package(){
    [[ -f ${1:t} ]] || curl -fsSLO "https://deb.debian.org/debian/$1"
  }
  for package in libffi8 libffi-dev; do
    fetch_debian_package "pool/main/libf/libffi/${package}_3.4.4-1_arm64.deb"
  done
  fetch_debian_package pool/main/o/openssl/libssl-dev_3.0.20-1~deb12u2_arm64.deb
  fetch_debian_package pool/main/c/curl/libcurl4-openssl-dev_7.88.1-10+deb12u15_arm64.deb
  while read -r digest package member soname; do
    fetch_debian_package "$package"
  done <"$sources"
)
zsh Tools/check-linux-journal.zsh "$out" "$zig" "$image" "$xlang" "$PWD"
```

The runner checks package digests, inventories sources, builds the ARM64
binaries, checks the archive member list, then verifies the serial
receipts, binary hashes and unchanged inputs. To repeat, use the printed
absolute evidence prefix as `base` without the trailing dot and asterisk.

```zsh
(
  cd "$out"
  shasum -c "$base.boot"
  for i in 2 3; do
    "$base.vm" "$image" "$base.cpio" sqlite repository persistence_service mcp_dispatch http_cli >"$base.$i.serial" 2>"$base.$i.err"
    tr -d '\r' <"$base.$i.serial" | grep '^XMIND ' | cmp - "$base.receipts"
  done
  shasum -c "$base.boot"
)
```

## Build findings and limits

- An initial optimized interpreter loop spent over five minutes in
  LLVM optimization. The build was interrupted and that one translation
  unit compiled at O0. Other units use O1. This is a functional test build.
- The first boot aborted in locale cleanup during runtime initialization.
  Binding internal symbols locally in the shared objects fixed the crash.
  Native packages also had to move out of /lib, which xlang3 excludes
  from native package discovery. The first combined image exhausted
  initramfs space at 768 MiB. A later boot identified the missing resolver
  library. The final runner includes it and allocates more guest memory.
- The incremental source mirror included a pre-existing explicit import
  root check and diagnostic edits in the persistence test. A separate
  Linux run rebuilt the service and its test from commit 8dfd40aa and
  also passed the persistence contract. The full runs used the mirror.
- This exercises a Linux backend and CLI without a configured model.
  Live CantorServe and Edge on this Mac are separate evidence. Linux
  desktop browser use, a Linux model turn, the unified distribution,
  x86-64 Linux, performance and Windows releases remain unverified here.

| Artifact | SHA-256 |
| --- | --- |
| Guest archive | `d6db09bcbc05526c66ea9b8c8b6586d98246010e5d953ac43e4bf6e0227fbda1` |
| Guest driver | `9016a156f2678daff558fadfc8210b3d5b5078f24e2ed0ad75cbdf3e0ef7041d` |
| libxlang3_runtime.so | `044e7d2b760755e6bbaf8ae7e039aa921e1a94a8a6bb6b6cd6b3714d57a6ce38` |
| xmind_server | `f36c898a729c95393134eccdbfee936a251c638b3db2406c646e6b56de22a5c6` |
| xmind_cli | `ea0717ee17bc3147e4d50e18dbdc43e8c4902975df0ce362a6a643d73e08c055` |
