// Run against an idle private native owner. This reads the session catalogue
// and history without printing prompts, replies, provider details or secrets.
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {readSessionUsage} from './application-client-v1.mjs';
import observer from './vscode-observe-usage.cjs';

const require=createRequire(import.meta.url);
const [exe,root,extension]=process.argv.slice(2);
const port=Number(process.env.XMIND_BACKEND_PORT),token=process.env.XMIND_AUTH_TOKEN;
if(!exe||!root||!extension||!Number.isInteger(port)||port<1||port>65535||!token)
  throw Error('Specify executable, workspace and trusted extension directory with native port and token in the environment.');
const Ajv=require('../extensions/vscode/node_modules/ajv');
const validateUsage=new Ajv({strict:false}).compile(require('../doc/session-usage-v1.schema.json'));
const {BackendClient}=require(resolve(extension,'client.js'));
const client=new BackendClient('http://127.0.0.1:'+port,()=>token);
const options={program:resolve(exe),workspace:resolve(root),port,token,validateUsage,
  limits:true,timing:true,diagnostics:true};
const sessions=await client.sessions();
if(!sessions.length)throw Error('No sessions available for comparison.');
const totals={sessions:0,paged:0,turns:0,requests:0,contentStates:0};
for(const {id} of sessions){
  const report=await readSessionUsage(options,id);
  const page=await client.historyPage(id);
  // Only transcript messages are paginated. Totals must cover every turn.
  const turns=page.turn_metrics??[];
  totals.requests+=observer.compareUsage(turns,report);
  totals.turns+=turns.length;
  for(const turn of turns)totals.contentStates+=turn.requests.filter(r=>Object.hasOwn(r,'content_state')).length;
  if(page.has_more)totals.paged++;
  totals.sessions++;
}
if(!totals.requests)throw Error('Comparison requires at least one model request.');
console.log(JSON.stringify(totals));
