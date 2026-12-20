#!/bin/zsh
# Extend a verified journal image in the same trusted validation directory.
setopt extendedglob
set -euo pipefail
umask 077
[[ ( $# == 6 || ( $# == 7 && $7 == --contracts ) ) && $2 == journal-[0-9]##T[0-9]##Z-[0-9]## ]] || {
  print -u2 'Usage: check-linux-web.zsh directory journal-stem Image SDK-bin xlang3-source platform-data-deb [--contracts]'
  exit 2
}
tools=${0:A:h}
root=${tools:h}
d=${1:A}
base=$2
image=${3:A}
sdk=${4:A}
xlang=${5:A}
deb=${6:A}
cd "$d"
tag="edge-$(date -u +%Y%m%dT%H%M%SZ)-$$"
print "Evidence in $d/$tag.*"
shasum -a256 -c "$base.boot"
grep -qx 'XMIND GUEST PASS' "$base.receipts"
grep -q ': scalar ' linux-journal.ninja
print "ee66670649107e2efe319a436c9b9caf84b093d471f73577d54292e5c081b80b  $image" | shasum -a256 -c -
print "4618ff25facca4d288d362783ea02d1c5819f3c6a4b34775122f96e4f7a83f83  $deb" | shasum -a256 -c -
# Use only platform constants from the Debian archive. No guest interpreter
# executable or host native packages are imported into the web image.
config=_sysconfigdata__linux_aarch64-linux-gnu.py
tar -xOf "$deb" data.tar.xz | tar -xOf - "./usr/lib/python3.14/$config" >"$tag.$config"
export CARGO_TARGET_DIR="$d/regex-cargo-target"
RUSTC_BOOTSTRAP=1 cargo build --manifest-path "$xlang/modules/pydantic_core/rust_regex/Cargo.toml" \
  -Zbuild-std=std,panic_unwind --release --locked --target aarch64-unknown-linux-gnu
ninja -f linux-journal.ninja -j 3 linux-xmind linux-web-modules
# The host workspace and databases stay outside the guest.
export COPYFILE_DISABLE=1
(
  cd "$sdk/lib"
  print worldsense-site-packages
  find python3.14 worldsense-site-packages/{annotated_doc,annotated_types,anyio,click,fastapi,h11,idna,pydantic,pydantic_core,python_multipart,starlette,typing_extensions.py,typing_inspection,uvicorn} \
    \( -name __pycache__ -o -name test -o -name tests -o -name site-packages \) -prune -o \
    \( -type d -o -type f -name '*.py' \) -print | LC_ALL=C sort
) >"$tag.list"
tar --format=newc -cf "$tag.add" --no-recursion -s ',^linux-xmind$,xmind,' \
  -s ',^browser,web,' -s ',^vue-benchmark/,,' \
  linux-xmind xlang_{json,_ssl,_hashlib,_blake2}.x3pkg.so pydantic_core._pydantic_core.x3pkg.so \
  ui ui/{browser,chat,layout,xterm}.css ui/{browser,chat,client,layout,marked,patch-review,purify,terminal,xterm-fit,xterm}.js ui/index.html vue-benchmark/package.json \
  -C "$tools" linux-web-guest.mjs linux-web-channel.mjs -C "$root/views" browser browser/xmind_web.py browser/xmind_web_routes.json
(cd "$sdk/lib";tar --format=newc -cf "$d/$tag.std" --no-recursion -s ',^python3.14,stdlib,' -s ',^worldsense-site-packages,packages,' -T "$d/$tag.list")
tar --format=newc -cf "$tag.extra" -s ",^$tag\\.,stdlib/," "$tag.$config"
cat "$base.cpio" "$tag.add" "$tag.std" "$tag.extra" > "$tag.cpio"
tar -tf "$tag.extra" | grep -qx "stdlib/$config"
shasum -a256 "$tag.cpio" "$base.vm" "$image" linux-xmind libxlang3_runtime.so \
  "$tools"/linux-web-*.mjs "$tools"/{empty-reply-handoff,linux-handoff-guest,linux-bundle-guest,handoff-edge,application-client-v1,queue-stop,source-handoff,check-edge-usage,workspace-switch-edge,http-write-handoff,discovery-send,context-handoff}.mjs "$tools/check-linux-web.zsh" "$tools/check-linux-receipt.mjs" "$tools/linux-vue-packages.txt" >"$tag.inputs"
node "$tools/linux-web-edge.mjs" "$d/$base.vm" "$image" "$d/$tag.cpio" \
  2>"$tag.console" | tee "$tag.result"
node "$tools/check-linux-receipt.mjs" "$tag.console" web_ui | tee "$tag.receipts"
grep -q '^EDGE PASS ' "$tag.result"
shasum -a256 -c "$tag.inputs"
if [[ ${7:-} == --contracts ]]; then
  # Keep the fault-injection binary out of the Edge test image.
  ninja -f linux-journal.ninja -j 3 linux-commands linux-mcp_dispatch
  (
    cd "$root"
    print -l extensions extensions/vscode extensions/vscode/package.json extensions/vscode/client.js extensions/vscode/node_modules
    find extensions/vscode/node_modules/{ajv,fast-deep-equal,fast-uri,json-schema-traverse,require-from-string} \
      \( -name test -o -name tests -o -name .git \) -prune -o \
      \( -type d -o -type f \( -name '*.js' -o -name '*.json' \) \) -print | LC_ALL=C sort
  ) >"$tag.validator-list"
  (cd "$root";tar --format=newc -cf "$d/$tag.validator" --no-recursion -T "$d/$tag.validator-list")
  tar --format=newc -cf "$tag.contracts" --no-recursion -s ',^linux-commands$,commands,' \
    -s ',^linux-mcp_dispatch$,mcp_dispatch,' linux-commands linux-mcp_dispatch -C "$root" Tools Tools/application-{client,store}-v1.mjs \
    Tools/linux-bundle-guest.mjs doc doc/{watch,session-usage}-v1.schema.json Native Native/tests \
    Native/tests/{posix_session_model,cli_host_retry,cli_a2a_resubscribe,application_cli_contract,edit_skip_replay,mcp_recovery_cli_contract,posix_mcp_dispatch_peer}.mjs
  cat "$tag.cpio" "$tag.contracts" "$tag.validator" >"$tag.tests.cpio"
  shasum -a256 "$tag.tests.cpio" linux-commands linux-mcp_dispatch >>"$tag.inputs"
  # Private loopback TLS peers for discovery and CLI handoff. The guest has no upstream relay.
  (
    for part in key crt catalogue.cpio catalogue-add git-bin empty-mode;do [[ ! -e "$tag.$part" ]] || exit 1;done
    trap 'for part in key crt catalogue.cpio catalogue-add git-bin empty-mode;do if [[ -f "$tag.$part" && ! -L "$tag.$part" ]];then unlink "$tag.$part";fi;done' EXIT
    "${OPENSSL:-openssl}" req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 1 \
      -subj /CN=127.0.0.1 -addext subjectAltName=IP:127.0.0.1,DNS:serve.cantorai.com -keyout "$tag.key" -out "$tag.crt"
    if [[ ${XMIND_TEST_CHROMIUM:-} == 1 ]];then
      [[ -f chromium.cpio ]] || zsh "$tools/linux-browser-pack.zsh" chromium.cpio
      print "7261e2bfb42dfa4373631de2a4024fd201e14329dd439a237761c316da6c6c5a  chromium.cpio"|shasum -a256 -c -
      shasum -a256 chromium.cpio "$tools/"{browser-handoff.mjs,linux-browser-guest.mjs,linux-browser-pack.zsh,linux-browser-packages.txt} >>"$tag.inputs"
    fi
    for mode in catalogue retry-time handoff-empty-read-idle handoff-empty-timeout handoff-empty-build handoff-empty handoff-empty-short handoff-empty-edit handoff-empty-edit-short handoff-empty-edit-failed handoff-empty-edit-disconnect handoff handoff-bundle handoff-switch handoff-guidance handoff-nested handoff-checkout handoff-worktree handoff-origin handoff-resume handoff-delete handoff-recreate handoff-restore handoff-cli-deny handoff-crash handoff-crash-edit handoff-crash-command handoff-context handoff-context-restart handoff-discovery handoff-queue-stop handoff-http-write handoff-stop-command handoff-source handoff-git-review handoff-server handoff-server-crash handoff-browser-managed handoff-browser-existing handoff-cpp;do
      if [[ $mode == handoff-browser-* && ${XMIND_TEST_CHROMIUM:-} != 1 ]];then continue;fi
      if [[ $mode == handoff-source && ${EDGE_TEST_SOURCE:-} != 1 ]];then continue;fi
      if [[ ( $mode == handoff-cpp || $mode == handoff-empty-build ) && ${EDGE_TEST_CPP:-} != 1 ]];then continue;fi
      if [[ $mode != handoff* ]];then
        peer=receipt-outage.mjs
        print -r -- "$mode" > "$tag.catalogue-check"
        marker=("$tag.catalogue-check")
      else
        peer=linux-handoff-guest.mjs
        marker=()
        if [[ $mode == handoff-resume ]];then
          print -r -- "${EDGE_TEST_LOST_REPLY:-$mode}" > "$tag.resume"
          marker=("$tag.resume")
        fi
        if [[ $mode == handoff-switch || $mode == handoff-guidance || $mode == handoff-nested || $mode == handoff-checkout || $mode == handoff-worktree || $mode == handoff-origin ]];then
          print -r -- "$mode" > "$tag.switch"
          if [[ $mode == handoff-guidance && ${EDGE_TEST_SWITCH_STOP:-} == 1 ]];then
            print -r -- handoff-stop > "$tag.switch"
          elif [[ $mode == handoff-guidance && ${EDGE_TEST_SWITCH_STOP:-} == stream ]];then
            print -r -- handoff-stream > "$tag.switch"
          fi
          marker=("$tag.switch")
        fi
        if [[ $mode == handoff-crash || $mode == handoff-crash-edit || $mode == handoff-crash-command || $mode == handoff-stop-command ]];then
          print -r -- "$mode" > "$tag.crash"
          marker=("$tag.crash")
        fi
      fi
      tar --format=newc -cf "$tag.catalogue-add" -s ",^$tag.key$,outage.key," -s ",^$tag.crt$,outage.crt," \
        -s ",^$tag.catalogue-check$,catalogue-check," -s ",^$tag.crash$,crash-after-write," -s ",^$tag.switch$,workspace-check," -s ",^$tag.resume$,resume-check," "$tag.key" "$tag.crt" "${marker[@]}" -C "$tools" "$peer" linux-web-guest.mjs linux-web-channel.mjs application-client-v1.mjs
      cat "$tag.cpio" "$tag.catalogue-add" > "$tag.catalogue.cpio"
      if [[ $mode == handoff-empty* ]];then
        tar --format=newc -cf - -C "$tools" empty-reply-handoff.mjs >>"$tag.catalogue.cpio"
        print -r -- "${mode#handoff-}" >"$tag.empty-mode"
        tar --format=newc -cf - -s ',^.*[.]empty-mode$,empty-mode,' "$tag.empty-mode" >>"$tag.catalogue.cpio"
        unlink "$tag.empty-mode"
      fi
      if [[ $mode == handoff-bundle ]];then
        tar --format=newc -cf - --no-recursion -C "$root" Tools Tools/linux-bundle-guest.mjs >>"$tag.catalogue.cpio"
      fi
      if [[ $mode == handoff-source ]];then
        # Export only tracked package files at the recorded Vue commit.
        revision=$(git -C vue-benchmark rev-parse --verify HEAD)
        print "Vue source $revision"
        git -C vue-benchmark archive --format=tar --prefix=vue-benchmark/ "$revision" packages .gitignore |
          tar --format=newc -cf - @- >>"$tag.catalogue.cpio"
        tar --format=newc -cf - -C "$tools" source-handoff.mjs >>"$tag.catalogue.cpio"
      fi
      if [[ $mode == handoff-browser-* ]];then
        export XMIND_TEST_MARKER=$(node -p 'crypto.randomUUID()')
        node -e 'console.log(JSON.stringify({marker:process.env.XMIND_TEST_MARKER,attached:process.argv[1]==="handoff-browser-existing"}))' "$mode" >"$tag.browser-mode"
        cat "$d/chromium.cpio" >>"$tag.catalogue.cpio"
        tar --format=newc -cf - -s ",^$tag.browser-mode$,browser-mode," "$tag.browser-mode" -C "$tools" linux-browser-guest.mjs browser-handoff.mjs >>"$tag.catalogue.cpio"
      fi
      if [[ $mode == handoff-context* && ${EDGE_TEST_LARGE_CONTEXT:-} == 1 ]];then
        print -r -- 8192 > "$tag.large-context"
        tar --format=newc -cf - -s ",^$tag.large-context$,large-context," "$tag.large-context" >>"$tag.catalogue.cpio"
      fi
      if [[ $mode == handoff-context-restart ]];then
        tar --format=newc -cf - -s ',^context-handoff.mjs$,context-restart.mjs,' -C "$tools" context-handoff.mjs >>"$tag.catalogue.cpio"
      elif [[ $mode == handoff-context ]];then
        tar --format=newc -cf - -C "$tools" context-handoff.mjs >>"$tag.catalogue.cpio"
      fi
      if [[ $mode == handoff-queue-stop ]];then
        tar --format=newc -cf - -C "$tools" queue-stop.mjs >>"$tag.catalogue.cpio"
      fi
      if [[ $mode == handoff-discovery ]];then
        tar --format=newc -cf - -C "$tools" discovery-send.mjs >>"$tag.catalogue.cpio"
      fi
      if [[ $mode == handoff-http-write ]];then
        tar --format=newc -cf - -C "$tools" http-write-handoff.mjs >>"$tag.catalogue.cpio"
      fi
      if [[ $mode == handoff-cpp || $mode == handoff-empty-build ]];then
        if [[ $mode == handoff-cpp ]];then
          tar --format=newc -cf - -C "$tools" cpp-handoff.mjs -C "$d/vue-benchmark" \
          intervals.cpp intervals.hpp intervals_test.cpp intervals.mk >>"$tag.catalogue.cpio"
        fi
        while read -r name relative digest;do
          pkg=${relative:t}
          print "$digest  $pkg" | shasum -a256 -c -
          ar -p "$pkg" data.tar.xz | tar --format=newc -cf - --exclude './usr/share/*' @- >>"$tag.catalogue.cpio"
        done <"$tools/linux-build-packages.txt"
      fi
      if [[ $mode == handoff-server-crash ]];then
        tar --format=newc -cf - -s ',^server-handoff.mjs$,server-crash.mjs,' -C "$tools" server-handoff.mjs >>"$tag.catalogue.cpio"
      elif [[ $mode == handoff-server ]];then
        tar --format=newc -cf - -C "$tools" server-handoff.mjs >>"$tag.catalogue.cpio"
      fi
      if [[ $mode == handoff-git-review ]];then
        tar --format=newc -cf - -C "$tools" git-review-handoff.mjs >>"$tag.catalogue.cpio"
      fi
      if [[ $mode == handoff-git-review || $mode == handoff-nested || $mode == handoff-checkout || $mode == handoff-worktree || $mode == handoff-origin ]];then
        while read -r name rel hash;do
          case $name in
            git) member=./usr/bin/git; target=git ;;
            libpcre2-8-0) member=./usr/lib/aarch64-linux-gnu/libpcre2-8.so.0.11.2; target=lib/libpcre2-8.so.0 ;;
            *) continue ;;
          esac
          pkg=$(basename "$rel")
          if [[ ! -f $pkg ]];then
            curl -fsSL --max-time 90 "https://deb.debian.org/debian/$rel" -o "$tag.git-bin"
            print "$hash  $tag.git-bin"|shasum -a256 -c -
            mv "$tag.git-bin" "$pkg"
          fi
          print "$hash  $pkg"|shasum -a256 -c -
          ar -p "$pkg" data.tar.xz|tar -xOf - "$member" >"$tag.git-bin"
          chmod 755 "$tag.git-bin"
          tar --format=newc -cf - -s ",^$tag.git-bin$,$target," "$tag.git-bin" >> "$tag.catalogue.cpio"
        done < "$tools/linux-vue-packages.txt"
      fi
      node "$tools/linux-web-edge.mjs" "$d/$base.vm" "$image" "$d/$tag.catalogue.cpio" "$mode" >"$tag.$mode.result" 2>"$tag.$mode.console"
      scenario=web_ui
      if [[ $mode == handoff-bundle ]];then
        scenario=bundle_ui
        grep -F 'LINUX BUNDLE PASS ' "$tag.$mode.console"
        node "$tools/handoff-edge.mjs" --verify "$tag.$mode.console" "$tag.$mode.result" --decisions --cycle --decision-loss
      fi
      node "$tools/check-linux-receipt.mjs" "$tag.$mode.console" "$scenario" "$mode" "$tag.$mode.result"
      if [[ $mode == handoff-source ]];then
        grep -F "SOURCE CLOCK PASS" "$tag.$mode.result"
        grep -F "SOURCE EDGE PASS" "$tag.$mode.result"
        grep -F "SOURCE JOURNAL PASS" "$tag.$mode.console"
      fi
      if [[ $mode == handoff-git-review ]];then
        grep -F 'GIT REVIEW EDGE PASS' "$tag.$mode.result"
        grep -F 'GIT REVIEW JOURNAL PASS' "$tag.$mode.console"
      fi
      if [[ $mode == handoff-server-crash ]];then
        grep -F 'SERVER CRASH EDGE PASS' "$tag.$mode.result"
        grep -F 'SERVER CRASH JOURNAL PASS' "$tag.$mode.console"
      fi
      if [[ $mode == handoff-server ]];then
        grep -F 'SERVER EDGE PASS' "$tag.$mode.result"
        grep -F 'SERVER JOURNAL PASS' "$tag.$mode.console"
      fi
      if [[ $mode == handoff-browser-* ]];then
        grep -F 'BROWSER EDGE PASS' "$tag.$mode.result"
        grep -F 'BROWSER JOURNAL PASS' "$tag.$mode.console"
        if [[ $mode == handoff-browser-existing ]];then grep -F 'EXISTING TABS PASS' "$tag.$mode.console";fi
      fi
      if [[ $mode == handoff-context* ]];then
        grep -F 'CONTEXT EDGE PASS' "$tag.$mode.result"
        grep -F 'CONTEXT JOURNAL PASS' "$tag.$mode.console"
      fi
      if [[ $mode == handoff-queue-stop ]];then
        grep -F 'QUEUE STOP EDGE PASS' "$tag.$mode.result"
        grep -F 'QUEUE STOP JOURNAL PASS' "$tag.$mode.console"
      fi
      if [[ $mode == handoff-discovery ]];then
        grep -F 'DISCOVERY SEND EDGE PASS' "$tag.$mode.result"
        grep -F 'DISCOVERY SEND JOURNAL PASS' "$tag.$mode.console"
      fi
      if [[ $mode == handoff-http-write ]];then
        grep -F 'HTTP WRITE EDGE PASS' "$tag.$mode.result"
        grep -F 'HTTP WRITE JOURNAL PASS' "$tag.$mode.console"
      fi
      if [[ $mode == handoff-cpp ]];then
        grep -F 'CPP EDGE PASS' "$tag.$mode.result"
        grep -F 'CPP JOURNAL PASS' "$tag.$mode.console"
      fi
    done
    grep -F "EDGE COMMAND STOP PASS" "$tag.handoff-stop-command.result"
    grep -F "COMMAND STOP JOURNAL PASS" "$tag.handoff-stop-command.console"
    grep -F "EDGE RESUME PASS" "$tag.handoff-resume.result"
    grep -F "RESUME JOURNAL PASS" "$tag.handoff-resume.console"
    grep -F "ORIGIN CHANGE PASS" "$tag.handoff-origin.console"
    grep -F "EDGE GUIDANCE PASS" "$tag.handoff-origin.result"
    grep -F "GUIDANCE JOURNAL PASS" "$tag.handoff-origin.console"
    grep -F "LINKED WORKTREE READY" "$tag.handoff-worktree.console"
    grep -F "GIT PRESERVATION PASS review/next" "$tag.handoff-worktree.console"
    grep -F "EDGE GUIDANCE PASS" "$tag.handoff-worktree.result"
    grep -F "GUIDANCE JOURNAL PASS" "$tag.handoff-worktree.console"
    grep -F "GIT PRESERVATION PASS review/next" "$tag.handoff-checkout.console"
    grep -F "EDGE GUIDANCE PASS" "$tag.handoff-checkout.result"
    grep -F "GUIDANCE JOURNAL PASS" "$tag.handoff-checkout.console"
    grep -F "GIT PRESERVATION PASS" "$tag.handoff-nested.console"
    grep -F "EDGE GUIDANCE PASS" "$tag.handoff-nested.result"
    grep -F "GUIDANCE JOURNAL PASS" "$tag.handoff-nested.console"
    grep -F "EDGE GUIDANCE PASS" "$tag.handoff-guidance.result"
    grep -F "GUIDANCE JOURNAL PASS" "$tag.handoff-guidance.console"
    grep -F "EDGE WORKSPACE PASS" "$tag.handoff-switch.result"
    grep -F "WORKSPACE JOURNAL PASS" "$tag.handoff-switch.console"
    grep -F "EDGE RETRY TIME PASS" "$tag.retry-time.result"
    grep -F "LINUX RETRY TIME PASS 1 inference call" "$tag.retry-time.console"
    node "$tools/handoff-edge.mjs" --verify-restart "$tag.handoff-crash.console" "$tag.handoff-crash.result"
    node "$tools/handoff-edge.mjs" --verify-restart "$tag.handoff-crash-edit.console" "$tag.handoff-crash-edit.result" --offline-edit
    node "$tools/handoff-edge.mjs" --verify-command-crash "$tag.handoff-crash-command.console" "$tag.handoff-crash-command.result"
    node "$tools/handoff-edge.mjs" --verify-external "$tag.handoff-cli-deny.console" "$tag.handoff-cli-deny.result"
    for action in delete recreate restore;do
      node "$tools/handoff-edge.mjs" --verify-conflict "$tag.handoff-$action.console" "$tag.handoff-$action.result" "$action"
    done
    grep -F "EDGE HANDOFF PASS" "$tag.handoff.result"
    grep -F "HANDOFF PASS 3 turns 10 requests 6 tests + undo and redo" "$tag.handoff.console"
    node "$tools/handoff-edge.mjs" --verify "$tag.handoff.console" "$tag.handoff.result" --decisions --cycle --decision-loss
    grep -F "EDGE DISCOVERY RECOVERY PASS" "$tag.catalogue.result"
    grep -F "LINUX CLI CATALOGUE PASS 4 reads 0 profile or session changes" "$tag.catalogue.console"
    grep -F "LINUX CATALOGUE PASS 2 active reads 1 alternate read 0 inference calls" "$tag.catalogue.console"
  )
  for mode in peer-error disconnect inherited-write form-lost;do
    print -r -- "$mode" > "$tag.mode"
    tar --format=newc -cf "$tag.mcp-add" --no-recursion -s ",^$tag.mode$,mcp-mode," "$tag.mode" -C "$tools" linux-mcp-guest.mjs mcp-review-journal.mjs linux-web-guest.mjs
    cat "$tag.tests.cpio" "$tag.mcp-add" >"$tag.mcp.cpio"
    node "$tools/linux-web-edge.mjs" "$d/$base.vm" "$image" "$d/$tag.mcp.cpio" "$mode" >"$tag.$mode.result" 2>"$tag.$mode.console" || { tail -22 "$tag.$mode.console";exit 1; }
    grep -F "EDGE MCP PASS" "$tag.$mode.result"
    grep -F "LINUX MCP JOURNAL PASS $mode " "$tag.$mode.console"
    node "$tools/check-linux-receipt.mjs" "$tag.$mode.console" web_ui "$mode" "$tag.$mode.result"
  done
  for scenario in commands owner_loss server_owner_loss removal_before removal_rollback \
      removal_collision removal_modified removal_missing edit_skip session_model application_cli application_bundle mcp_recovery; do
    "$d/$base.vm" "$image" "$d/$tag.tests.cpio" "$scenario" >"$tag.$scenario.serial" 2>"$tag.$scenario.err"
    node "$tools/check-linux-receipt.mjs" "$tag.$scenario.serial" "$scenario" | tee "$tag.$scenario.receipts"
  done
  grep -Fq 'Interrupted edit stayed uncertain across two restarts, blocked retry and preserved user correction' "$tag.commands.serial"
  grep -Fq 'Stop before creation and during approved creation and shortening passed' "$tag.commands.serial"
  grep -Fq 'CLI locked-key diagnostic, rejected admission and saved-key recovery passed' "$tag.session_model.serial"
  grep -Fq 'Validated emitted JSONL records against watch-v1.schema.json' "$tag.application_cli.serial"
  grep -Fq 'Validated emitted JSONL records against watch-v1.schema.json' "$tag.application_bundle.serial"
  grep -Fq 'LINUX BUNDLE redirected assets rejected before database creation' "$tag.application_bundle.serial"
  grep -Fq 'LINUX BUNDLE PASS ' "$tag.application_bundle.serial"
  for surface in direct chat client;do
    grep -Fq "$surface form-lost still quarantined" "$tag.mcp_recovery.serial"
    grep -Fq "$surface inherited-write still quarantined" "$tag.mcp_recovery.serial"
  done
  shasum -a256 -c "$tag.inputs"
fi
