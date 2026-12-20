# Linux ARM64 contracts on an Apple Silicon Mac

On December 19, 2026 (local time), Apple Virtualization ran an isolated
Linux 6.12.115-0-virt aarch64 guest with two CPUs and 512 MiB. The
guest had a serial console and entropy device, no network, no shared
directories and no persistent disk. The initramfs contained only the
test launcher and five statically linked musl executables. Neither the
benchmark nor credentials were copied into it.

## Reproduce

Use an existing local validation directory as `out` and Zig 0.15.2 as
`zig`. Run from the repository root without other native test jobs.
The Apple Silicon driver uses Xcode command line tools and locally signs
the test executable with the virtualization entitlement. The following
extracts the compressed payload of this specific Alpine arm64 EFI image.
Verify both digests before boot. The runner checks the Image digest again.

```sh
curl -fsS https://dl-cdn.alpinelinux.org/alpine/v3.22/releases/aarch64/netboot-3.22.8/vmlinuz-virt -o "$out/vmlinuz-virt"
(
  set -e
  cd "$out"
  echo 'ebf299aa6829b15166008db24b076ac0a8b3e778c72ed66be488742aaf05d741  vmlinuz-virt' | shasum -a256 -c -
  perl -e 'seek(STDIN,52152,0) or die; read(STDIN,$data,9582781)==9582781 or die; print $data' < vmlinuz-virt > Image.gz
  gzip -dc Image.gz > Image
  echo 'ee66670649107e2efe319a436c9b9caf84b093d471f73577d54292e5c081b80b  Image' | shasum -a256 -c -
)
zsh Tools/check-linux-arm64.zsh "$out" "$zig" "$out/Image"
```

The runner records input hashes and the test image hash. Confirm each
ordered START and WAIT receipt and the final pass marker. A normally
stopped VM alone is insufficient. To check repeated cold boots without
rebuilding, set `base` to the printed path prefix without its trailing
dot and asterisk.

```sh
set -eo pipefail
for i in 2 3; do
  shasum -c "$base.boot"
  "$base.vm" "$out/Image" "$base.cpio" foreground_guard requested_source cli_plan_review model_stream mcp_wire >"$base.$i.serial" 2>"$base.$i.err"
  tr -d '\r' <"$base.$i.serial" | grep '^XMIND ' | cmp - "$base.receipts"
done
shasum -c "$base.inputs"
```

## Findings and scope

The original foreground guard test failed with “worker survived
disconnect”. A diagnostic build reported wait status 2 with WIFSIGNALED
true and signal 2. The process had exited on SIGINT. The old test
required SIGKILL without controlling its worker's inherited signal
disposition. The revised fixture establishes the worker signal disposition
and unblocks SIGINT before closing the inherited control socket. It now
requires a clean release, cooperative SIGINT and forced SIGKILL for an
unresponsive worker. An initial Mac compile rejected namespace qualifiers
on two signal macros. After correction the test passed on macOS with
ordinary and ignored parent SIGINT dispositions.

The first five-test guest run passed but warned that a multicharacter
literal in the MCP decoder converted to 48, the digit zero. The new Mac
wire test reproduced “Invalid MCP input request identity or shape”.
The corrected decoder accepts distinct IDs `0` and `confirm-10` and
rejects an embedded NUL. The guest build now treats multicharacter
literals as errors. The focused Mac wire test passed, then all 60 tests
in the incremental Mac native build passed in 37.32 seconds.

| Final Linux test | Observed on each of three boots |
| --- | --- |
| foreground_guard | Clean release and both signal paths passed |
| requested_source | Source selection and restriction assertions passed |
| cli_plan_review | Nested review and resume assertions passed |
| model_stream | Synthetic model protocol and stream checks passed |
| mcp_wire | Wire codec, input IDs and incremental JSON/SSE checks passed |

All 2,874 inventory entries matched after the third run. The guest
archive SHA-256 was `fff66ec3a44a1f28560b5a5cbd7e5beed513e50567cbdab01474fa37563de165`.
The ordered receipts SHA-256 was
`5bfa52351e58c1d6f282edcb82a2118e958854c82fa48ff58a92051f19e23d51`.
These tests do not cover the linked Linux backend, a live MCP peer,
a Linux desktop, x64 Linux or full release workflows.

The Mac runtime SHA-256 was
`4c638c1fdd2b556299a5d77b80528ee94d8e0aa651ee2f0460d32bd6c9238f75`.
After an idle restart, external Edge recovered the same xlang3 session
and matched its 78 turns, 193 requests and usage totals. The approved
source file still matched the saved preview.

A Windows x64 cross-build also linked the wire test. It was not run.
PE32+ executable SHA-256
`39d22eef4da0d184c6fc8e8634aa21b976f4fed4163022372c8b8d22fc48487e`.

```sh
"$zig" c++ -target x86_64-windows-gnu -std=c++20 -fexperimental-library -Werror=multichar -O1 -s \
  -I Native/include -I Native/third_party Native/tests/mcp_wire_contract.cpp \
  Native/src/mcp_{wire,requests,handshake,subscriptions,http_metadata,http_stream,tool_codec}.cpp \
  -o "$out/mcp_wire.exe"
```
