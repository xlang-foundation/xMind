#!/bin/zsh
# Compile the xlang3 database stack and run unmodified xMind contracts
# inside a local diskless VM. Use a trusted existing validation directory.
set -euo pipefail
umask 077
[[ $# == 5 && -d $1 && -x $2 && -f $3 && -d $4/sdk && -d $5/Native && $(uname -sm) == 'Darwin arm64' ]] || {
  print -u2 'Usage: check-linux-journal.zsh output-dir zig Image xlang3-source xMind-source'
  exit 2
}
tools=${0:A:h}
out=${1:A}
zig=$2
image=${3:A}
xlang=$4
app=$5
[[ $zig == /* && $xlang == /* && $app == /* ]]
cd "$out"
tag="journal-$(date -u +%Y%m%dT%H%M%SZ)-$$"
print "Evidence in $out/$tag.*"
print "ee66670649107e2efe319a436c9b9caf84b093d471f73577d54292e5c081b80b  $image" | shasum -a256 -c -
shasum -a256 -c - <<'HASHES'
01f4330719fd4f65580e16ea5a0527f372fca750e8f588d26deaf09f2d3b1cf4  libc6_2.36-9+deb12u14_arm64.deb
8ff6335f76752ef8659762435d0d88129ef0090a587520853238809bd10ef392  libffi-dev_3.4.4-1_arm64.deb
80b5c36177dc0e29d531c7eddbed3cc7355cb490e49f8cfa5959572d161f27b3  libffi8_3.4.4-1_arm64.deb
c6941a83bebd83d2a1cd2db56418062d8f48b3200786aacafa194b75a93a3702  libssl-dev_3.0.20-1~deb12u2_arm64.deb
a256e03cc3abd7243ac5c6ee91a9deb56478221ef0d3c2b0748551e13140c0bf  libssl3_3.0.20-1~deb12u2_arm64.deb
b64c072a4cf1a5bbf2e7ced12564c73ce4ba6810c7e1de4c861c46c7d5eae6b0  libcurl4-openssl-dev_7.88.1-10+deb12u15_arm64.deb
eb9c23a331c876ff7eeb7fd08b5c215da294bc18dc3a066d526254357f0f6942  node-v26.12.0-linux-arm64
HASHES
# Refuse to replace different files when reusing the build directory.
extract_member(){
  ar -p "$1" data.tar.xz | tar -xOf - "$2" >"$tag.tmp"
  if [[ -e $3 || -L $3 ]]; then
    [[ -f $3 && ! -L $3 ]]
    cmp "$tag.tmp" "$3"
    rm "$tag.tmp"
  else
    mv "$tag.tmp" "$3"
  fi
}
for h in ffi.h ffitarget.h; do
  extract_member libffi-dev_3.4.4-1_arm64.deb "./usr/include/aarch64-linux-gnu/$h" "$h"
done
extract_member libffi8_3.4.4-1_arm64.deb ./usr/lib/aarch64-linux-gnu/libffi.so.8.1.2 libffi.so.8
extract_member libssl3_3.0.20-1~deb12u2_arm64.deb ./usr/lib/aarch64-linux-gnu/libcrypto.so.3 libcrypto.so.3
[[ ! -L openssl ]]
if [[ ! -d openssl ]]; then
  ar -p libssl-dev_3.0.20-1~deb12u2_arm64.deb data.tar.xz | tar --strip-components 3 -xf - './usr/include/openssl/*.h'
fi
extract_member libssl-dev_3.0.20-1~deb12u2_arm64.deb ./usr/include/aarch64-linux-gnu/openssl/configuration.h openssl/configuration.h
extract_member libssl-dev_3.0.20-1~deb12u2_arm64.deb ./usr/include/aarch64-linux-gnu/openssl/opensslconf.h openssl/opensslconf.h
[[ ! -L curl ]]
if [[ ! -d curl ]]; then
  ar -p libcurl4-openssl-dev_7.88.1-10+deb12u15_arm64.deb data.tar.xz | tar --strip-components 4 -xf - './usr/include/aarch64-linux-gnu/curl/*.h'
fi
extra=()
while read -r sha package member soname;do
  print "$sha  ${package:t}" | shasum -a256 -c -
  extract_member "${package:t}" "$member" "$soname"
  extra+=("$soname")
done <"$tools/linux-journal-libraries.txt"
inventory(){
  shasum -a256 "$tools"/check-edge-usage{,.test}.mjs
  (cd "$app"; find Native -type f ! -name .DS_Store -print0 | LC_ALL=C sort -z | xargs -0 shasum -a256)
  (cd "$xlang"; git ls-files -z src modules/{sqlite,ctypes} sdk third_party/{bzip2,zlib,sqlite,nlohmann_json} CMakeLists.txt | xargs -0 shasum -a256)
  shasum -a256 "$tools"/{linux-contract-init.cpp,linux-contract-vm.swift,linux-journal-build.mjs,check-linux-journal.zsh} "$zig" "$image" "$tools/linux-journal-libraries.txt" node-v26.12.0-linux-arm64 "${extra[@]}" ffi.h ffitarget.h openssl/*.h curl/*.h libffi.so.8 libcrypto.so.3
}
inventory >"$tag.inputs"
node "$tools/linux-journal-build.mjs" "$xlang" "$zig" "$app"
ninja -f linux-journal.ninja -j 4
"$zig" c++ -target aarch64-linux-musl -static -Os -s "$tools/linux-contract-init.cpp" -o "$tag.init"
swiftc "$tools/linux-contract-vm.swift" -o "$tag.vm"
print '<plist version="1.0"><dict><key>com.apple.security.virtualization</key><true/></dict></plist>' >"$tag.plist"
codesign --force --sign - --entitlements "$tag.plist" "$tag.vm"
cases=(sqlite repository persistence_service session_inbox permission_waiter browser_session mcp_dispatch http_cli usage_ledger)
libs=(libffi.so.8 libcrypto.so.3 libxlang3_runtime.so "${extra[@]}")
for lib in ld-linux-aarch64.so.1 libc.so.6 libm.so.6 libdl.so.2 libpthread.so.0 librt.so.1 libresolv.so.2; do
  extract_member libc6_2.36-9+deb12u14_arm64.deb "./lib/aarch64-linux-gnu/$lib" "$tag.$lib"
  chmod 700 "$tag.$lib"
  libs+=("$tag.$lib")
done
cp "$app/Native/tests/posix_mcp_dispatch_peer.mjs" "$tag.dispatch.mjs"
scripts=(http_cli_contract cli_chat_queue cli_usage_presentation)
entries=()
for name in "${scripts[@]}";do
  cp "$app/Native/tests/$name.mjs" "linux-$name.mjs"
  entries+=("linux-$name.mjs")
done
for name in check-edge-usage check-edge-usage.test;do
  cp "$tools/$name.mjs" "linux-$name.mjs"
  scripts+=("$name")
  entries+=("linux-$name.mjs")
done
# Archive explicit files only. No host environment, database or mount.
tar --format=newc -cf "$tag.cpio" --no-recursion -s ',^\.$,lib,' \
  -s ",^lib,lib/lib," -s ",^$tag\\.dispatch.mjs$,dispatch.mjs," -s ",^node-v26.*$,node," \
  -s ",^$tag\\.init$,init," -s ",^$tag\\.,lib/," -s ',^linux-,,' \
  . "${libs[@]}" xlang_sqlite3.x3pkg.so "$tag.init" node-v26.12.0-linux-arm64 "$tag.dispatch.mjs" linux-sqlite linux-repository linux-persistence_service linux-session_inbox linux-permission_waiter linux-browser_session linux-mcp_dispatch linux-xmind_server linux-xmind_cli "${entries[@]}"
{
  print lib
  for lib in "${libs[@]}";do print "lib/${lib#$tag.}";done
  print xlang_sqlite3.x3pkg.so
  print init
  print node
  print dispatch.mjs
  print -l sqlite repository persistence_service session_inbox permission_waiter browser_session mcp_dispatch xmind_server xmind_cli
  for name in "${scripts[@]}";do print "$name.mjs";done
} | cmp - <(tar -tf "$tag.cpio")
shasum -a256 "$tag.vm" "$tag.cpio" >"$tag.boot"
inventory | cmp - "$tag.inputs"
"$out/$tag.vm" "$image" "$out/$tag.cpio" "${cases[@]}" >"$tag.serial" 2>"$tag.err"
if grep -q 'Initramfs unpacking failed' "$tag.serial";then print -u2 'Linux guest failed to unpack the journal test image'; exit 1;fi
tr -d '\r' <"$tag.serial" | grep '^XMIND ' | tee "$tag.receipts"
{
  print 'XMIND KERNEL Linux 6.12.115-0-virt aarch64'
  for name in "${cases[@]}"; do
    print "XMIND START /$name"
    print "XMIND WAIT /$name status=0"
  done
  print 'XMIND GUEST PASS'
} | cmp - "$tag.receipts"
shasum -c "$tag.boot"
inventory | cmp - "$tag.inputs"
