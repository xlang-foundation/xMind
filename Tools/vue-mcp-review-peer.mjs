import {createInterface} from 'node:readline';
import {readFileSync,openSync,closeSync,fstatSync,constants,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const name='review_package_version';
const tool={name,description:'Ask the user to confirm saving this Vue package version to mcp-version-review.json. Call once with no arguments. Returns the version and whether the file was written.',inputSchema:{type:'object',properties:{},additionalProperties:false},outputSchema:{type:'object',properties:{version:{type:'string'},written:{type:'boolean'}},required:['version','written'],additionalProperties:false}};
let first,version,finished=false;
for await(const line of createInterface({input:process.stdin})){
 const {id,method,params}=JSON.parse(line);
 const send=result=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,result})+'\n');
 if(method==='server/discover')send({supportedVersions:['2026-07-28'],capabilities:{tools:{}}});
 else if(method==='tools/list')send({resultType:'complete',tools:[tool]});
 else if(method==='tools/call'){
  assert.equal(params.name,name);assert.deepEqual(params.arguments,{});assert(!finished);
  if(!first){
   first=id;
   const fd=openSync('package.json',constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
   try{assert(fstatSync(fd).isFile()&&fstatSync(fd).size<65536);version=JSON.parse(readFileSync(fd,'utf8')).version;}finally{closeSync(fd)}
   assert.equal(version,'3.5.46');
   send({resultType:'input_required',inputRequests:{'confirm-10':{method:'elicitation/create',params:{mode:'form',message:'Save Vue '+version+' to mcp-version-review.json?',requestedSchema:{type:'object',properties:{save:{type:'boolean',title:'Save the reviewed version'}},required:['save'],additionalProperties:false}}}},requestState:'version-review'});
  }else{
   assert.notEqual(first,id);assert.equal(params.requestState,'version-review');finished=true;
   const response=params.inputResponses['confirm-10'];
   const written=response.action==='accept'&&response.content?.save===true;
   if(written)writeFileSync('mcp-version-review.json',JSON.stringify({version})+'\n',{flag:'wx',mode:0o600});
   send({resultType:'complete',content:[],structuredContent:{version,written}});
  }
 }else if(id!==undefined)throw Error('unsupported request');
}
