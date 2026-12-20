#!/bin/zsh
# Isolated test executable for a completed, trusted macOS Ninja build.
# Keep TLS verification, the original request URL and all timeouts intact.
set -euo pipefail
umask 077
[[ ( $# == 1 || ( $# == 2 && ( $2 == --handoff || $2 == --empty ) ) ) && $(uname -s) == Darwin ]]
cd "$1"
src=${PWD:h}/Native/src
[[ -f $src/curl_provider_transport.cpp ]]
graph=$(ninja -t commands Native/xmind)
line=$(print -r -- "$graph" | grep ' -c .*/curl_provider_transport.cpp$')
link=$(print -r -- "$graph" | tail -1)
[[ $link == ': && '*" -o Native/xmind "*' && :' ]]
if [[ ${2:-} == --empty ]];then
  target=Native/xmind-empty-only
  sed '/set(CURLOPT_PROXY, "");/a\
    const char* ca = std::getenv("XMIND_HANDOFF_CA");\
    if (!ca || !*ca || !request.url.starts_with("https://serve.cantorai.com/v1/")) throw TransportError("Expected empty fixture");\
    Headers relay;\
    relay.add("serve.cantorai.com:443:127.0.0.1:56387");\
    set(CURLOPT_CONNECT_TO,relay.get());\
    set(CURLOPT_CAINFO,ca);
' "$src/curl_provider_transport.cpp" >"$target.cpp"
  [[ $(grep -c 'set(CURLOPT_CONNECT_TO,' "$target.cpp") == 1 ]]
elif [[ ${2:-} == --handoff ]]; then
  target=Native/xmind-handoff-only
  sed '/set(CURLOPT_PROXY, "");/a\
    const char* ca = std::getenv("XMIND_HANDOFF_CA");\
    if (!ca || !*ca || request.url.rfind("https://127.0.0.1:", 0) != 0) throw TransportError("Expected local fixture");\
    set(CURLOPT_CAINFO, ca);
' "$src/curl_provider_transport.cpp" >"$target.cpp"
  [[ $(grep -c 'set(CURLOPT_CAINFO,' "$target.cpp") == 1 ]]
else
  target=Native/xmind-stall-only
  sed '/set(CURLOPT_PROXY, "");/a\
    Headers relay;\
    relay.add("serve.cantorai.com:443:127.0.0.1:56387");\
    set(CURLOPT_CONNECT_TO,relay.get());
' "$src/curl_provider_transport.cpp" >"$target.cpp"
  [[ $(grep -c 'set(CURLOPT_CONNECT_TO,' "$target.cpp") == 1 ]]
fi
flags=(${(z)line%% -MD *})
[[ ${flags[1]} == /usr/bin/c++ ]]
"${flags[@]}" -I"$src" -c "$target.cpp" -o "$target.o"
link=${link#': && '}
link=${link%' && :'}
args=(${(z)link})
[[ ${args[1]} == /usr/bin/c++ ]]
out=()
changed=0
for arg in "${(@Q)args}"; do
  case "$arg" in
    Native/libagentflow_provider_transport.a) continue ;;
    Native/xmind) out+=("$target"); changed=1 ;;
    -o) out+=("$target.o" -o) ;;
    *) out+=("$arg") ;;
  esac
done
[[ $changed == 1 ]]
"${out[@]}"
shasum -a256 Native/xmind "$target"
