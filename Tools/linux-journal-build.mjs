// Write a Ninja graph for a diskless ARM64 validation guest. The Linux
// libraries belong to this guest only. Never mix them with the host SDK.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const [xlang, zig, app] = process.argv.slice(2);
const prefix = process.env.XMIND_GUEST_OBJECT_PREFIX ?? 'linux';
assert.match(prefix,/^[a-z][a-z0-9_]*$/);
for (const dir of [xlang, zig, app, process.cwd()]) {
  assert.ok(dir && path.isAbsolute(dir) && /^[a-zA-Z0-9_./+-]+$/.test(dir),
    'Use absolute paths without shell or Ninja metacharacters');
}
const runtimeBuild = fs.readFileSync(xlang + '/CMakeLists.txt','utf8');
const nativeBuild = fs.readFileSync(app + '/Native/CMakeLists.txt','utf8');
const sources = runtimeBuild.split('set(XLANG3_RUNTIME_SOURCES')[1].split('if(XLANG3_EMBEDDED)')[0];
const runtime = [...sources.matchAll(/^\s*(src\/\S+\.cpp)\s*$/gm)]
  .map(match => match[1]).filter(file => !file.endsWith('_win32.cpp'));
assert.ok(runtime.includes('src/ipc/shared_memory_transport_posix.cpp'));
assert.equal(runtime.length, new Set(runtime).size);
const includes = [
  'sdk','src','src/internal','src/runtime/modules/thread','src/runtime/modules/task',
  'src/runtime/modules/system','modules/ctypes','third_party/nlohmann_json',
  'third_party/zlib','third_party/bzip2','third_party/sqlite'
].map(dir => '-I' + xlang + '/' + dir).join(' ');
const lines = [`zig = ${zig}
target = -target aarch64-linux-gnu.2.35
rule cpp
  command = $zig c++ $target -std=c++17 -fPIC -O1 -DNDEBUG -DXLANG3_MULTIARCH='"aarch64-linux-gnu"' -DXLANG_CTYPES_HAS_LIBFFI=1 ${includes} -I. $extra -MMD -MF $out.d -c $in -o $out
  depfile = $out.d
  deps = gcc
rule cc
  command = $zig cc $target -fPIC -O1 -DNDEBUG -DHAVE_UNISTD_H=1 $extra -MMD -MF $out.d -c $in -o $out
  depfile = $out.d
  deps = gcc
rule link
  command = $zig c++ $target -s $extra $in -o $out`];

function compile(file, flags = '', base = xlang, objectPrefix = prefix) {
  assert.match(file,/^[A-Za-z0-9_./+-]+\.c(pp)?$/);
  assert.ok(!file.includes('..'));
  const out = objectPrefix + (flags.includes('-DXMIND_REMOVAL_CRASH_CONTRACT') ? '-removal-' : flags.includes('-DXMIND_UNIFIED_EXECUTABLE') ? '-unified-' : '-') + file.replaceAll('/','_') + '.o';
  const rule = file.endsWith('.cpp') ? 'cpp' : 'cc';
  lines.push(`build ${out}: ${rule} ${base}/${file}\n  extra = ${flags}`);
  return out;
}
function link(target, objects, flags = '') {
  lines.push(`build ${target}: link ${objects.join(' ')}\n  extra = ${flags}`);
}

// Avoid the enormous unoptimized interpreter frame on nested imports.
// Lower only this translation unit with scalar replacement, without the
// expensive loop optimizer. This is a behavioral validation build.
const llvm = process.env.XMIND_GUEST_LLVM;
if (llvm) {
  assert.match(llvm,/^\/[a-zA-Z0-9_./+-]+$/);
  lines.push(`rule scalar
  command = ${llvm}/opt -passes=sroa,early-cse,simplifycfg $in -o $out.bc && ${llvm}/llc -O0 -filetype=obj -relocation-model=pic $out.bc -o $out`);
}
const objects = [...runtime,'modules/ctypes/ctypes_ffi.cpp'].map(file => {
  if (llvm && file.endsWith('/xlang_vm_loop.cpp')) {
    const bc = compile(file,'-DXLANG3_BUILD_SHARED -Xclang -disable-llvm-passes -flto=thin');
    const obj = prefix+'-scalar-loop.o';
    lines.push('build '+obj+': scalar '+bc);
    return obj;
  }
  const extra = file.endsWith('/xlang_vm_loop.cpp') ? ' -O0' : '';
  return compile(file,'-DXLANG3_BUILD_SHARED'+extra);
});
for (const file of fs.readdirSync(xlang+'/third_party/zlib').filter(f => f.endsWith('.c')))
  objects.push(compile('third_party/zlib/'+file));
