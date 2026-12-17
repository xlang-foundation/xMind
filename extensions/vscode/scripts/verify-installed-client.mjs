// Compare a trusted, hash-pinned external VSIX with the installed profile.
// Never load extension code during comparison.
import {createHash} from 'node:crypto';
import {readFile,readdir,realpath} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {buffer} from 'node:stream/consumers';
import {createRequire} from 'node:module';
const yauzl=createRequire(import.meta.url)('yauzl');

async function inventory(root,dir='',files=new Map()){
  for(const item of await readdir(join(root,dir),{withFileTypes:true})){
    const name=dir?dir+'/'+item.name:item.name;
    if(item.isDirectory())await inventory(root,name,files);
    else if(item.isFile())files.set(name,join(root,name));
    else throw Error('Non-regular installed entry '+name);
  }
  return files;
}

export async function verifyInstalled(archive,sha256,installed){
  if(!archive||!installed||!/^([a-f0-9]{64})$/.test(sha256))
    throw Error('Expected VSIX path, SHA-256 from the build and installed extension directory');
  const bytes=await readFile(archive);
  if(createHash('sha256').update(bytes).digest('hex')!==sha256)throw Error('Archive digest mismatch');
  const pending=await inventory(await realpath(installed));
  const zip=await yauzl.fromBufferPromise(bytes);
  let version,target,files=0;
  try{
    for await(const entry of zip.eachEntry()){
      if(entry.fileName==='[Content_Types].xml')continue;
      const name=entry.fileName==='extension.vsixmanifest'?'.vsixmanifest':entry.fileName.replace(/^extension\//,'');
      if(!pending.has(name))throw Error('Missing or duplicate installed file '+name);
      const actual=await readFile(pending.get(name));
      pending.delete(name);
      const expected=await buffer(await zip.openReadStreamPromise(entry));
      if(name==='package.json'){
        const manifest=JSON.parse(actual);
        delete manifest.__metadata;
        if(!isDeepStrictEqual(manifest,JSON.parse(expected)))throw Error('Installed manifest mismatch');
        version=manifest.version;
      }else if(!actual.equals(expected))throw Error('Installed bytes differ for '+name);
      if(name==='.vsixmanifest')target=expected.toString().match(/TargetPlatform="([^"]+)"/)?.[1];
      else files++;
    }
  }finally{zip.close();}
  if(pending.size)throw Error('Unexpected installed file '+pending.keys().next().value);
  if(!version||!target)throw Error('Missing installation metadata');
  return {target,version,files,sha256};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)
  console.log(JSON.stringify(await verifyInstalled(...process.argv.slice(2))));
