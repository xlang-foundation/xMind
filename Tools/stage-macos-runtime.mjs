// Offline development package. Do not distribute without release qualification.
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readlinkSync,renameSync,symlinkSync,unlinkSync,mkdirSync,lstatSync,readFileSync,writeFileSync,readdirSync,realpathSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildBrowserAssets} from '../views/browser/build.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const sha=data=>createHash('sha256').update(data).digest('hex');
function requireThat(ok,message){if(!ok)throw Error(message);}
function regular(path){
 const stat=lstatSync(path);
 requireThat(stat.isFile()&&stat.size<128*1024*1024&&realpathSync(path)===path,'Expected a regular package file at '+path);
 return readFileSync(path);
}
function inventory(path){
 const files={};
 function walk(dir){
  for(const name of readdirSync(join(path,dir)).sort()){
   const file=join(dir,name),full=join(path,file);
   if(file==='manifest.json')continue;
   const stat=lstatSync(full);
   // Finder can create view metadata after a verified bundle is opened.
   // Never skip a directory, executable or symlink with this name.
   if(name==='.DS_Store'){
    requireThat(stat.isFile()&&!(stat.mode&0o111),'Unsafe Finder metadata entry');
    continue;
   }
   if(stat.isDirectory())walk(file);
   else files[file]=sha(regular(full));
  }
 }
 walk('');
 return files;
}
function checkMachO(program){
 const rpaths=execFileSync('/usr/bin/otool',['-l',program],{encoding:'utf8'});
 return [...rpaths.matchAll(/cmd LC_RPATH\s+cmdsize \d+\s+path (.+) \(offset \d+\)/g)].map(m=>m[1]);
}
const desktop='bin/xmind_desktop_mcp';
function checkDesktop(program,peer){
 const stat=lstatSync(peer);
 requireThat((stat.mode&0o122)===0o100&&(stat.uid===process.geteuid()||stat.uid===0)&&
   stat.size>0&&stat.size<=32*1024*1024,'Unsafe desktop peer permissions or size');
 const digest=sha(regular(peer));
 requireThat(regular(program).includes(Buffer.from(digest)),'Desktop peer does not match the runtime build');
 requireThat(!checkMachO(peer).length,'Unexpected desktop peer lookup path');
 execFileSync('/usr/bin/codesign',['--verify','--strict',peer]);
 return digest;
}
function verify(path,expected){
 const bytes=regular(join(path,'manifest.json'));
 if(expected!==undefined)requireThat(sha(bytes)===expected,'Unexpected package manifest digest');
 const manifest=JSON.parse(bytes);
 requireThat(manifest.schema===1&&manifest.platform==='darwin'&&manifest.arch===process.arch,'Unexpected runtime platform');
 const files=inventory(path);
 requireThat(JSON.stringify(files)===JSON.stringify(manifest.files),'Package inventory changed');
 for(const required of ['bin/xmind','lib/libxlang3_runtime.dylib','modules/xlang_sqlite3.x3pkg.dylib','web/xmind_web.py','assets/index.html','stdlib/asyncio/__init__.py','packages/fastapi/__init__.py'])
  requireThat(files[required],'Missing '+required);
 const exe=join(path,'bin/xmind');
 // Older development packages predate the desktop peer. Keep them usable
 // for rollback, but a declared peer must match both inventory and binary.
 if(manifest.desktop_sha256!==undefined||files[desktop]){
  requireThat(files[desktop]&&manifest.desktop_sha256===files[desktop]&&
    checkDesktop(exe,join(path,desktop))===files[desktop],'Invalid desktop peer');
 }
 requireThat((lstatSync(exe).mode&0o100)!==0,'Runtime is not executable');
 requireThat(JSON.stringify(checkMachO(exe))===JSON.stringify(['@executable_path/../lib']),'Incorrect runtime lookup path');
 execFileSync('/usr/bin/codesign',['--verify','--strict',exe]);
 for(const name of Object.keys(files).filter(n=>n==='bin/xmind'||n===desktop||n.endsWith('.dylib'))){
  const file=join(path,name);
  if(name.endsWith('.dylib'))for(const rpath of checkMachO(file))
   requireThat(['@loader_path/.','@loader_path/lib','@loader_path/../lib'].includes(rpath),'External lookup path in '+name);
  const deps=execFileSync('/usr/bin/otool',['-arch',process.arch,'-L',file],{encoding:'utf8'});
  for(const line of deps.trimEnd().split('\n').slice(1)){
   const dep=line.trim().split(' (compatibility version')[0];
   if(/^\/(usr\/lib|System\/Library)\//.test(dep))continue;
   const relative=dep.match(/^@rpath\/([^/]+\.dylib)$/)?.[1];
   requireThat(relative&&(files['lib/'+relative]||name==='modules/'+relative),'External dependency in '+name+': '+dep);
  }
 }
 requireThat(bytes.equals(regular(join(path,'manifest.json'))),'Manifest changed during verification');
 console.log('Verified',Object.keys(files).length,'files, manifest SHA-256',sha(bytes));
}
// Optional offline inputs for SDKs that predate the pinned web release.
// Only copy Python sources and metadata from the hash-pinned wheels.
const webWheels=[
 ['fastapi-0.143.0','fastapi','3e9395fd35276425b61b516a31fdd7c77fe2af83e41b4da22e30696fb1304c5d'],
 ['opentelemetry_api-1.44.0','opentelemetry','94b98c893a91b88657eaac1e3ba89618cdb85be6918196705354f34728b2cdef']
];
function collectWheels(directory,sources,output){
 for(const [distribution,module,hash] of webWheels){
  const file=join(directory,distribution+'-py3-none-any.whl');
  requireThat(sha(regular(file))===hash,'Wheel hash mismatch for '+distribution);
  sources.set(file,hash);
  const metadata=distribution+'.dist-info/';
  const entries=execFileSync('/usr/bin/unzip',['-Z1',file],{encoding:'utf8'}).trimEnd().split('\n');
  for(const entry of entries){
   requireThat(/^[A-Za-z0-9_./-]+$/.test(entry)&&entry.split('/').every(part=>part&&part!=='.'&&part!=='..'),'Unexpected wheel path');
   let target;
   if(entry.startsWith(module+'/')&&entry.endsWith('.py'))target='packages/'+entry;
   else if(entry===metadata+'licenses/LICENSE')target='licenses/'+module+'/LICENSE';
   else if(['METADATA','entry_points.txt'].some(name=>entry===metadata+name))target='packages/'+entry;
   else continue;
   requireThat(!output.has(target),'Duplicate wheel entry '+entry);
   output.set(target,execFileSync('/usr/bin/unzip',['-p',file,entry]));
  }
  requireThat(output.has('licenses/'+module+'/LICENSE')&&output.has('packages/'+metadata+'METADATA'),'Incomplete wheel '+distribution);
 }
}
async function stage(program,sdk,out,sslLicense,wheels){
 const sources=new Map(),output=new Map();
 const add=(src,dest)=>{
  requireThat(!output.has(dest),'Duplicate destination '+dest);
  const bytes=regular(src);
  sources.set(src,sha(bytes));output.set(dest,bytes);
 };
 function collect(folder,prefix,accept){
  function visit(dir){
   for(const item of readdirSync(join(folder,dir),{withFileTypes:true})){
    if(item.name.startsWith('.')||item.name==='__pycache__')continue;
    const name=join(dir,item.name);
    if(!accept(name,item.isDirectory()))continue;
    if(item.isDirectory())visit(name);
    else add(join(folder,name),join(prefix,name));
   }
  }
  visit('');
 }
 const originalRpaths=checkMachO(program);
 requireThat(originalRpaths.length===1&&realpathSync(originalRpaths[0])===sdk,'Build must use the selected xlang3 SDK');
 add(program,'bin/xmind');
 const peer=join(dirname(program),'xmind_desktop_mcp');
 const desktop_sha256=checkDesktop(program,peer);
 add(peer,desktop);
 add(join(sdk,'libxlang3_runtime.dylib'),'lib/libxlang3_runtime.dylib');
 for(const name of ['libcrypto.3.dylib','libssl.3.dylib'])add(join(sdk,'lib',name),'lib/'+name);
 for(const name of ['xlang_sqlite3','xlang__hashlib','xlang__ssl','xlang__blake2','_zstd','xlang_yaml','pydantic_core._pydantic_core']){
  const file='modules/'+name+'.x3pkg.dylib';add(join(sdk,file),file);
 }
 const stdlib=join(sdk,'lib/python3.14');
 collect(stdlib,'stdlib',(n,dir)=>dir?!/^(?:test|site-packages|lib-dynload|idlelib|tkinter|ensurepip|config-.*)$/.test(n):n.endsWith('.py')&&!n.startsWith('_sysconfigdata'));
 // Embedded imports consult sysconfig. Build-machine compiler paths are unusable here.
 const config='_sysconfigdata__darwin_darwin.py',target='stdlib/'+config;
 add(join(stdlib,config),target);
 const cleaned=output.get(target).toString().replace(/\/Users\/[^/\s]+\/cantorai-ci\/out\//g,'/nonexistent/xmind-build/');
 requireThat(!/\/(Users|private|Volumes)\//.test(cleaned),'Unexpected local path in sysconfig');
 output.set(target,Buffer.from('# Modified for xMind to omit absolute CI build paths.\n'+cleaned));
 const web=join(sdk,'lib/worldsense-site-packages');
 if(wheels)collectWheels(wheels,sources,output);
 for(const name of ['fastapi','starlette','uvicorn','click','h11','anyio','idna','pydantic','pydantic_core','annotated_types','annotated_doc','typing_extensions','typing_inspection']){
  if(wheels&&name==='fastapi')continue;
  const dir=name==='pydantic_core'?join(sdk,'modules'):web;
  if(name==='typing_extensions')add(join(web,name+'.py'),'packages/'+name+'.py');
  else collect(join(dir,name),'packages/'+name,(n,folder)=>folder||n.endsWith('.py'));
  const infos=readdirSync(dir).filter(n=>n.startsWith(name+'-')&&n.endsWith('.dist-info'));
  requireThat(infos.length===1,'Expected one distribution for '+name);
  add(join(dir,infos[0],'METADATA'),'packages/'+infos[0]+'/METADATA');
  const licenseInfo=name==='pydantic_core'?'pydantic_core-2.50.1.dist-info':infos[0];
  collect(join(web,licenseInfo),'licenses/'+name,(n,folder)=>folder?n==='licenses':/^(licenses\/|LICENSE|NOTICE|COPYING)/i.test(n));
  requireThat([...output.keys()].some(k=>k.startsWith('licenses/'+name+'/')),'Missing license for '+name);
 }
 for(const name of ['xmind_web.py','xmind_web_routes.json'])add(join(root,'views/browser',name),'web/'+name);
 add(join(root,'LICENSE'),'licenses/xMind.txt');
 add(join(root,'../xlang3/LICENSE'),'licenses/xlang3.txt');
 add(join(root,'../xlang3/third_party/zstd-1.5.7/LICENSE'),'licenses/zstd.txt');
 add(join(stdlib,'LICENSE.txt'),'licenses/stdlib.txt');
 add(sslLicense,'licenses/OpenSSL.txt');
 for(const name of ['abseil-cpp','re2','cpp-httplib','yaml-cpp','jsoncons','nlohmann']){
  add(join(root,'Native/third_party',name,name==='nlohmann'?'LICENSE.MIT':'LICENSE'),'licenses/'+name+'.txt');
 }
 const differences=[];
 for(const match of readFileSync(join(root,'views/browser/requirements-web.txt'),'utf8').matchAll(/^([\w-]+)==(\S+)/gm)){
  const name=match[1].replaceAll('-','_'),expected=match[2];
  const metadata=[...output.keys()].find(n=>n.startsWith('packages/'+name+'-')&&n.endsWith('/METADATA'));
  const actual=output.get(metadata).toString().match(/^Version: (\S+)/m)?.[1];
  if(expected!==actual)differences.push({name,expected,actual});
 }
 if(wheels)requireThat(!differences.length,'Pinned package still has web dependency differences');
 mkdirSync(out,{mode:0o700});
 for(const [file,bytes] of output){
  const path=join(out,file);mkdirSync(dirname(path),{recursive:true});
  writeFileSync(path,bytes,{flag:'wx',mode:file==='bin/xmind'||file===desktop||file.endsWith('.dylib')?0o755:0o644});
 }
 const exe=join(out,'bin/xmind');
 execFileSync('/usr/bin/install_name_tool',['-rpath',originalRpaths[0],'@executable_path/../lib',exe]);
 execFileSync('/usr/bin/codesign',['--force','--sign','-',exe]);
 await buildBrowserAssets(join(out,'assets'));
 for(const [source,hash] of sources)requireThat(sha(regular(source))===hash,'Input changed during staging');
 const manifest={schema:1,platform:'darwin',arch:process.arch,qualification:'development',desktop_sha256,differences,files:inventory(out)};
 writeFileSync(join(out,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
 console.log('Development build. Web dependency differences',differences);
 verify(out);
}
// Only manage a symlink in a user-owned executable directory. Keep both
// package trees and all application data outside the activation operation.
function activate(directory,previous,next,expected){
 requireThat(directory&&previous!==''&&next!==''&&(!previous||!next||previous!==next),
   'Specify a bin directory and distinct, nonempty package paths');
 const bin=realpathSync(directory),owner=lstatSync(bin);
 requireThat(owner.isDirectory()&&owner.uid===process.getuid()&&!(owner.mode&0o022),
   'Use a user-owned bin directory without group or public write access');
 const link=join(bin,'xmind'),lock=link+'.activate.lock';
 const prior=previous&&join(realpathSync(previous),'bin/xmind');
 const root=next&&realpathSync(next);
 const target=root&&join(root,'bin/xmind');
 requireThat(!prior||prior!==target,'Already selected this package');
 if(target){
  requireThat(/^[0-9a-f]{64}$/.test(expected),'Expected a trusted SHA-256 digest');
  verify(root,expected);
 }
 const staging=link+'.'+randomUUID();
 writeFileSync(lock,String(process.pid),{flag:'wx',mode:0o600});
 try{
  if(!prior){
   // symlink fails atomically if a launcher or dangling link already exists.
   symlinkSync(target,link);
  }else{
   const check=()=>requireThat(lstatSync(link).isSymbolicLink()&&readlinkSync(link)===prior,
     'Installed xmind launcher differs from the specified previous package');
   check();
   if(!target)unlinkSync(link);
   else{
    symlinkSync(target,staging);
    try{check();renameSync(staging,link);}
    catch(error){unlinkSync(staging);throw error;}
   }
  }
 }finally{unlinkSync(lock);}
}
requireThat(process.platform==='darwin','This staging tool requires macOS');
const [mode,...args]=process.argv.slice(2);
if(mode==='verify'&&[1,2].includes(args.length))verify(realpathSync(args[0]),args[1]);
else if(mode==='activate'&&[3,4].includes(args.length))activate(args[0],args[3],args[1],args[2]);
else if(mode==='deactivate'&&args.length===2)activate(args[0],args[1]);
else if(mode==='stage'&&[4,5].includes(args.length))await stage(realpathSync(args[0]),realpathSync(args[1]),resolve(args[2]),realpathSync(args[3]),args.length===5?realpathSync(args[4]):undefined);
else throw Error('Expected stage EXECUTABLE SDK NEW_DIRECTORY OPENSSL_LICENSE [WHEEL_DIRECTORY] or verify DIRECTORY [SHA256] or activate BIN_DIR PACKAGE SHA256 [PREVIOUS_PACKAGE] or deactivate BIN_DIR PACKAGE');
