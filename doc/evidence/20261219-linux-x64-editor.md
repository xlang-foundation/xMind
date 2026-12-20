# Linux x64 package and C++ checks from Apple Silicon

The [0.1.148 packages](20261219-packaged-discovery.md) were exercised on
Linux 6.12.115-0-virt in diskless ARM64 guests on this Mac. ARM64 runs
directly in the VM. For x64, QEMU user mode translates the x86-64 process
inside the same kind of ARM64 guest. The Linux kernel stays ARM64.
No changes to the Mac's Rosetta installation were needed.

| Check | ARM64 | Emulated x64 |
| --- | --- | --- |
| Linux VSIX target and digest | Verified | Verified |
| Node 26.12.0 architecture | linux arm64 | linux x64 |
| Packaged editor host, profile and renderer | 533 passed | 533 passed |
| SDK-independent C++ contracts | 6 passed | 6 passed |

Both editor runs had zero failures, skips, cancellations or todos. After
stripping ANSI formatting and trailing durations from the ✔ lines, each
ordered array contained 533 distinct entries. The SHA-256 of each array
serialized with JSON.stringify was
`4ff9b669c577e3a10ccfd4d344822b25384fdf38231aae7de5ea41b8a8eb8ec5`.
The C++ tests covered JSON schema validation, foreground process control,
requested source tracking, CLI plan review, model streaming and MCP wire
handling. Each x64 contract was checked for an x86-64 ELF header before
running. Both guests returned six zero exit statuses and the pass marker.

## Reproduce

Use a trusted existing validation directory, the [verified kernel and Zig](20261219-linux-arm64-guest.md),
a successful check-linux-journal image stem and locked editor dependencies.
Set arm_vsix and x64_vsix to absolute paths for the corresponding builds.
For newly built archives substitute the SHA-256 values reported at build
time. The [input list](../../Tools/linux-editor-x64.inputs) pins Node,
QEMU and Debian libraries. Download them once into the same validation
directory under their URL basenames. The guest does not download anything.

```zsh
set -e
while read -r sum url; do
  file="$d/${url:t}"
  if [[ ! -e $file ]]; then curl -fsSL -o "$file" "$url"; fi
  print -r -- "$sum  $file" | shasum -a256 -c -
done <Tools/linux-editor-x64.inputs

zsh Tools/check-linux-editor.zsh "$d" "$journal_stem" "$kernel" "$arm_vsix" \
  0ebdb4cadb956ab1dcd609a6985c9fa7462b3c40d89b0e8f364c72c66685b2b2
zsh Tools/check-linux-editor.zsh "$d" "$journal_stem" "$kernel" "$x64_vsix" \
  acc9af552392556c33c8b19a94f5b3fd02698f608caefba477256d79912c4aab --emulate-x64
zsh Tools/check-linux-arm64.zsh "$d" "$zig" "$kernel"
zsh Tools/check-linux-arm64.zsh "$d" "$zig" "$kernel" --emulate-x64
```

The editor test VM allows 480 seconds for emulation. The per-test
checks are unchanged. Node reported 6.596 seconds on ARM64 and 94.014
seconds under translation. These figures are not production latency
benchmarks.

| Local guest archive | SHA-256 |
| --- | --- |
| editor-linux-20261220T062543Z-2805 | d297c59b1aebfe6844b14e63c0162a5a33d3826f48a1bc433222d2209b34608e |
| editor-linux-20261220T062354Z-255 | f60b0a4f38b88431831202eb958c2625a2e531b405d770e0ea7e29d04b872031 |
| guest-20261220T062528Z-2702 | fdcf93c7d0a7bc67040a6d73679b89e39367de2a799ad4027e4da70ac88c1482 |
| guest-20261220T062453Z-995 | 5e2d97f2754f2ddba80db9f4d8e80e6aa2719f0845b791e4237ea5b33176facc |

## Mac comparison and limitations

All six C++ checks passed on macOS. The foreground guard is a standalone
test in this configuration. Run it alongside the five registered checks.

```sh
ctest --test-dir "$build" -R '^(native_(requested_source|json_schema|cli_plan_review|mcp_wire)|model_stream_protocol)_contract$' --output-on-failure
clang++ -std=c++20 -O1 -I Native/include -I Native/third_party Native/tests/foreground_guard_contract.cpp -o "$d/foreground947"
"$d/foreground947"
```

In Edge, Mac Vue session 765b5669 read the root tsconfig.json and sent
one request to the saved CantorServe model gpt-oss-120b-4080x2 under
Default permissions. Run 29db9838 returned HTTP 503 after 30,101 ms.
There were zero operations and the tracked Vue diff digest was unchanged.
The reason for provider unavailability remains unknown.

The Linux package tests use simulated VS Code APIs and jsdom. Native
x64 hardware, a graphical Linux editor, the full x64 backend with its
SDK, Intel macOS and live model recovery remain separate checks.
