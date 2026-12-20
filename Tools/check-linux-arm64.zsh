#!/bin/zsh
# Run SDK-independent Linux contracts on an Apple Silicon Mac. The caller
# supplies an existing output directory, the Zig executable and kernel Image.
set -euo pipefail
umask 077
[[ ( $# == 3 || ( $# == 4 && ( $4 == --mcp || $4 == --emulate-x64 ) ) ) && -d $1 && -x $2 && -f $3 && $(uname -sm) == 'Darwin arm64' ]] || {
  print -u2 'Usage: check-linux-arm64.zsh existing-output-dir zig-path Image [--mcp|--emulate-x64]'
  exit 2
}
out=${1:A}
zig=${2:A}
image=${3:A}
cd "${0:A:h:h}"
[[ $(shasum -a256 "$image" | cut -d' ' -f1) == ee66670649107e2efe319a436c9b9caf84b093d471f73577d54292e5c081b80b ]]
tag="guest-$(date -u +%Y%m%dT%H%M%SZ)-$$"
base="$out/$tag"
print "Evidence in $base.*"
inventory(){
  git ls-files -z Native | xargs -0 shasum -a256
  shasum -a256 Tools/{linux-contract-init.cpp,linux-contract-vm.swift,check-linux-arm64.zsh,linux-mcp-peer.zsh,linux-editor-x64.inputs} "$zig" "$image"
}
inventory >"$base.inputs"
target=aarch64-linux-musl
init_flags=()
if [[ ${4:-} == --emulate-x64 ]];then
  target=x86_64-linux-musl
  init_flags=(-DXMIND_TEST_QEMU_X64)
  read -r hash url < <(grep '/qemu-user-static_.*_arm64.deb$' Tools/linux-editor-x64.inputs)
  print -r -- "$hash  $out/${url:t}" | shasum -a256 -c -
  ar -p "$out/${url:t}" data.tar.xz | tar -xOf - ./usr/bin/qemu-x86_64-static >"$base.qemu"
  chmod 700 "$base.qemu"
fi
flags=(-target "$target" -std=c++20 -static -O1 -s -Werror=multichar -fexperimental-library
       -I Native/include -I Native/third_party -I Native/third_party/cpp-httplib -I Native/third_party/yaml-cpp/include)
cases=(json_schema foreground_guard requested_source cli_plan_review model_stream anthropic_stream gemini_stream responses mcp_wire)
compile_case(){
  local name=$1
  shift
  print "Building $name"
  "$zig" c++ "${flags[@]}" "Native/tests/${name}_contract.cpp" "$@" -o "$base.$name"
  if [[ $target == x86_64-linux-musl ]];then
    file "$base.$name" | grep -F 'ELF 64-bit LSB executable, x86-64'
  fi
}
"$zig" c++ -target aarch64-linux-musl "${init_flags[@]}" -static -Os -s Tools/linux-contract-init.cpp -o "$base.init"
compile_case json_schema -I Native/third_party/jsoncons/include Native/src/{json_schema,mcp_wire}.cpp
compile_case foreground_guard
compile_case requested_source
compile_case cli_plan_review
compile_case model_stream Native/src/model_stream.cpp
compile_case anthropic_stream Native/src/{anthropic,model}_stream.cpp
compile_case gemini_stream Native/src/{gemini,model}_stream.cpp
compile_case responses Native/src/{responses_stream,responses_request,model_request,model_stream}.cpp
compile_case mcp_wire Native/src/mcp_{wire,requests,handshake,subscriptions,http_metadata,http_stream,tool_codec}.cpp
if [[ ${4:-} == --mcp ]]; then
  source Tools/linux-mcp-peer.zsh
  prepare_mcp_peer
  cases+=(mcp_client)
fi
swiftc Tools/linux-contract-vm.swift -o "$base.vm"
print '<plist version="1.0"><dict><key>com.apple.security.virtualization</key><true/></dict></plist>' >"$base.plist"
codesign --force --sign - --entitlements "$base.plist" "$base.vm"
members=("$tag.init")
if [[ $target == x86_64-linux-musl ]];then members+=("$tag.qemu");fi
for name in "${cases[@]}";do members+=("$tag.$name");done
if [[ ${4:-} == --mcp ]]; then
  archive_mcp_peer
else
  (cd "$out";tar --format=newc -cf "$tag.cpio" -s ",^$tag\\.,," "${members[@]}")
fi
shasum -a256 "$base.vm" "$base.cpio" >"$base.boot"
inventory | cmp - "$base.inputs"
"$base.vm" "$image" "$base.cpio" "${cases[@]}" >"$base.serial" 2>"$base.err"
if grep -q "Initramfs unpacking failed" "$base.serial"; then
  print -u2 "Linux guest failed to unpack the test image"
  exit 1
fi
tr -d '\r' <"$base.serial" | grep '^XMIND ' | tee "$base.receipts"
{
  print 'XMIND KERNEL Linux 6.12.115-0-virt aarch64'
  for name in "${cases[@]}"; do
    print "XMIND START /$name"
    print "XMIND WAIT /$name status=0"
  done
  print 'XMIND GUEST PASS'
} | cmp - "$base.receipts"
shasum -c "$base.boot"
inventory | cmp - "$base.inputs"
