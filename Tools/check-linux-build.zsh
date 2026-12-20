#!/bin/zsh
# Manual live Edge exercise. Requires a verified, trusted check-linux-web image.
set -euo pipefail
umask 077
setopt extendedglob
[[ $# == 5 && $2 == edge-[0-9]##T[0-9]##Z-[0-9]## ]] || {
  print -u2 'Usage: check-linux-build.zsh directory web-image-stem zig Image CA-bundle'
  exit 2
}
tools=${0:A:h}
d=${1:A}
base=$2
zig=${3:A}
kernel=${4:A}
ca=${5:A}
cd "$d"
tag="build-$(date -u +%Y%m%dT%H%M%SZ)-$$"
print "Receipts in $d/$tag.*"
grep -qx 'XMIND GUEST PASS' "$base.receipts"
grep -q '^EDGE PASS ' "$base.result"
awk -v image="$base.cpio" '$2==image{print; found=1}END{if(!found)exit 1}' "$base.inputs" | shasum -a256 -c -
print "ee66670649107e2efe319a436c9b9caf84b093d471f73577d54292e5c081b80b  $kernel" | shasum -a256 -c -
[[ ${ca:t} == cacert.pem ]]
# The expected Makefile and oracle are specific to this benchmark revision.
(cd vue-benchmark; shasum -a256 -c - <<'SHA'
536dafe5b593a555ea9f45af6f65412a815ddbc308ef9d404b3f340aab1c0fc6  intervals.mk
e6724b578a42a1a6776bb2e464db6befb5e99db3e27b91f994f42daa9ad68c00  intervals.cpp
262cc1a11815c2bf9986c612abff61999cf7dcc5465ab2beed5cdac85f267974  intervals.hpp
ffe1195bb9d09a29f825e0b70776f5bb62deebf85d81b8c91c9db25bbfce6fd3  intervals_test.cpp
SHA
)
"$zig" c++ -target aarch64-linux-musl -static -Os -s "$tools/linux-contract-init.cpp" -o "$tag.init"
swiftc "$tools/linux-contract-vm.swift" -o "$tag.vm"
print '<plist version="1.0"><dict><key>com.apple.security.virtualization</key><true/></dict></plist>' >"$tag.plist"
codesign --force --sign - --entitlements "$tag.plist" "$tag.vm"
export COPYFILE_DISABLE=1
tar --format=newc -cf "$tag.add" -s ",^$tag.init$,init," "$tag.init" \
  -C "$tools" linux-web-guest.mjs linux-web-channel.mjs linux-build-guest.mjs \
  -C "$d/vue-benchmark" intervals.cpp intervals.hpp intervals_test.cpp intervals.mk -C "${ca:h}" cacert.pem
cat "$base.cpio" "$tag.add" >"$tag.cpio"
while read -r name relative digest;do
  pkg=${relative:t}
  if [[ ! -f $pkg ]];then
    curl -fsSL --max-time 90 "https://deb.debian.org/debian/$relative" -o "$tag.tmp"
    print "$digest  $tag.tmp" | shasum -a256 -c -
    mv "$tag.tmp" "$pkg"
  fi
  print "$digest  $pkg" | shasum -a256 -c -
  ar -p "$pkg" data.tar.xz | tar --format=newc -cf - --exclude './usr/share/*' @- >>"$tag.cpio"
done <"$tools/linux-build-packages.txt"
shasum -a256 "$tag.cpio" "$tag.vm" "$ca" "$tools"/linux-{build-host,web-channel}.mjs >"$tag.inputs"
node "$tools/linux-build-host.mjs" "$d/$tag.vm" "$kernel" "$d/$tag.cpio" 2>"$tag.console" | tee "$tag.host"
tr -d '\r' <"$tag.console" | grep -E '^(XMIND |BASELINE |INDEPENDENT |Reviewed Makefile)' | tee "$tag.receipts"
! grep -q 'Initramfs unpacking failed' "$tag.console" || exit 1
grep -qx 'XMIND GUEST PASS' "$tag.receipts"
grep -qx 'INDEPENDENT seven CLI checks passed' "$tag.receipts"
shasum -a256 -c "$tag.inputs"