for (const name of ['blocksort','huffman','crctable','randtable','compress','decompress','bzlib'])
  objects.push(compile('third_party/bzip2/'+name+'.c'));
// Zig links libc++ into each DSO. Keep each image’s internal references local
// to avoid freeing a locale object through another image’s runtime.
link('libxlang3_runtime.so',[...objects,'libffi.so.8'],'-shared -Wl,-Bsymbolic -Wl,-soname,libxlang3_runtime.so -Wl,-z,defs');
const sqlite = ['main','sqlite_package','sqlite_values','sqlite_handles']
  .map(name => compile('modules/sqlite/'+name+'.cpp'));
sqlite.push(compile('third_party/sqlite/sqlite3.c','-DSQLITE_THREADSAFE=1 -DSQLITE_OMIT_LOAD_EXTENSION=1'));
link('xlang_sqlite3.x3pkg.so',sqlite,'-shared -Wl,-Bsymbolic');

const flags = '-std=c++20 -fexperimental-library -DXMIND_OPENSSL_SECRETS ' +
  ['include','third_party','third_party/jsoncons/include'].map(dir => '-I'+app+'/Native/'+dir).join(' ');
const native = file => compile('Native/'+file, flags, app);
const libraries = ['agentflow_core','agentflow_models','agentflow_mcp_wire','agentflow_secrets','agentflow_json_schema'];
const core = libraries.flatMap(id => nativeBuild.split('add_library('+id+' STATIC ')[1].split(')')[0].trim().split(/\s+/));
core.push(...nativeBuild.split("target_sources(agentflow_models PRIVATE ")[1].split(")")[0].trim().split(/\s+/));
const common = [...core, 'src/linux_secret_protection.cpp'].map(native);
common.push('libxlang3_runtime.so','libcrypto.so.3');
for (const name of ['xlang_sqlite','repository','persistence_service']) {
  const test = native('tests/'+name+'_contract.cpp');
  link('linux-'+(name==='xlang_sqlite'?'sqlite':name),[test,...common],'-fexperimental-library -Wl,--gc-sections');
}
const waiter = native('src/permission_waiter.cpp');
link('linux-permission_waiter',[native('tests/permission_waiter_contract.cpp'),waiter,...common],
  '-fexperimental-library -Wl,--gc-sections');
const dispatch = [
  'src/posix_mcp_stdio.cpp','src/mcp_client.cpp',
  'src/mcp_tool_registry.cpp','src/posix_workspace_files.cpp','src/approved_workspace_edit.cpp',
  'src/path_ignore.cpp','src/path_glob.cpp','src/mcp_http_client.cpp',
  'src/mcp_oauth.cpp','src/curl_provider_transport.cpp'
].map(native).concat(waiter);
const httpFlags = flags + ' -I'+app+'/Native/third_party/cpp-httplib -I'+app+'/Native/third_party/yaml-cpp/include -DYAML_CPP_STATIC_DEFINE';
const http = file => compile('Native/'+file, httpFlags, app);
const yaml = fs.readdirSync(app+'/Native/third_party/yaml-cpp/src').filter(f=>f.endsWith('.cpp'))
  .map(file=>http('third_party/yaml-cpp/src/'+file));
const inbox = http('src/session_inbox.cpp');
link('linux-session_inbox',[native('tests/session_inbox_contract.cpp'),inbox,...common],
  '-fexperimental-library -Wl,--gc-sections');
const browserSession = http('src/browser_session.cpp');
const browserTest = compile('Native/tests/browser_session_contract.cpp',httpFlags+' -I'+app+'/Native/src',app);
link('linux-browser_session',[browserTest,browserSession],'-fexperimental-library -Wl,--gc-sections');
const handlers = [
  'src/http_server.cpp','src/agent_instructions.cpp',
  'src/a2a_task_control.cpp',
  'src/agent_permission_grants.cpp','src/authoring_document.cpp'
].map(http).concat(browserSession,inbox);
link('linux-mcp_dispatch',[http('tests/posix_mcp_dispatch_contract.cpp'),...dispatch,...handlers,
  ...yaml,...common,'libcurl.so.4'],'-fexperimental-library -Wl,--gc-sections');
