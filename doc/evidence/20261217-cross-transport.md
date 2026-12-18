# Cross-compilation of the first-output checks

On macOS arm64 at e455f639, Zig 0.15.2 compiled the [transport changes and
contract](20261217-first-output-transport.md). The compiler archive
zig-aarch64-macos-0.15.2.tar.xz matched the release index SHA-256
3cc2bab367e185cdfb27501c4b30b1b0653c28d9f73df8dc91488e66ece5fa6b.
The existing uncommitted CMake edits concerned other targets.

## Results and limits

- Windows GNU x64 produced a PE32+ console test executable, SHA-256
  f4788195e6de6cdaf108ff6c71d5bd6f803ce742e6a03a494e40d982f2be8f58.
  LLVM confirmed WinHttpSendRequest, WinHttpReceiveResponse,
  WinHttpQueryDataAvailable and WinHttpReadData imports. The binary
  contained the silent-headers and cancel-heartbeat routes and first-output
  assertions. The first link missed gemini_provider.cpp and directly
  included unused objects requiring context_digest. Including the provider
  sources and using archive extraction fixed the link.
- Linux GNU 2.35 produced four ELF64 objects each for x86-64 and AArch64.
  LLVM confirmed the architecture of the transport, provider, contract
  and POSIX agent. The first curl builds pulled in the Mac SDK stddef.h.
  Repeated both with a curl-only include path and checked dependency files.
  No other Mac SDK headers were used in the accepted builds.

No target OS ran here. This is neither a Windows MSVC release build nor
a linked Linux application. The native peer test, packaging and real
workflows still need target OS evidence. On Windows use the native CTest
target or run Node against Native/tests/chat_provider_peer.mjs with the
test executable as its argument.

## Repeat from xMind with zsh

Use an existing output area, a clean prefix for generated objects and an
include root containing only the curl headers (8.7.1 here). The first three
Windows objects were built separately. Use a static archive for the rest.

```sh
set -eu
flags=(-std=c++20 -fexperimental-library -INative/include -INative/third_party)
target=x86_64-windows-gnu
for f in Native/src/{winhttp_stream_transport,chat_provider}.cpp Native/tests/chat_provider_contract.cpp; do
  "$z" c++ -target "$target" "${flags[@]}" -c "$f" -o "$d/cross196-$target-${f:t:r}.o"
done
sources=($(awk '/^(add_library|target_sources)\(agentflow_(models|secrets|mcp_wire) (STATIC|PRIVATE) /{gsub(/\)/,"");for(i=3;i<=NF;i++)if($i~/\.cpp$/)print "Native/" $i}' Native/CMakeLists.txt))
for f in "${sources[@]}" Native/src/{gemini_provider,responses_context_transport}.cpp; do
  "$z" c++ -target "$target" "${flags[@]}" -g0 -c "$f" -o "$d/win196-${f:t:r}.o"
done
"$z" ar rcs "$d/win196.a" "$d"/win196-*.o
"$z" c++ -target "$target" -std=c++20 -fexperimental-library -g0 -o "$d/chat-provider196.exe" \
  "$d"/cross196-x86_64-windows-gnu-*.o "$d/win196.a" -lwinhttp -lcrypt32 -lbcrypt -lws2_32
llvm-readobj --coff-imports "$d/chat-provider196.exe"
for target in x86_64-linux-gnu.2.35 aarch64-linux-gnu.2.35; do
  for f in Native/src/{curl_provider_transport,chat_provider}.cpp Native/tests/chat_provider_contract.cpp Native/apps/posix_agent.cpp; do
    extra=()
    if [[ "$f" == Native/src/curl_provider_transport.cpp ]]; then extra=(-I"$curl_only"); fi
    base="$d/check-$target-${f:t:r}"
    "$z" c++ -target "$target" "${flags[@]}" "${extra[@]}" -MD -MF "$base.d" -c "$f" -o "$base.o"
    llvm-readobj --file-headers "$base.o"
  done
done
```
