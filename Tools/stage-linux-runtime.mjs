// Assemble trusted, prebuilt Linux components into an offline development
// package. The manifest digest must travel separately from the package.
import {createHash} from 'node:crypto';
import {lstatSync,mkdirSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs';
import {basename,dirname,join,resolve,sep} from 'node:path';
import {activate} from './activate-posix-runtime.mjs';

function requireThat(ok,message){if(!ok)throw Error(message);}
const sha=data=>createHash('sha256').update(data).digest('hex');
const machine={arm64:183,x64:62}[process.arch];
requireThat(process.platform==='linux'&&machine,'Expected Linux ARM64 or x64');
const peer='bin/xmind_desktop_mcp',app='bin/xmind';
const roots=new Set(['bin','modules','lib','assets','web','stdlib','packages','licenses']);
const required=[app,'lib/libxlang3_runtime.so','modules/xlang_sqlite3.x3pkg.so',
 'web/xmind_web.py','assets/index.html','stdlib/asyncio/__init__.py','packages/fastapi/__init__.py'];

function checkMode(stat){
 requireThat((stat.uid===process.getuid()||stat.uid===0)&&!(stat.mode&0o7022),'Unsafe package ownership or permissions');
}
function regular(path,installed){
 const stat=lstatSync(path);
 requireThat(stat.isFile()&&stat.size<256*1024*1024&&stat.nlink===1,'Expected a regular file at '+path);
 if(installed)checkMode(stat);
 return readFileSync(path);
}
function inventory(root,out){
 const files=Object.create(null);
 function walk(relative){
  const dir=join(root,relative);
  if(!out)checkMode(lstatSync(dir));
  for(const entry of readdirSync(dir).sort()){
   const name=join(relative,entry),path=join(root,name);
   if(!relative&&name==='manifest.json'&&!out)continue;
   const stat=lstatSync(path);
   if(!relative)requireThat(roots.has(entry)&&stat.isDirectory(),'Unexpected component '+name);
   if(relative==='bin')requireThat(name===app||name===peer,'Unexpected executable '+name);
   if(stat.isDirectory()){
    if(out)mkdirSync(join(out,name),{mode:0o755});
    walk(name);
    continue;
   }
   const data=regular(path,!out);
   const executable=name===app||name===peer;
   if(executable||/\.so(\.\d+)*$/.test(name)){
    requireThat(data.length>=64&&data.readUInt32BE(0)===0x7f454c46&&data[4]===2&&data[5]===1&&
      data.readUInt16LE(18)===machine,'Wrong Linux image '+name);
   }
   if(!out&&executable)requireThat(stat.mode&0o100,'Missing execute permission on '+name);
   files[name]=sha(data);
   if(out)writeFileSync(join(out,name),data,{mode:executable?0o755:0o644,flag:'wx'});
  }
 }
 walk('');
 for(const file of required)requireThat(files[file]&&lstatSync(join(root,file)).size>0,'Missing package file '+file);
 const main=regular(join(root,app),!out);
 if(main.includes('xmind_desktop_mcp'))requireThat(files[peer],'Missing desktop peer');
 if(files[peer]){
  requireThat(lstatSync(join(root,peer)).size<=32*1024*1024&&main.includes(files[peer]),
    'Desktop peer does not match xmind');
 }
 return files;
}
function manifest(files){
 return JSON.stringify({schema:1,platform:'linux',arch:process.arch,qualification:'development',
   desktop_sha256:files[peer],files})+'\n';
}
function verify(root,expected){
 const bytes=regular(join(root,'manifest.json'),true);
 requireThat(sha(bytes)===expected,'Manifest digest mismatch');
 requireThat(bytes.equals(Buffer.from(manifest(inventory(root)))),'Package inventory mismatch');
}
function stage(source,destination){
 const root=realpathSync(source),out=join(realpathSync(dirname(resolve(destination))),basename(resolve(destination)));
 requireThat(!out.startsWith(root+sep)&&lstatSync(root).isDirectory(),'Expected distinct input and output directories');
 mkdirSync(out,{mode:0o755});
 const text=manifest(inventory(root,out));
 writeFileSync(join(out,'manifest.json'),text,{flag:'wx',mode:0o644});
 const digest=sha(text);
 verify(out,digest);
 console.log(digest);
}

const [mode,...args]=process.argv.slice(2);
if(mode==='stage'&&args.length===2)stage(...args);
else if(mode==='verify'&&args.length===2)verify(realpathSync(args[0]),args[1]);
else if(mode==='activate'&&[3,4].includes(args.length))activate(verify,args[0],args[3],args[1],args[2]);
else if(mode==='deactivate'&&args.length===2)activate(verify,args[0],args[1]);
else throw Error('Expected stage PAYLOAD NEW_DIRECTORY, verify PACKAGE SHA256, activate BIN_DIR PACKAGE SHA256 [PREVIOUS_PACKAGE] or deactivate BIN_DIR PACKAGE');
