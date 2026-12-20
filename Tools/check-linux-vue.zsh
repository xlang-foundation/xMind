#!/bin/zsh
# Offline Vue build using the production POSIX command path. Use a trusted
# directory from check-linux-web and its corresponding Ninja build.
set -euo pipefail
setopt extendedglob
umask 077
[[ $# == 4 && $2 == edge-[0-9]##T[0-9]##Z-[0-9]## ]] || {
  print -u2 'Usage: check-linux-vue.zsh directory edge-stem zig Image'
  exit 2
}
tools=${0:A:h}
d=${1:A}
base=$2
zig=${3:A}
image=${4:A}
cd "$d"
tag=vue-$(date -u +%Y%m%dT%H%M%SZ)-$$
print "Evidence in $d/$tag.*"
grep -qx 'XMIND GUEST PASS' "$base.receipts"
awk -v img="$base.cpio" '$2==img{print; found=1}END{if(!found)exit 1}' "$base.inputs" | shasum -a256 -c -
print "ee66670649107e2efe319a436c9b9caf84b093d471f73577d54292e5c081b80b  $image" | shasum -a256 -c -
ninja -f linux-journal.ninja -j 2 linux-vue-command
"$zig" c++ -target aarch64-linux-musl -static -Os -s "$tools/linux-contract-init.cpp" -o "$tag.init"
swiftc "$tools/linux-contract-vm.swift" -o "$tag.vm"
print '<plist version="1.0"><dict><key>com.apple.security.virtualization</key><true/></dict></plist>' >"$tag.plist"
codesign --force --sign - --entitlements "$tag.plist" "$tag.vm"
export COPYFILE_DISABLE=1
tar --format=newc -cf "$tag.add" --no-recursion -s ',^\.$,tmp,' -s ",^$tag.init$,init," \
  -s ',^linux-vue-command$,vue-command,' . "$tag.init" linux-vue-command \
  -C "$tools" linux-vue-guest.mjs linux-vue-npm.txt linux-vue-report.mjs
cat "$base.cpio" "$tag.add" >"$tag.cpio"
while read -r name rel hash;do
  pkg=${rel:t}
  if [[ ! -f $pkg ]];then
    curl -fsSL --max-time 90 "https://deb.debian.org/debian/$rel" -o "$tag.tmp"
    print "$hash  $tag.tmp"|shasum -a256 -c -
    mv "$tag.tmp" "$pkg"
  fi
  print "$hash  $pkg"|shasum -a256 -c -
  case $name in
    git) member=./usr/bin/git; target=git ;;
    busybox-static) member=./bin/busybox; target=busybox ;;
    libpcre2-8-0) member=./usr/lib/aarch64-linux-gnu/libpcre2-8.so.0.11.2; target=lib/libpcre2-8.so.0 ;;
    *) exit 1 ;;
  esac
  ar -p "$pkg" data.tar.xz|tar -xOf - "$member" >"$tag.bin"
  chmod 755 "$tag.bin"
  tar --format=newc -cf - -s ",^$tag.bin$,$target," "$tag.bin" >>"$tag.cpio"
done <"$tools/linux-vue-packages.txt"
while read -r name ver digest;do
  file=${name:t}-$ver.tgz
  grep -Fq "sha512-$digest" vue-benchmark/pnpm-lock.yaml
  [[ -f vue-$file ]] || curl -fsSL --max-time 90 "https://registry.npmjs.org/$name/-/$file" -o "vue-$file"
  [[ $(openssl dgst -sha512 -binary "vue-$file"|openssl base64 -A) == "$digest" ]]
  tar --format=newc -cf - "vue-$file" >>"$tag.cpio"
done <"$tools/linux-vue-npm.txt"
(
  tar --format=newc -cf - --uid 0 --gid 0 --no-recursion -s ',^,tmp/,S' vue-benchmark
  cd vue-benchmark
  node "$tools/linux-vue-inputs.mjs" >"$d/$tag.files" 2>"$d/$tag.source"
  tar --format=newc -cf - --no-recursion --uid 0 --gid 0 -s ',^,tmp/vue-benchmark/,S' --null -T "$d/$tag.files"
  tar --format=newc -cf - -s ',^,tmp/vue-benchmark/,S' --exclude '*darwin-arm64*' \
    --exclude '.vite*' --exclude '.cache' --exclude '*.yaml' --exclude '.pnpm-workspace-state-v1.json' \
    node_modules packages/*/node_modules(N) packages-private/*/node_modules(N)
) >>"$tag.cpio"
shasum -a256 "$tag.cpio" "$tag.vm" "$image" linux-vue-command "$tools"/linux-vue-* "$tools/check-linux-vue.zsh" >"$tag.inputs"
"$d/$tag.vm" "$image" "$d/$tag.cpio" vue_build >"$tag.serial" 2>"$tag.err"
tr -d '\r' <"$tag.serial" | sed $'s/^\033\\[?25h//' | grep -E '^(XMIND |VUE |Approved node)' | tee "$tag.receipts"
! grep -q 'Initramfs unpacking failed' "$tag.serial" || exit 1
grep -qx 'Approved node scripts/build.js' "$tag.receipts"
grep -qx 'VUE REBUILD 62 identical JS files' "$tag.receipts"
grep -q '^VUE PASS ' "$tag.receipts"
grep -qx 'XMIND GUEST PASS' "$tag.receipts"
for phase in source emit bundle built-consumer type-tests; do
  grep -Fxq "VUE TYPES $phase passed" "$tag.receipts"
done
(
  cd vue-benchmark
  export CI=1 NO_COLOR=1
  node "$tools/linux-vue-inputs.mjs" >/dev/null 2>"$d/$tag.mac-source"
  cmp "$d/$tag.source" "$d/$tag.mac-source"
  node node_modules/typescript/bin/tsc --noEmit --tsBuildInfoFile "$d/$tag.mac.tsbuildinfo"
  node node_modules/typescript/bin/tsc -p packages-private/dts-test/tsconfig.test.json
  node node_modules/vitest/vitest.mjs run packages/ --project 'unit*' --maxWorkers=2 \
    --reporter=dot --reporter=json --outputFile.json="$d/$tag.mac.json" >"$d/$tag.mac.log" 2>&1
  node "$tools/linux-vue-report.mjs" "$PWD" "$d/$tag.mac.json" | tee "$d/$tag.mac-inventory"
  grep '^VUE INVENTORY ' "$d/$tag.receipts" | cmp - <(cat "$d/$tag.mac-inventory" "$d/$tag.mac-inventory")
  node node_modules/vitest/vitest.mjs run packages/reactivity/__tests__/gc.spec.ts \
    --config vitest.reactivity-gc.config.ts --reporter=json --outputFile="$d/$tag.mac-gc.json" >"$d/$tag.mac-gc.log" 2>&1
  node -e 'const r=require(process.argv[1]); if(!r.success||r.numPassedTests!==4)process.exit(1)' "$d/$tag.mac-gc.json"
  node "$tools/linux-vue-inputs.mjs" >/dev/null 2>"$d/$tag.final-source"
  cmp "$d/$tag.source" "$d/$tag.final-source"
)
shasum -a256 -c "$tag.inputs"
print 'Verified matching Mac and Linux Vue test results'
