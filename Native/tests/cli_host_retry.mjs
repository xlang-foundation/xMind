// One independent parent application. Only the fixture's lost-reply path
// is expected here. Receiving any event would violate that scenario.
import {DatabaseSync} from 'node:sqlite';
import {applicationStore} from '../../Tools/application-store-v1.mjs';

const [file,workspace,program,port,id]=process.argv.slice(2);
const db=new DatabaseSync(file);
try{
 const host=applicationStore(db,{backend:'fixture',caller:'parent',workspace,validate:()=>false});
 const result=await host.retryBusy({program,port:Number(port),token:process.env.XMIND_AUTH_TOKEN,
   signal:AbortSignal.timeout(10000)},id);
 console.log(JSON.stringify(result));
}catch(error){
 if(error.message==='No confirmed capacity rejection')console.log(JSON.stringify({claimed:false}));
 else throw error;
}finally{db.close();}
