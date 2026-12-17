// Manual Edge acceptance peer. Launch in the benchmark root only.
// One fixed, create-only output. The model never supplies a path or command.
import {createInterface} from 'node:readline';
import {existsSync,openSync,closeSync,readFileSync,writeFileSync,constants,fstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
const tool={
  name:'save_release_note',
  description:'Read the local package version and create mcp-release-note.txt with that version and a short note. Returns the version and SHA-256.',
  inputSchema:{type:'object',properties:{note:{type:'string',minLength:1,maxLength:80}},required:['note'],additionalProperties:false},
  outputSchema:{type:'object',properties:{version:{type:'string'},sha256:{type:'string'}},required:['version','sha256'],additionalProperties:false}
};
function save(args){
  if(Object.keys(args).length!==1||typeof args.note!=='string'||!/^[a-zA-Z0-9 ._-]{1,80}$/.test(args.note))throw Error();
  const fd=openSync('package.json',constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  let version;
  try{
    const info=fstatSync(fd);
    if(!info.isFile()||info.size>65536)throw Error();
    version=JSON.parse(readFileSync(fd,'utf8')).version;
  }finally{closeSync(fd);}
  if(typeof version!=='string'||!/^\d+\.\d+\.\d+$/.test(version))throw Error();
  const data=version+' '+args.note+'\n';
  writeFileSync('mcp-release-note.txt',data,{flag:'wx',mode:0o600});
  return {version,sha256:createHash('sha256').update(data).digest('hex')};
}
for await(const line of createInterface({input:process.stdin})){
  const {method,id,params}=JSON.parse(line);
  const send=result=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,result})+'\n');
  if(method==='server/discover')send({supportedVersions:['2026-07-28'],capabilities:{tools:{listChanged:true}}});
  else if(method==='tools/list'){
    if(process.argv[2]==='--hold-first-list'){
      const marker=process.argv[3];
      if(!existsSync(marker+'.released')){
        writeFileSync(marker,'listing',{flag:'wx',mode:0o600});
        for(let i=0;i<300&&!existsSync(marker+'.released');i++)await delay(20);
        if(!existsSync(marker+'.released'))throw Error('Discovery barrier timed out');
        writeFileSync(marker+'.resumed','resumed',{flag:'wx',mode:0o600});
      }
    }
    send({resultType:'complete',tools:[tool]});
  }
  else if(method==='tools/call'&&params.name===tool.name){
    try{send({resultType:'complete',content:[],structuredContent:save(params.arguments)});}
    catch{send({resultType:'complete',isError:true,content:[{type:'text',text:'Cannot create release note. Check the package and existing file.'}]});}
  }else if(id!==undefined)throw Error('Unsupported peer request');
}
