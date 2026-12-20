# Sourced by check-linux-arm64.zsh. Only the independent peer runs Node.
# Use glibc for the production POSIX client's closefrom spawn action.
prepare_mcp_peer(){
  (
    cd "$out"
    shasum -a256 -c - <<'HASHES'
01f4330719fd4f65580e16ea5a0527f372fca750e8f588d26deaf09f2d3b1cf4  libc6_2.36-9+deb12u14_arm64.deb
26e138c677a985775331373828a6c286c551ff397cb735d00e2383cb273d1cb2  libstdc++6_12.2.0-14+deb12u1_arm64.deb
576926b283613db80168ddf76380a3bd877602778cf0d226caa7bfbfa71eacf3  libgcc-s1_12.2.0-14+deb12u1_arm64.deb
fd6cc729fa4448c2ac27c3fca5606019ced63c65a15c152c8df03e0cbce7f4c5  node-v26.12.0-linux-arm64.tar.xz
1693aa13ce2b30d061a519fc28b77b9bab8c8e45804ced5969d99821e1bc2159  libatomic1_12.2.0-14+deb12u1_arm64.deb
HASHES
  )
  "$zig" c++ -target aarch64-linux-gnu.2.35 -std=c++20 -O1 -s -Werror=multichar \
    -I Native/include -I Native/third_party Native/tests/mcp_client_contract.cpp \
    Native/src/{posix_mcp_stdio,mcp_client,mcp_wire,mcp_requests,mcp_handshake,mcp_subscriptions,mcp_http_metadata,mcp_http_stream,mcp_tool_codec}.cpp \
    -o "$base.mcp_client"
  cp Native/tests/mcp_client_peer.mjs "$base.peer.mjs"
}

archive_mcp_peer(){
  (
    cd "$out"
    local lib
    local -a libs
    extract_arm_lib(){
      ar -p "$1" data.tar.xz | tar -xOf - "$2" >"$tag.dso.$3"
      chmod 700 "$tag.dso.$3"
      libs+=("$tag.dso.$3")
    }
    for lib in ld-linux-aarch64.so.1 libc.so.6 libm.so.6 libdl.so.2 libpthread.so.0 librt.so.1; do
      extract_arm_lib libc6_2.36-9+deb12u14_arm64.deb "./lib/aarch64-linux-gnu/$lib" "$lib"
    done
    extract_arm_lib libgcc-s1_12.2.0-14+deb12u1_arm64.deb ./lib/aarch64-linux-gnu/libgcc_s.so.1 libgcc_s.so.1
    extract_arm_lib libatomic1_12.2.0-14+deb12u1_arm64.deb ./usr/lib/aarch64-linux-gnu/libatomic.so.1.2.0 libatomic.so.1
    extract_arm_lib libstdc++6_12.2.0-14+deb12u1_arm64.deb ./usr/lib/aarch64-linux-gnu/libstdc++.so.6.0.30 libstdc++.so.6
    local node_file=node-v26.12.0-linux-arm64
    if [[ ! -e "$node_file" && ! -L "$node_file" ]]; then
      tar -xOf "$node_file.tar.xz" "$node_file/bin/node" >"$node_file"
      chmod 700 "$node_file"
    fi
    [[ -f "$node_file" && ! -L "$node_file" && -x "$node_file" ]]
    print "eb9c23a331c876ff7eeb7fd08b5c215da294bc18dc3a066d526254357f0f6942  $node_file" | shasum -a256 -c -
    # Only the directory entry for lib and explicit guest files may enter the image.
    tar --format=newc -cf "$tag.cpio" --no-recursion -s ',^\.$,lib,' \
      -s ',^node-v26\.12\.0-linux-arm64$,node,' -s ",^$tag\\.dso\\.,lib/," -s ",^$tag\\.,," \
      . "${libs[@]}" "$node_file" "$tag.peer.mjs" "${members[@]}"
    {
      print lib
      for lib in "${libs[@]}"; do print "lib/${lib#$tag.dso.}"; done
      print node
      print peer.mjs
      print init
      print -l "${cases[@]}"
    } | cmp - <(tar -tf "$tag.cpio")
  )
}
