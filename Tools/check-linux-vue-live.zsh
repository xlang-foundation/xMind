#!/bin/zsh
# Manual Edge exercise on a trusted, verified check-linux-vue image.
set -euo pipefail
setopt extendedglob
umask 077
[[ ( $# == 5 || ( $# == 6 && ( $6 == --recovery || $6 == --mixed || $6 == --send || $6 == --receipt || $6 == --cleared || $6 == --cleared-retry || $6 == --cleared-discovery || $6 == --cleared-refetch || $6 == --timeout || $6 == --stall || $6 == --readonly || $6 == --stop-stall ) ) ) && $2 == vue-[0-9]##T[0-9]##Z-[0-9]## ]] || {
  print -u2 'Usage: check-linux-vue-live.zsh directory vue-stem zig Image CA-bundle [--recovery|--mixed|--send|--receipt|--cleared|--cleared-retry|--cleared-discovery|--cleared-refetch|--timeout|--stall|--readonly|--stop-stall]'
  exit 2
}
tools=${0:A:h}
d=${1:A}
base=$2
zig=${3:A}
image=${4:A}
ca=${5:A}
cd "$d"
tag=vue-live-$(date -u +%Y%m%dT%H%M%SZ)-$$
print "Evidence in $d/$tag.*"
[[ ${ca:t} == cacert.pem ]]
grep -qx 'XMIND GUEST PASS' "$base.receipts"
# Older verified images have one inventory. Current images also repeat Vitest.
count=$(grep -c '^VUE INVENTORY ' "$base.receipts")
[[ $count == 1 || $count == 2 ]]
grep '^VUE INVENTORY ' "$base.receipts" | uniq | cmp - "$base.mac-inventory"
awk -v img="$base.cpio" '$2==img{print; found=1}END{if(!found)exit 1}' "$base.inputs" | shasum -a256 -c -
print "ee66670649107e2efe319a436c9b9caf84b093d471f73577d54292e5c081b80b  $image" | shasum -a256 -c -
(cd vue-benchmark; node "$tools/linux-vue-inputs.mjs" >"$d/$tag.files" 2>"$d/$tag.source")
cmp "$tag.files" "$base.files"
cmp "$tag.source" "$base.source"
# Reuse the verified dependency image, but run the current native candidate.
binary=linux-xmind
if [[ ${6:-} == --timeout ]]; then
  binary=linux-xmind-timeout-peer
  print "TEST ONLY: injected read timeout peer"
fi
ninja -f linux-journal.ninja -j 2 "$binary"
candidate=$(shasum -a256 "$binary" | cut -d' ' -f1)
"$zig" c++ -target aarch64-linux-musl -static -Os -s "$tools/linux-contract-init.cpp" -o "$tag.init"
swiftc "$tools/linux-contract-vm.swift" -o "$tag.vm"
print '<plist version="1.0"><dict><key>com.apple.security.virtualization</key><true/></dict></plist>' >"$tag.plist"
codesign --force --sign - --entitlements "$tag.plist" "$tag.vm"
export COPYFILE_DISABLE=1
extra=()
relay=''
audit=''
if [[ ${6:-} == --recovery ]]; then
  relay=--recovery
  audit=RECOVERY
  extra=(check-vue-recovery.mjs check-edge-usage.mjs)
elif [[ ${6:-} == --mixed ]]; then
  relay=--recovery
  extra=(check-vue-mixed.mjs check-edge-usage.mjs)
  audit=MIXED
elif [[ ${6:-} == --send ]]; then
  extra=(check-vue-send.mjs)
  audit=SEND
elif [[ ${6:-} == --cleared* ]]; then
  extra=(check-vue-cleared.mjs check-edge-usage.mjs receipt-outage.mjs linux-receipt-fault.mjs)
  if [[ $6 == --cleared-retry ]]; then extra+=(check-restored-usage.mjs); fi
  audit=CLEARED
elif [[ ${6:-} == --receipt ]]; then
  extra=(check-vue-receipt.mjs linux-receipt-fault.mjs check-edge-usage.mjs)
  audit=RECEIPT
elif [[ ${6:-} == --readonly ]]; then
  extra=(check-vue-readonly.mjs check-default-provider.mjs check-edge-usage.mjs)
  audit=READONLY
elif [[ ${6:-} == --stop-stall ]]; then
  extra=(check-vue-stop-stall.mjs provider-stall.mjs check-edge-usage.mjs)
  audit=STOP-STALL
elif [[ ${6:-} == --timeout || ${6:-} == --stall ]]; then
  extra=(check-vue-timeout.mjs check-edge-usage.mjs)
  if [[ ${6:-} == --stall ]]; then extra+=(provider-stall.mjs); fi
  audit=TIMEOUT
fi
tar --format=newc -cf "$tag.add" -s ",^$tag.init$,init," -s ",^$tag.files$,vue-files," \
  -s ",^$binary$,xmind," "$tag.init" "$tag.files" "$binary" \
  -C "$tools" linux-{web-guest,web-channel,build-guest,vue-guest}.mjs "${extra[@]}" -C "${ca:h}" cacert.pem
if [[ ${6:-} == --cleared* ]]; then
  # This VM has no upstream relay. Trust only its own temporary test peer.
  trap 'rm -f "$tag.key" "$tag.crt"' EXIT
  "${OPENSSL:-openssl}" req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 1 \
    -subj /CN=127.0.0.1 -addext subjectAltName=IP:127.0.0.1 -keyout "$tag.key" -out "$tag.crt"
  tar --format=newc -cf - -s ",^$tag.key$,outage.key," -s ",^$tag.crt$,outage.crt," "$tag.key" "$tag.crt" >>"$tag.add"
  rm -f "$tag.key" "$tag.crt"
  trap - EXIT
  if [[ $6 == --cleared-discovery || $6 == --cleared-refetch ]]; then
    print -r -- "$6" >"$tag.slow"
    tar --format=newc -cf - -s ",^$tag.slow$,slow-catalogue," "$tag.slow" >>"$tag.add"
  fi
fi
# The reusable Vue image can predate the current renderer. Overlay the
# staged UI for every live exercise, including provider and restart tests.
for file in browser.js browser.css layout.js layout.css terminal.js;do
  cmp "ui/$file" "$tools/../views/browser/$file"
done
for file in client.js media/chat.js media/chat.css;do
  cmp "ui/${file:t}" "$tools/../extensions/vscode/$file"
done
node -e 'process.stdout.write(require(process.argv[1])())' "$tools/../extensions/vscode/scripts/review-asset.cjs" | cmp - ui/patch-review.js
node -e 'process.stdout.write(require(process.argv[1]).browserHtml())' "$tools/../views/browser/page.cjs" | cmp - ui/index.html
tar --format=newc -cf - --no-recursion ui/{browser,chat,layout,xterm}.css ui/{browser,chat,client,layout,marked,patch-review,purify,terminal,xterm-fit,xterm}.js ui/index.html >>"$tag.add"
cat "$base.cpio" "$tag.add" >"$tag.cpio"
shasum -a256 "$tag.cpio" "$tag.vm" "$ca" "$binary" "$tools"/linux-{build-host,web-channel}.mjs >"$tag.inputs"
node "$tools/linux-build-host.mjs" "$d/$tag.vm" "$image" "$d/$tag.cpio" vue_live "$relay" 2>"$tag.console" | tee "$tag.host"
# Vitest restores the terminal cursor without a trailing newline. Strip
# only that control sequence at the beginning of a receipt line.
tr -d '\r' <"$tag.console" | sed $'s/^\033\\[?25h//' | grep -E '^(XMIND |VUE )' | tee "$tag.receipts"
! grep -Eq 'Initramfs unpacking failed|Exception in ASGI application' "$tag.console" || exit 1
grep -qx 'XMIND GUEST PASS' "$tag.receipts"
grep -Fxq "VUE XMIND $candidate" "$tag.receipts"
if [[ -n ${6:-} ]]; then
  grep -q '^VUE SOURCE unchanged ' "$tag.receipts"
  grep -q "^VUE $audit PASS " "$tag.receipts"
  if [[ $6 == --cleared-discovery || $6 == --cleared-refetch ]]; then
    # Both submissions must be accepted before the obsolete list arrives.
    awk -v mode="$6" '
      /^VUE CATALOGUE pending / {start=$4; early=NR}
      /^VUE CATALOGUE replacement / {replacement=NR}
      /^VUE DROPPED run POST 202$/ {run=NR}
      /^VUE DROPPED queue POST 202$/ {queue=NR}
      /^VUE CATALOGUE retired reply / {end=$5; late=NR}
      END {
        if(mode=="--cleared-refetch" && !(early<replacement && replacement<run))exit 1
        exit !(early && early<run && run<queue && queue<late && end-start>=12000)
      }
    ' "$tag.receipts"
  fi
  shasum -a256 -c "$tag.inputs"
  exit 0
fi
for phase in source emit bundle built-consumer type-tests; do
  grep -Fxq "VUE TYPES $phase passed" "$tag.receipts"
done
grep -qx 'VUE REBUILD 62 identical JS files' "$tag.receipts"
grep -qx 'VUE GC 4 passed' "$tag.receipts"
grep -qx 'VUE PASS build and unit projects' "$tag.receipts"
grep '^VUE INVENTORY ' "$tag.receipts" | cmp - <(cat "$base.mac-inventory" "$base.mac-inventory")
shasum -a256 -c "$tag.inputs"
