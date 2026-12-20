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

function compile(file, flags = '', base = xlang) {
  assert.match(file,/^[A-Za-z0-9_./+-]+\.c(pp)?$/);
  assert.ok(!file.includes('..'));
  const out = prefix + '-' + file.replaceAll('/','_') + '.o';
  const rule = file.endsWith('.cpp') ? 'cpp' : 'cc';
  lines.push(`build ${out}: ${rule} ${base}/${file}\n  extra = ${flags}`);
  return out;
}
function link(target, objects, flags = '') {
  lines.push(`build ${target}: link ${objects.join(' ')}\n  extra = ${flags}`);
}

const objects = [...runtime,'modules/ctypes/ctypes_ffi.cpp'].map(file => {
  // LLVM's cross-target optimizer spends minutes in LICM and GVN on the
  // interpreter loop. This guest checks behavior, never performance.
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
const dispatch = [
  'src/posix_mcp_stdio.cpp','src/mcp_client.cpp',
  'src/mcp_tool_registry.cpp','src/posix_workspace_files.cpp','src/approved_workspace_edit.cpp',
  'src/path_ignore.cpp','src/path_glob.cpp','src/permission_waiter.cpp','src/mcp_http_client.cpp',
  'src/mcp_oauth.cpp','src/curl_provider_transport.cpp'
].map(native);
const httpFlags = flags + ' -I'+app+'/Native/third_party/cpp-httplib -I'+app+'/Native/third_party/yaml-cpp/include -DYAML_CPP_STATIC_DEFINE';
const http = file => compile('Native/'+file, httpFlags, app);
const yaml = fs.readdirSync(app+'/Native/third_party/yaml-cpp/src').filter(f=>f.endsWith('.cpp'))
  .map(file=>http('third_party/yaml-cpp/src/'+file));
const handlers = [
  'src/http_server.cpp','src/agent_instructions.cpp',
  'src/browser_session.cpp','src/session_inbox.cpp','src/a2a_task_control.cpp',
  'src/agent_permission_grants.cpp','src/authoring_document.cpp'
].map(http);
link('linux-mcp_dispatch',[http('tests/posix_mcp_dispatch_contract.cpp'),...dispatch,...handlers,
  ...yaml,...common,'libcurl.so.4'],'-fexperimental-library -Wl,--gc-sections');
link('linux-xmind_server',[http('apps/server_main.cpp'),...handlers,...yaml,...common],'-fexperimental-library -Wl,--gc-sections');
const cli = ['apps/cli_main.cpp','src/console_transport.cpp'].map(http);
const secrets = common.filter(f=>/_(local_auth|secret_protection|linux_secret_protection)\.cpp\.o$/.test(f));
link('linux-xmind_cli',[...cli,...secrets,'libcrypto.so.3'],'-fexperimental-library -Wl,--gc-sections');
fs.writeFileSync('linux-journal.ninja',lines.join('\n')+'\n');