link('linux-xmind_server',[http('apps/server_main.cpp'),...handlers,...yaml,...common],'-fexperimental-library -Wl,--gc-sections');
const cli = ['apps/cli_main.cpp','src/console_transport.cpp'].map(http);
const secrets = common.filter(f=>/_(local_auth|secret_protection|linux_secret_protection)\.cpp\.o$/.test(f));
link('linux-xmind_cli',[...cli,...secrets,'libcrypto.so.3'],'-fexperimental-library -Wl,--gc-sections');

// Exercise the combined POSIX entry point with the same runtime and journal.
const entry = [
  'xmind_main','cli_main','server_main','schema_worker_main','posix_web',
  'posix_agent','posix_provider_setup','posix_validation'
].map(name => compile('Native/apps/'+name+'.cpp',httpFlags+' -DXMIND_UNIFIED_EXECUTABLE',app));
const agent = [
  'skill_context','provider_profiles','provider_catalogue','agent_worker','xlang_python',
  'xlang_authoring_program','xlang_python_config','xmind_ipc_runtime','chat_provider',
  'gemini_provider','responses_context_transport'
].map(name => http('src/'+name+'.cpp'));
const unified = [...entry,...agent,cli[1],...dispatch,...handlers,...yaml,...common,'libcurl.so.4'];
const unifiedFlags = '-fexperimental-library -Wl,--gc-sections';
// Ninja escapes a dollar as $$ and the shell must pass $ORIGIN literally.
link('linux-xmind',unified,unifiedFlags+" -Wl,-rpath,'$$ORIGIN/../lib'");
// Never replace the normal executable or its object with the timeout peer.
const peer = compile('Native/apps/posix_agent.cpp',httpFlags+
  ' -DXMIND_UNIFIED_EXECUTABLE -DXMIND_LIVE_READ_TIMEOUT -include '+app+
  '/Native/tests/posix_read_timeout_peer.hpp',app,prefix+'-timeout');
const peerObjects = unified.map(file=>file.endsWith('_apps_posix_agent.cpp.o') ? peer : file);
assert.equal(peerObjects.filter(file=>file===peer).length,1);
link('linux-xmind-timeout-peer',peerObjects,unifiedFlags);
// Compile the removal fault-injection hooks only into the test executable.
const commands = ['tests/posix_commands_contract.cpp','src/posix_workspace_files.cpp',
  'apps/posix_validation.cpp'].map(file=>compile('Native/'+file,httpFlags+' -DXMIND_REMOVAL_CRASH_CONTRACT',app));
link('linux-commands',[...commands,agent.find(f=>f.endsWith('_skill_context.cpp.o')),
  ...dispatch.filter(f=>!f.endsWith('_posix_workspace_files.cpp.o')),...yaml,...common,'libcurl.so.4'],
  '-fexperimental-library -Wl,--gc-sections');
const tools = import.meta.dirname;
assert.match(tools,/^\/[a-zA-Z0-9_./+-]+$/);
link('linux-vue-command',[
  compile('linux-vue-command.cpp',httpFlags+' -I'+app+'/Native/apps -I'+app+'/Native/src',tools),
  entry.find(f=>f.endsWith('_posix_validation.cpp.o')),
  agent.find(f=>f.endsWith('_skill_context.cpp.o')),
  ...dispatch,...yaml,...common,'libcurl.so.4'
],'-fexperimental-library -Wl,--gc-sections');
const webModules = [];
function webModule(name, files, libs=[], options='') {
  const target = name+'.x3pkg.so';
  link(target,[...files.map(f=>compile('modules/'+f+'.cpp',options)),...libs],'-shared -Wl,-Bsymbolic');
  webModules.push(target);
}
webModule('xlang_json',['json/main','json/json_package','json/json_convert']);
webModule('xlang__ssl',['net/ssl_module'],['libssl.so.3','libcrypto.so.3']);
webModule('xlang__hashlib',['hashlib/hashlib_module'],['libcrypto.so.3']);
webModule('xlang__blake2',['hashlib/blake2_module']);
webModule('pydantic_core._pydantic_core',['pydantic_core/pydantic_core_module'],
  ['regex-cargo-target/aarch64-unknown-linux-gnu/release/libxlang3_pydantic_regex_bridge.a'],
  `-DXLANG3_PYDANTIC_CORE_VERSION='"2.50.1"'`);
lines.push('build linux-web-modules: phony '+webModules.join(' '));
lines.push("default linux-sqlite linux-repository linux-persistence_service linux-session_inbox linux-permission_waiter linux-browser_session linux-mcp_dispatch linux-xmind_server linux-xmind_cli");
fs.writeFileSync('linux-journal.ninja',lines.join('\n')+'\n');
