#!/bin/zsh
# Build a diskless browser overlay in the private Linux validation directory.
set -euo pipefail
export COPYFILE_DISABLE=1
umask 077
[[ ( $# == 1 || ( $# == 2 && ( $2 == --editor-x11 || $2 == --desktop ) ) ) && ! -e $1 && ! -L $1 ]] || exit 2
packages=${0:A:h}/linux-browser-packages.txt
if [[ ${2:-} == --desktop ]];then packages=${0:A:h}/linux-desktop-packages.txt
elif [[ $# == 2 ]];then packages=${0:A:h}/linux-editor-x11-packages.txt;fi
setopt noclobber
: >"$1"
while read -r name hash relative;do
  package=${relative:t}
  if [[ ! -f $package ]];then
    curl -fsSL --max-time 120 --retry 1 "https://deb.debian.org/debian/$relative" -o "$package.part"
    print "$hash  $package.part"|shasum -a256 -c -
    mv -n "$package.part" "$package"
  fi
  print "$hash  $package"|shasum -a256 -c -
  ar -p "$package" data.tar.xz |tar --format=newc -cf - \
    --exclude './usr/share/doc' --exclude './usr/share/man' --exclude './usr/share/locale' \
    --exclude './usr/share/lintian' --exclude './usr/share/bug' \
    --exclude './usr/lib/chromium/locales' @- >>"$1"
done < "$packages"
