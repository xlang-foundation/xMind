#!/bin/zsh
# Run from a prepared Mac validation directory with a verified Linux web image.
set -euo pipefail
setopt extendedglob
umask 077
export COPYFILE_DISABLE=1
[[ ( $# == 7 || $# == 9 ) && $2 == [a-zA-Z0-9_-]## && $3 == [a-zA-Z0-9_-]## && $4 == [a-zA-Z0-9_-]##.init && $5 == [a-zA-Z0-9_-]## && $6 == [0-9]##.[0-9]##.[0-9]## && $7 == [a-f0-9](#c64) ]] || {
  print -u2 'Usage: check-linux-editor-x11.zsh directory web-image-stem kernel init binary version vsix-sha256 [previous-version previous-sha256]'
  exit 2
}
tools=${0:A:h}
root=${tools:h}
cd "${1:A}"
base=$2
image=$3
init=$4
binary=$5
version=$6
sha=$7
vsix=xmind-$version-linux-arm64.vsix
tag=sidebar-$(date -u +%Y%m%dT%H%M%SZ)-$$
print "Evidence in $PWD/$tag.*"
[[ -f $base.cpio && -f chromium.cpio && -f $init && -f $binary && -f $vsix ]]
check(){ print -r -- "$1  $2" | shasum -a256 -c -; }
check ee66670649107e2efe319a436c9b9caf84b093d471f73577d54292e5c081b80b "$image"
check "$sha" "$vsix"
unzip -p "$vsix" extension.vsixmanifest | grep -F 'TargetPlatform="linux-arm64"' >/dev/null
code=code-stable-arm64-1797642897.tar.gz
fetch(){
  if [[ ! -f $1 ]];then
    curl -q -fsSL --max-time 180 --retry 1 "$3" -o "$tag.part"
    check "$2" "$tag.part"
    mv -n "$tag.part" "$1"
  fi
  check "$2" "$1"
}
fetch "$code" 29b3a13fb1e730602330c96406a97a3afb57f95c9ec5d20e9fb59acd4b639404 \
  https://vscode.download.prss.microsoft.com/dbazure/download/stable/5333c1dd678257d8b3d71cbd683e0923ad2d3d0d/code-stable-arm64-1797642897.tar.gz
read -r name relative digest < "$tools/linux-vue-packages.txt"
[[ $name == busybox-static ]]
fetch "${relative:t}" "$digest" "https://deb.debian.org/debian/$relative"
scripts=(editor-queue-review.mjs editor-held-queue.mjs check-edge-usage.mjs application-client-v1.mjs linux-handoff-guest.mjs open-vscode-ui.cjs editor-discovery.mjs discovery-send.mjs linux-editor-x11.mjs)
shasum -a256 "$base.cpio" "$image" "$init" "$binary" chromium.cpio "$code" "$vsix" \
  "$tools"/{linux-contract-vm.swift,check-linux-editor-x11.zsh,linux-browser-pack.zsh,linux-editor-x11-packages.txt} \
  "${(@)scripts/#/$tools/}" "$root/extensions/vscode/scripts/verify-installed-client.mjs" \
  vue-benchmark/package.json ui/{client,layout,browser,chat}.js >"$tag.inputs"
swiftc "$tools/linux-contract-vm.swift" -o "$tag.vm"
print '<plist version="1.0"><dict><key>com.apple.security.virtualization</key><true/></dict></plist>' >"$tag.plist"
codesign --force --sign - --entitlements "$tag.plist" "$tag.vm"
zsh "$tools/linux-browser-pack.zsh" "$tag.x11" --editor-x11 >"$tag.packages"
"${OPENSSL:-openssl}" req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 1 \
  -subj /CN=127.0.0.1 -addext subjectAltName=IP:127.0.0.1 -keyout "$tag.key" -out "$tag.crt"
queue=false
restart=false
review=false
changed=false
inputChange=""
case ${EDITOR_TEST_QUEUE:-0} in
  existing|replace|appear) queue=true; restart=true; review=true; changed=true; inputChange=$EDITOR_TEST_QUEUE ;;
esac
stopReview=false
if [[ ${EDITOR_TEST_QUEUE:-0} == stop ]]; then queue=true; restart=true; review=true; stopReview=true; fi
if [[ ${EDITOR_TEST_QUEUE:-0} == changed ]]; then queue=true; restart=true; review=true; changed=true; fi
if [[ ${EDITOR_TEST_QUEUE:-0} == review ]]; then queue=true; restart=true; review=true; fi
if [[ ${EDITOR_TEST_QUEUE:-0} == restart ]]; then queue=true; restart=true; fi
if [[ ${EDITOR_TEST_QUEUE:-0} == 1 ]]; then queue=true; fi
delay=false
if [[ ${EDITOR_TEST_DELAY:-0} == 1 ]]; then delay=true; fi
print -r -- "{\"delayCatalogue\":$delay,\"heldQueue\":$queue,\"restartQueue\":$restart,\"reviewQueue\":$review,\"changedInput\":$changed,\"inputChange\":\"$inputChange\",\"stopReview\":$stopReview,\"version\":\"$version\",\"sha\":\"$sha\"}" >"$tag.pin"
tar --format=newc -cf "$tag.add" --no-recursion node_modules
if [[ $# == 9 ]];then
  [[ $8 == [0-9]##.[0-9]##.[0-9]## && $8 != $6 && $9 == [a-f0-9](#c64) ]] || exit 2
  previous=xmind-$8-linux-arm64.vsix
  check "$9" "$previous"
  shasum -a256 "$previous" >>"$tag.inputs"
  print -r -- "{\"version\":\"$8\",\"sha\":\"$9\"}" >"$tag.previous"
  tar --format=newc -cf - -s ",^$previous$,previous.vsix," -s ",^$tag.previous$,previous-pin," \
    "$previous" "$tag.previous" >>"$tag.add"
fi
tar --format=newc -cf - -s ",^$init$,init," -s ",^$binary$,xmind," -s ",^$vsix$,client.vsix," \
  -s ",^$tag.key$,outage.key," -s ",^$tag.crt$,outage.crt," -s ",^$tag.pin$,editor-pin," \
  -s ',^vue-benchmark/package.json$,package.json,' -s ',^linux-editor-x11.mjs$,linux-web-guest.mjs,' \
  "$init" "$binary" "$vsix" "$tag.key" "$tag.crt" "$tag.pin" vue-benchmark/package.json \
  ui/{client,layout,browser,chat}.js node_modules/playwright-core \
  -C "$root/extensions/vscode" node_modules/yauzl node_modules/pend \
  -C "$root/extensions/vscode/scripts" verify-installed-client.mjs \
  -C "$tools" "$scripts[@]" >>"$tag.add"
ar -p "${relative:t}" data.tar.xz | tar --format=newc -cf - @- >>"$tag.add"
cat "$base.cpio" chromium.cpio "$tag.x11" >"$tag.cpio"
tar --format=newc -cf - "@$code" | gzip -1 >>"$tag.cpio"
cat "$tag.add" >>"$tag.cpio"
shasum -a256 "$tag.vm" "$tag.cpio" >>"$tag.inputs"
XMIND_TEST_EDITOR_X11=1 "$PWD/$tag.vm" "$PWD/$image" "$PWD/$tag.cpio" web_ui </dev/null >"$tag.out" 2>"$tag.serial"
! grep -F 'Initramfs unpacking failed' "$tag.serial" || exit 1
for line in 'X DISPLAY READY' 'NATIVE EDITOR API READY' 'INSTALLED FILES PASS' 'LINUX SIDEBAR OPEN' 'LINUX SIDEBAR PASS' 'XMIND WAIT /web_ui status=0' 'XMIND GUEST PASS';do
  grep -F "$line" "$tag.serial"
done
if [[ $stopReview == true ]]; then
  grep -F "EDITOR STOP REVIEW PASS $version" "$tag.out"
  grep -F "EDITOR INPUT RECOVERY PASS $version" "$tag.out"
  grep -F "STOP REVIEW JOURNAL PASS" "$tag.serial"
elif [[ $changed == true ]]; then
  grep -F "EDITOR CHANGED INPUT PASS $version" "$tag.out"
  grep -F "EDITOR INPUT RECOVERY PASS $version" "$tag.out"
  grep -F "CHANGED INPUT JOURNAL PASS" "$tag.serial"
elif [[ $review == true ]]; then
  grep -F "EDITOR OFFLINE REVIEW PASS" "$tag.out"
  grep -F "EDITOR QUEUE USAGE PASS $version" "$tag.out"
  grep -F "EDITOR QUEUE APPROVAL PASS $version" "$tag.out"
  grep -F "QUEUE APPROVAL JOURNAL PASS" "$tag.serial"
elif [[ $queue == true ]]; then
  if [[ $restart == true ]]; then
    grep -F "EDITOR OFFLINE HOLD PASS" "$tag.out"
    grep -F "EDITOR QUEUE RESTART PASS $version" "$tag.out"
  fi
  grep -F "EDITOR HELD QUEUE PASS $version" "$tag.out"
  grep -F "EDITOR RETRY DEADLINE PASS $version" "$tag.out"
  grep -F "HELD QUEUE JOURNAL PASS" "$tag.serial"
else
  grep -F "DISCOVERY SEND JOURNAL PASS" "$tag.serial"
  grep -F "EDITOR FIRST TURN PASS $version" "$tag.out"
  grep -F "EDITOR RETRY AFTER 429 PASS $version" "$tag.out"
  if [[ $delay == true ]]; then
    grep -F "EDITOR RETRY DELAY PASS $version" "$tag.out"
    grep -F "EDITOR CLI RECEIPTS PASS" "$tag.serial"
    grep -F "EDITOR USAGE REOPEN PASS $version" "$tag.out"
  fi
  grep -F "EDITOR MODEL RETRY PASS $version" "$tag.out"
fi
if [[ $# == 9 ]];then grep -F "EDITOR ROLLBACK PASS $8" "$tag.serial";fi
grep -F 'EDITOR UNINSTALL PASS' "$tag.serial"
shasum -a256 -c "$tag.inputs" >"$tag.verified"
