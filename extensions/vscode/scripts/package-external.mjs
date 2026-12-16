// Build an editor client for an independently installed native server.
// The Windows managed package keeps its own runtime staging and verification.
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readFile,realpath,rm,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const root=await realpath(fileURLToPath(new URL('../',import.meta.url)));
const targets=['darwin-arm64','darwin-x64','linux-arm64','linux-x64'];
const files=[
  'LICENSE','README.md','backend-auth.js','browser-view.js','client.js','edit-review.js',
  'editor-selection.js','extension.js','git-changes-tree.js','language-server-editor.js',
  'native-runtime.js','patch-review.js','terminal.js','webview.js','workspace-backend.js',
  'media/chat.css','media/chat.js','media/xmind.svg','browser-runtime/assets/patch-review.js',
  'node_modules/marked/lib/marked.umd.js','node_modules/marked/LICENSE',
  'node_modules/dompurify/dist/purify.min.js','node_modules/dompurify/LICENSE',
  'node_modules/dompurify/LICENSE-MPL'
];
export function clientManifest(source,version=source.version){
  if(typeof version!=='string'||! /^(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/.test(version))
    throw Error('Expected a numeric major.minor.patch package version');
  const manifest=structuredClone(source);
  manifest.version=version;
  delete manifest.scripts;
  delete manifest.devDependencies;
  manifest.dependencies={marked:source.dependencies.marked,dompurify:source.dependencies.dompurify};
  manifest.description='Connect VS Code to a separately running local xMind server for the opened folder.';
  const mode=manifest.contributes.configuration.properties['agentflow.backendMode'];
  mode.default='external';
  mode.enum=['external'];
  mode.description='This package connects to an existing local xMind server. Configure its origin in agentflow.backendUrl.';
  return manifest;
}
async function input(name){
  const path=join(root,name);
  if(await realpath(path)!==path)throw Error('Noncanonical package input '+name);
  return readFile(path);
}
async function verify(buffer,expected,target){
  const yauzl=require('yauzl');
  const zip=await new Promise((ok,fail)=>yauzl.fromBuffer(buffer,{lazyEntries:true},(e,z)=>e?fail(e):ok(z)));
  const missing=new Set([...expected.keys(),'extension.vsixmanifest','[Content_Types].xml']);
  try{
    await new Promise((ok,fail)=>{
      zip.on('error',fail);
      zip.on('end',ok);
      zip.on('entry',entry=>{
        const name=entry.fileName;
        if(!missing.delete(name))return fail(Error('Unexpected or duplicate VSIX entry '+name));
        zip.openReadStream(entry,async(error,stream)=>{
          if(error)return fail(error);
          try{
            const chunks=[];
            for await(const chunk of stream)chunks.push(chunk);
            const data=Buffer.concat(chunks);
            if(name==='extension.vsixmanifest'&&!data.toString().includes('TargetPlatform="'+target+'"'))
              throw Error('VSIX platform does not match '+target);
            if(expected.has(name)&&!data.equals(expected.get(name)))throw Error('VSIX content changed '+name);
            zip.readEntry();
          }catch(e){fail(e);}
        });
      });
      zip.readEntry();
    });
    if(missing.size)throw Error('Missing VSIX entries '+[...missing].join(', '));
  }finally{zip.close();}
}
export async function build(target,output,version){
  if(!targets.includes(target)||!output?.endsWith('.vsix'))throw Error('Expected a macOS or Linux target and an output .vsix path');
  const destination=resolve(output);
  // macOS exposes /private/var through /var. npm resolves its working
  // directory, so VSCE must calculate relative paths from the same root.
  const stage=await mkdtemp(join(await realpath(dirname(destination)),'.xmind-vsix-'));
  try{
    const expected=new Map();
    const manifest=clientManifest(JSON.parse(await input('package.json')),version);
    for(const name of [...files,'package.json','.vscodeignore','node_modules/marked/package.json','node_modules/dompurify/package.json']){
      const data=name==='browser-runtime/assets/patch-review.js'?require('./review-asset.cjs')():
        name==='package.json'?Buffer.from(JSON.stringify(manifest,null,2)+'\n'):await input(name);
      await mkdir(dirname(join(stage,name)),{recursive:true});
      await writeFile(join(stage,name),data);
      const archiveName=name==='README.md'?'readme.md':name==='LICENSE'?'LICENSE.txt':name;
      if(name==='package.json'||files.includes(name))expected.set('extension/'+archiveName,data);
    }
    const packagePath=join(stage,'client.vsix');
    await require('@vscode/vsce').createVSIX({cwd:stage,packagePath,target,useYarn:false,rewriteRelativeLinks:false});
    const bytes=await readFile(packagePath);
    await verify(bytes,expected,target);
    await writeFile(destination,bytes,{flag:'wx'});
    // File bytes were verified against the archive above. Hash sorted names
    // and fixed-width content digests independently of ZIP timestamps,
    // compression and the target-specific VSIX manifest.
    const client=createHash('sha256');
    for(const name of [...expected.keys()].sort())
      client.update(name+'\0').update(createHash('sha256').update(expected.get(name)).digest());
    return {target,version:manifest.version,files:expected.size,
      sha256:createHash('sha256').update(bytes).digest('hex'),clientSha256:client.digest('hex')};
  }finally{await rm(stage,{recursive:true,force:true});}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)
  console.log(JSON.stringify(await build(...process.argv.slice(2))));
