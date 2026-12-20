// A local peer requests real, individually reviewed Git commands.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";

function scenario(mac){
  const tracked=mac?"packages/reactivity/src/ref.ts":"packages/shared/user work.txt";
  const other=mac?"bitcount.cpp":"packages/shared/notes.txt";
  const options=["--no-pager","--no-optional-locks","-c","core.fsmonitor=false"];
  const diff=["diff","--no-color","--no-ext-diff","--no-textconv","--unified=0"];
  const args=[
    ["status","--porcelain=v1","-uall","--",tracked,other],
    [...diff,"--cached","--",tracked],
    [...diff,"--",tracked]
  ].map(a=>[...options,...a]);
  return {tracked,other,args,git:"/usr/bin/git",
    prompts:[`Check Git status for ${tracked} and ${other}. Which files are untracked? Do not modify anything.`,
      "Now compare the staged and unstaged patches for that tracked file. Leave the index and files alone."],
    answers:[`${other} is untracked. ${tracked} has unstaged changes.`,
      mac?"The index has no changes for this file. The working tree has a patch.":"The index adds staged and the working tree adds unstaged."]};
}

export function gitReviewPeer(root,mac){
  const {tracked,other,args,git,prompts,answers}=scenario(mac);
  const snapshot=()=>args.map(argv=>execFileSync(git,argv,{cwd:root,timeout:10000,encoding:"utf8"}));
  const baseline=snapshot();
  assert.ok(baseline[0].includes((mac?" M ":"MM ")+(mac?tracked:JSON.stringify(tracked))));
  assert.ok(baseline[0].includes("?? "+other));
  assert.equal(baseline[1]==="",mac);
  assert.match(baseline[2],/^@@ /m);
  return {
    reply(step,body,call,previous){
      assert.ok(step<=5);
      const prompt=body.messages.filter(m=>m.role==="user").at(-1).content;
      assert.ok(prompt.includes(prompts[step<=2?0:1]));
      if(step===2||step>=4){
        const output=JSON.parse(previous());
        assert.equal(output.exit_code,0,output.error?.code);
        const expected=baseline[step===2?0:step-3];
        assert.equal(output.stdout.encoding,"utf-8");
        assert.equal(output.stdout.byte_count,Buffer.byteLength(expected));
        assert.equal(output.stdout.data,expected);
      }
      if(step===2||step===5)return {content:answers[step===2?0:1]};
      return call("run_command",{executable:"git",arguments:args[step===1?0:step-2]});
    },
    async audit(db,calls,cli,scoped){
      assert.equal(calls,5);
      const turns=db.prepare("select id,session_id,state from runs order by rowid").all();
      assert.deepEqual(turns.map(t=>t.state),["completed","completed"]);
      assert.equal(turns[0].session_id,turns[1].session_id);
      const ops=db.prepare("select run_id,tool,state,result,decision_actor from operations order by rowid").all();
      assert.equal(ops.length,3);
      ops.forEach((op,i)=>{
        assert.equal(op.run_id,turns[i?1:0].id);
        assert.equal(op.tool,"run_process");
        assert.equal(op.state,"succeeded");
        assert.ok(op.decision_actor);
        assert.equal(JSON.parse(op.result).exit_code,0);
      });
      const [usage]=await cli([...scoped,"usage",turns[0].session_id,"--diagnostics","--json"]);
      assert.deepEqual(usage.turns.map(t=>t.requests.length),[2,3]);
      assert.deepEqual(snapshot(),baseline);
      console.error("GIT REVIEW JOURNAL PASS",turns[0].session_id,JSON.stringify(baseline.map(s=>Buffer.byteLength(s))));
    }
  };
}

export async function gitReviewEdge(chromium,port,mac){
  const {git,args,prompts,answers}=scenario(mac);
  const browser=await chromium.launch({channel:"msedge",headless:true,args:["--use-mock-keychain"]});
  try{
    const p=await browser.newPage({viewport:{width:1520,height:940}});
    p.setDefaultTimeout(18000);
    await p.goto("http://127.0.0.1:"+port+"/ui/");
    for(const [i,prompt] of prompts.entries()){
      await p.locator("#prompt").fill(prompt);
      await p.locator("#send").click();
      for(const argv of i?args.slice(1):args.slice(0,1)){
        await p.getByRole("button",{name:"Review pending action",exact:true}).first().click();
        const button=p.getByRole("button",{name:"Allow command",exact:true});
        const section=button.locator("xpath=ancestor::section[@data-operation-id]");
        const text=await section.innerText();
        assert.deepEqual(JSON.parse(text.match(/Executable and literal argument vector\s*(\[[^\]]+\])/)[1]),[git,...argv]);
        const id=await section.getAttribute("data-operation-id");
        assert.match(id,/^[a-f0-9]{32}$/);
        const reviewed=p.locator('section[data-operation-id="'+id+'"]').getByRole("button",{name:"Allow command",exact:true});
        await reviewed.click();
        await reviewed.waitFor({state:"hidden"});
      }
      await p.getByText(answers[i],{exact:true}).first().waitFor();
      await p.reload();
      await p.getByText(answers[i],{exact:true}).first().waitFor();
    }
    console.log("GIT REVIEW EDGE PASS",browser.version(),await p.locator("#sessions").inputValue());
  }finally{await browser.close();}
}
