#!/bin/zsh
# A trusted local check-linux-journal image, freshly built Linux VSIX
# and locked test dependencies. No editor install or network in the guest.
set -euo pipefail
setopt extendedglob
umask 077
[[ ( $# == 5 || ( $# == 6 && $6 == --emulate-x64 ) ) && $2 == journal-[0-9]##T[0-9]##Z-[0-9]## && $5 == [a-f0-9](#c64) ]] || {
  print -u2 'Usage: check-linux-editor.zsh directory journal-stem Image package.vsix sha256 [--emulate-x64]'
  exit 2
}
root=${0:A:h:h}
d=${1:A}
base=$2
kernel=${3:A}
archive=${4:A}
cd "$d"
tag=editor-linux-$(date -u +%Y%m%dT%H%M%SZ)-$$
print "Evidence in $d/$tag.*"
grep -qx 'XMIND GUEST PASS' "$base.receipts"
shasum -a256 -c "$base.boot"
print -r -- "ee66670649107e2efe319a436c9b9caf84b093d471f73577d54292e5c081b80b  $kernel" | shasum -a256 -c -
print -r -- "$5  $archive" | shasum -a256 -c -
arch=arm64
if [[ $# == 6 ]];then arch=x64;fi
unzip -p "$archive" extension.vsixmanifest | grep -F "TargetPlatform=\"linux-$arch\"" >/dev/null
export COPYFILE_DISABLE=1
cat >"$tag.tests" <<'JS'
#!/node --max-old-space-size=2688
'use strict';
console.log('XMIND EDITOR '+process.platform+' '+process.arch+' '+process.version);
process.env.XMIND_TEST_RENDERER_ROOT='/extension';
require('/extension/tests/extension-host.test.js');
require('/extension/tests/provider-profile-controller.test.js');
require('/extension/tests/renderer.test.js');
require('/extension/tests/queue-cancellation.test.js');
JS
if [[ $arch == x64 ]];then
  # Verify the separately provisioned archives before reading their contents.
  while read -r hash url;do
    print -r -- "$hash  ${url:t}" | shasum -a256 -c -
  done <"$root/Tools/linux-editor-x64.inputs"
  cat >"$tag.driver" <<'JS'
#!/node
const run=require('node:child_process').spawnSync('/x64/qemu',[
  '-L','/x64','-E','LD_LIBRARY_PATH=/x64','/x64/node','--max-old-space-size=2688','/tests.cjs'
],{stdio:'inherit'});
if(run.error)throw run.error;
process.exit(run.status??1);
JS
  chmod 700 "$tag.driver"
  tar --format=newc -cf "$tag.add" -s ",^$tag.driver$,editor_contract," -s ",^$tag.tests$,tests.cjs," "$tag.driver" "$tag.tests"
  for dir in x64 x64/lib64;do
    tar --format=newc -cf - --no-recursion -s ",^\.$,$dir," . >>"$tag.add"
  done
  add_binary(){
    local dest=$1
    cat >"$tag.bin"
    [[ -s "$tag.bin" ]]
    chmod 700 "$tag.bin"
    tar --format=newc -cf - -s ",^$tag.bin$,x64/$dest," "$tag.bin" >>"$tag.add"
    unlink "$tag.bin"
  }
  tar -xOf node-v26.12.0-linux-x64.tar.xz node-v26.12.0-linux-x64/bin/node | add_binary node
  extract_deb(){
    ar -p "$1" data.tar.xz | tar -xOf - "./$2" | add_binary "$3"
  }
  extract_deb qemu-user-static_7.2+dfsg-7+deb12u18+b3_arm64.deb usr/bin/qemu-x86_64-static qemu
  libc=libc6_2.36-9+deb12u14_amd64.deb
  extract_deb "$libc" lib/x86_64-linux-gnu/ld-linux-x86-64.so.2 lib64/ld-linux-x86-64.so.2
  for lib in libc.so.6 libdl.so.2 libm.so.6 libpthread.so.0 librt.so.1;do
    extract_deb "$libc" "lib/x86_64-linux-gnu/$lib" "$lib"
  done
  extract_deb libgcc-s1_12.2.0-14+deb12u1_amd64.deb lib/x86_64-linux-gnu/libgcc_s.so.1 libgcc_s.so.1
  extract_deb libatomic1_12.2.0-14+deb12u1_amd64.deb usr/lib/x86_64-linux-gnu/libatomic.so.1.2.0 libatomic.so.1
  extract_deb libstdc++6_12.2.0-14+deb12u1_amd64.deb usr/lib/x86_64-linux-gnu/libstdc++.so.6.0.30 libstdc++.so.6
else
  chmod 700 "$tag.tests"
  tar --format=newc -cf "$tag.add" -s ",^$tag.tests$,editor_contract," "$tag.tests"
fi
# newc requires directory records before files. VSIX ZIPs omit them.
tar tf "$archive" | awk -F/ '$1=="extension"{p=$1;print p;for(i=2;i<NF;i++){p=p"/"$i;print p}}' | LC_ALL=C sort -u >"$tag.dirs"
while read -r name; do
  tar --format=newc -cf - --no-recursion -s ",^\.$,$name," . >>"$tag.add"
done <"$tag.dirs"
tar --format=newc -cf - "@$archive" >>"$tag.add"
tar --format=newc -cf - --no-recursion -C "$root" doc doc/session-usage-v1.schema.json >>"$tag.add"
cd "$root/extensions/vscode"
tar --format=newc -cf - --no-recursion -s ',^tests,extension/tests,' tests tests/{plan-fixture,extension-host.test,provider-profile-controller.test,renderer.test,queue-cancellation.test}.js >>"$d/$tag.add"
# Keep jsdom outside the extension. Only the tests use it.
npm query '#jsdom, #jsdom *' | node -e '
const {readFileSync}=require("node:fs");
const dirs=new Set(["node_modules"]);
for(const {location} of JSON.parse(readFileSync(0))){
  if(!/^node_modules\/(?:@[a-z0-9-]+\/)?[a-z0-9.-]+$/.test(location))continue;
  if(location.split("/").length===3)dirs.add(location.split("/").slice(0,2).join("/"));
  dirs.add(location);
}
console.log([...dirs].sort().join("\n"));' >"$d/$tag.deps"
while read -r dep;do
  if [[ $dep == node_modules || $dep == node_modules/@[^/]## ]];then
    tar --format=newc -cf - --no-recursion "$dep"
  else
    tar --format=newc -cf - "$dep"
  fi
done <"$d/$tag.deps" >>"$d/$tag.add"
cd "$d"
cat "$base.cpio" "$tag.add" >"$tag.cpio"
swiftc "$root/Tools/linux-contract-vm.swift" -o "$tag.vm"
print '<plist version="1.0"><dict><key>com.apple.security.virtualization</key><true/></dict></plist>' >"$tag.plist"
codesign --force --sign - --entitlements "$tag.plist" "$tag.vm"
shasum -a256 "$tag.vm" "$tag.cpio" "$archive" >"$tag.inputs"
"$d/$tag.vm" "$kernel" "$d/$tag.cpio" editor_contract >"$tag.serial" 2>"$tag.err"
node - "$tag.serial" "$arch" <<'JS' | tee "$tag.receipts"
const assert=require('node:assert/strict');
const raw=require('node:fs').readFileSync(process.argv[2],'utf8');
const lines=require('node:util').stripVTControlCharacters(raw).split(/\r?\n/);
for(const line of lines)if(/^(XMIND |ℹ |✖ )/.test(line))console.log(line);
assert.doesNotMatch(raw,/Initramfs unpacking failed/);
assert.ok(lines.includes('XMIND EDITOR linux '+process.argv[3]+' v26.12.0'));
assert.ok(lines.includes('XMIND WAIT /editor_contract status=0'));
assert.ok(lines.includes('XMIND GUEST PASS'));
const passed=lines.filter(s=>s.startsWith('✔ '));
assert.ok(passed.length>0);
for(const field of ['pass','tests'])assert.ok(lines.includes('ℹ '+field+' '+passed.length));
for(const field of ['fail','skipped','cancelled','todo'])assert.ok(lines.includes('ℹ '+field+' 0'));
for(const prefix of ['queue cancellation rejects workspace switch during receipt authentication',
    'confirmed queue cancellation survives local receipt update failure','VS Code Send uses the restored session and profile','VS Code reopened model lookup',
    'VS Code first Send shares the startup lookup','VS Code retries a timed-out saved catalogue','background catalogue timeout stays scoped',
    'model discovery dialog releases discarded requests']){
  assert.ok(passed.some(s=>s.startsWith('✔ '+prefix)),prefix);
}
JS
shasum -a256 -c "$tag.inputs"
