// Real Vue source, disposable callers and a concurrent edit. Only xMind
// proposes and applies the two reviewed changes in the existing workspace.
import assert from "node:assert/strict";
import {closeSync,constants,fstatSync,openSync,readFileSync,realpathSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {runInNewContext} from "node:vm";

const scope="packages/shared",vue=scope+"/src/makeMap.ts";
const lib=scope+"/xmind 数量.cjs",consumer=scope+"/xmind price.cjs",ignored=scope+"/xmind-preview.log";
const before="function xmindPreviewTotal(n) {\r\n  return n * 2;\r\n}\r\nmodule.exports = xmindPreviewTotal;\r\n";
const after=before.replace("* 2","* 3");
const caller="const xmindPreviewTotal = require('./xmind 数量.cjs');\r\nmodule.exports = n => xmindPreviewTotal(n) + 1;\r\n";
const note="// Preserve this concurrent edit.\r\n";
const updated=caller+note,final=updated.replace(" + 1"," + 2");
const prompts=[
  "Find the definition and uses of xmindPreviewTotal across packages. Inspect Vue's makeMap function too. Summarize what each does.",
  "Change the multiplier to three and the caller surcharge to two. Preserve other changes.",
  "Keep the multiplier. Reread the caller and apply the remaining change without losing my comment."
];
const answers=["The helper doubles the count and its caller adds one. Vue checks membership using a map.",
  "The caller now adds two and the comment is preserved."];

export function sourcePeer(root,local){
  assert.equal(realpathSync(join(root,scope)),join(root,scope));
  for(const [path,...versions] of [[lib,before,after],[consumer,caller,updated,final],[ignored,"xmindPreviewTotal ignored-decoy"]]){
    writeFileSync(join(root,path),versions[0],{flag:"wx"});
    local?.files.set(path,versions);
  }
  const get=path=>readFileSync(join(root,path),"utf8");
  const original=get(vue);
  return {
    reply(step,body,call,previous){
      const turn=step<=5?0:step<=9?1:2;
      assert.ok(body.messages.filter(m=>m.role==="user").at(-1).content.includes(prompts[turn]));
      assert.ok(!JSON.stringify(body.messages).includes("ignored-decoy"));
      const result=()=>JSON.parse(previous());
      if(step===1)return call("search_files",{path:"packages",query:"xmindPreviewTotal"});
      if(step===2){
        const data=result();
        console.error("SOURCE SEARCH",data.scanned_files,data.ignored_entries,data.skipped_entries,data.limits);
        assert.equal(data.truncated,false);
        assert.ok(data.scanned_files>=500);
        assert.ok(data.ignored_entries>=1);
        assert.deepEqual(data.matches.map(m=>m.path+"@"+m.line).sort(),[lib+"@1",lib+"@4",consumer+"@1",consumer+"@2"].sort());
        return call("read_file",{path:vue,symbol:"makeMap",limit:2});
      }
      if(step===3){
        const page=result();
        assert.equal(page.declaration_hint,"makeMap");
        assert.match(page.content,/export function makeMap/);
        assert.equal(page.lines_read,2);
        assert.equal(page.has_more,true);
        assert.equal(page.next_offset,page.offset+2);
        return call("read_file",{path:vue,offset:page.next_offset});
      }
      if(step===4){
        assert.match(result().content,/return val => val in map/);
        return call("read_file",{path:lib,symbol:"xmindPreviewTotal"});
      }
      if(step===5){
        assert.equal(result().content,before);
        return {content:answers[0]};
      }
      if(step===6)return call("read_file",{path:lib});
      if(step===7){
        assert.equal(result().content,before);
        return call("edit_file",{path:lib,old_text:"n * 2",new_text:"n * 3"});
      }
      if(step===8){
        assert.equal(get(lib),after);
        return call("read_file",{path:consumer});
      }
      if(step===9||step===11){
        const expected=step===9?caller:updated;
        assert.equal(result().content,expected);
        assert.equal(get(consumer),expected);
        if(step===9){
          const fd=openSync(join(root,consumer),constants.O_RDWR|constants.O_APPEND|constants.O_NOFOLLOW);
          try{
            assert.equal(fstatSync(fd).nlink,1);
            assert.equal(readFileSync(fd,"utf8"),caller);
            writeFileSync(fd,note);
          }finally{closeSync(fd);}
        }
        return call("edit_file",{path:consumer,old_text:" + 1",new_text:" + 2"});
      }
      if(step===10){
        assert.equal(get(consumer),updated);
        return call("read_file",{path:consumer});
      }
      assert.equal(step,12);
      assert.equal(get(consumer),final);
      return {content:answers[1]};
    },
    async audit(db,calls,cli,scoped){
      assert.equal(calls,12);
      const turns=db.prepare("select id,session_id,state from runs order by rowid").all();
      assert.deepEqual(turns.map(t=>t.state),["completed","failed","completed"]);
      assert.equal(new Set(turns.map(t=>t.session_id)).size,1);
      const reason=db.prepare("select payload from events where run_id=? and kind='run.failed'").get(turns[1].id);
      assert.equal(JSON.parse(reason.payload).reason,"file_version_conflict");
      const ops=db.prepare("select run_id,state,tool,arguments,decision_actor from operations order by rowid").all();
      assert.equal(ops.length,2);
      for(const [i,[path,prior,next]] of [[lib,before,after],[consumer,updated,final]].entries()){
        const op=ops[i],plan=JSON.parse(op.arguments);
        assert.equal(op.run_id,turns[i+1].id);
        assert.ok(op.decision_actor);
        assert.equal(op.tool,"replace_file");
        assert.equal(op.state,"succeeded");
        assert.deepEqual([plan.path,plan.before_content,plan.after_content],[path,prior,next]);
        assert.equal(get(path),next);
      }
      assert.equal(get(vue),original);
      // Evaluate only the byte-verified fixture, never arbitrary generated JS.
      const helper=runInNewContext(get(lib)+"\nmodule.exports",{module:{}});
      const price=runInNewContext(get(consumer)+"\nmodule.exports",{module:{},require:name=>{
        assert.equal(name,"./xmind 数量.cjs");return helper;
      }});
      assert.deepEqual([0,2,9].map(n=>price(n)),[2,8,29]);
      const [usage]=await cli([...scoped,"usage",turns[0].session_id,"--diagnostics","--json"]);
      assert.deepEqual(usage.turns.map(t=>t.requests.length),[5,4,3]);
      console.error("SOURCE JOURNAL PASS",turns[0].session_id);
    }
  };
}

export async function sourceEdge(chromium,port){
  const browser=await chromium.launch({channel:"msedge",headless:true,args:["--use-mock-keychain"]});
  try{
    const p=await browser.newPage({viewport:{width:1520,height:920}});
    p.setDefaultTimeout(12000);
    await p.goto("http://127.0.0.1:"+port+"/ui/");
    const send=async i=>{await p.locator("#prompt").fill(prompts[i]);await p.locator("#send").click();};
    const approve=async(path,prior,next)=>{
      await p.getByRole("button",{name:"Review pending action",exact:true}).first().click();
      const allow=p.getByRole("button",{name:"Allow edit",exact:true});
      const card=allow.locator("xpath=ancestor::section[@data-operation-id]");
      assert.ok((await card.innerText()).includes(path));
      assert.equal(await card.locator("pre.before").textContent(),prior);
      assert.equal(await card.locator("pre.after").textContent(),next);
      await allow.click();
    };
    await send(0);
    await p.getByText(answers[0],{exact:true}).first().waitFor();
    await send(1);
    await approve(lib,before,after);
    const conflict=p.locator("#run-failure").getByText(/The file changed or was busy/);
    await conflict.waitFor();
    await p.reload();
    await conflict.waitFor();
    await send(2);
    await approve(consumer,updated,final);
    const answer=p.getByText(answers[1],{exact:true}).first();
    await answer.waitFor();await p.reload();await answer.waitFor();
    console.log("SOURCE EDGE PASS",browser.version(),await p.locator("#sessions").inputValue());
  }finally{await browser.close();}
}
