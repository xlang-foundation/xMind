#!/bin/zsh
# Use a prepared X11 guest base in the existing private validation area.
set -euo pipefail
setopt extendedglob
umask 077
export COPYFILE_DISABLE=1
if (( $# != 7 && $# != 8 )); then
 print -u2 'Usage: check-linux-desktop-ui.zsh DIRECTORY BASE KERNEL VM INIT XMIND PEER [PREVIOUS_XMIND]'
 exit 2
fi
tools=${0:A:h}
cd "${1:A}"
shift
for item in "$@"; do
 [[ $item == [a-zA-Z0-9][a-zA-Z0-9._-]# && -f $item && ! -L $item ]] || exit 2
done
base=$1 image=$2 vm=$3 init=$4 app=$5 peer=$6
scripts=(desktop-approval-ui.mjs linux-desktop-ui.mjs)
prior=()
if (( $# == 7 )); then
 [[ $7 != $app ]]
 prior=("$7")
 scripts+=(linux-runtime-upgrade.mjs stage-linux-runtime.mjs activate-posix-runtime.mjs)
fi
tag=desktop-$(date -u +%Y%m%dT%H%M%SZ)-$$
print "Evidence in $PWD/$tag.*"
freeze(){
 shasum -a256 "$base" "$image" "$vm" "$init" "$app" "$peer" "${prior[@]}" "$tools/check-linux-desktop-ui.zsh" \
   "${scripts[@]/#/$tools/}" ui/{client,browser,layout,chat}.js vue-benchmark/package.json
 find node_modules/playwright-core -type f | LC_ALL=C sort | tr '\n' '\0' | xargs -0 -n100 shasum -a256
}
freeze >"$tag.before"
tar --format=newc -cf "$tag.add" --no-recursion node_modules
if (( $# == 7 )); then
 tar --format=newc -cf - -s ",^${7//./\\.}$,previous-xmind," "$7" >>"$tag.add"
fi
tar --format=newc -cf - -s ",^${init//./\\.}$,init," -s ",^${app//./\\.}$,xmind," \
 -s ",^${peer//./\\.}$,xmind_desktop_mcp," -s ',^linux-desktop-ui.mjs$,linux-web-guest.mjs,' \
 -s ',^vue-benchmark/package.json$,package.json,' "$init" "$app" "$peer" ui/{client,browser,layout,chat}.js \
 vue-benchmark/package.json node_modules/playwright-core -C "$tools" "$scripts[@]" >>"$tag.add"
cp -c "$base" "$tag.cpio"
cat "$tag.add" >>"$tag.cpio"
XMIND_TEST_EDITOR_X11=1 "$PWD/$vm" "$PWD/$image" "$PWD/$tag.cpio" web_ui </dev/null >"$tag.out" 2>"$tag.log"
freeze >"$tag.after"
cmp "$tag.before" "$tag.after"
for marker in 'DENIAL LEFT ACCESSIBILITY BUS INACTIVE' 'LINUX DESKTOP UI PASS' 'XMIND WAIT /web_ui status=0' 'XMIND GUEST PASS';do
 grep -F "$marker" "$tag.log"
done
if (( $# == 7 ));then
 grep -F 'LINUX PREVIOUS INSTALL PASS' "$tag.log"
 grep -F 'LINUX ROLLBACK PASS' "$tag.log"
 grep -F 'LINUX REINSTALL AND LAUNCHER REMOVAL PASS' "$tag.log"
fi
