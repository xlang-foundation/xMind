// Replay the pinned interval benchmark through the native agent. No live model claims.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {lstatSync,readFileSync,unlinkSync} from "node:fs";

const pins={
  "intervals.hpp":"262cc1a11815c2bf9986c612abff61999cf7dcc5465ab2beed5cdac85f267974",
  "intervals.cpp":"e6724b578a42a1a6776bb2e464db6befb5e99db3e27b91f994f42daa9ad68c00",
  "intervals_test.cpp":"ffe1195bb9d09a29f825e0b70776f5bb62deebf85d81b8c91c9db25bbfce6fd3",
  "intervals.mk":"536dafe5b593a555ea9f45af6f65412a815ddbc308ef9d404b3f340aab1c0fc6"
};
const first="Create a C++17 interval union length CLI named xmrange, its header, automated tests and xmrange.mk. Use signed 32-bit endpoints and half-open intervals. Build and run make -f xmrange.mk check.";
const second="Reject empty input with exit code 2. Add a regression case to xmrange.mk, show that make -f xmrange.mk check fails first, then fix the CLI and rerun it.";
const answers=["The interval checks passed.","Empty input is rejected and the interval checks passed."];
const args=["-f","xmrange.mk","check"];
function recipe(dir){
  const files=new Map();
  for(const [name,hash] of Object.entries(pins)){
    const bytes=readFileSync(dir+"/"+name);
    assert.equal(createHash("sha256").update(bytes).digest("hex"),hash);
    files.set(name.replace("intervals","xmrange"),bytes.toString().replaceAll("intervals","xmrange").replaceAll("clang++","$(CXX)"));
  }
  return files;
}
const edits=[
  ["xmrange.cpp","if (values.size() % 2 != 0)", "if (values.empty() || values.size() % 2 != 0)"],
  ["xmrange.mk","\t./xmrange_test","\t./xmrange_demo </dev/null; test $$? -eq 2\n\t./xmrange_test"]
];
export function cppPeer(root,local){
  const files=recipe(local?root:""),names=[...files.keys()];
  const outputs=["xmrange_demo","xmrange_test"];
  for(const name of [...names,...outputs])assert.equal(lstatSync(root+"/"+name,{throwIfNoEntry:false}),undefined);
  const revised=new Map(files);
  for(const [name,from,to] of edits){
    assert.equal(files.get(name).split(from).length,2);
    revised.set(name,files.get(name).replace(from,()=>to));
  }
  for(const [name,data] of files)local?.files.set(name,[data,revised.get(name)]);
  const checkFiles=expected=>{
    for(const [name,data] of expected){
      const path=root+"/"+name;
      assert.ok(lstatSync(path).isFile());
      assert.equal(readFileSync(path,"utf8"),data);
    }
  };
  const regression=new Map(files).set("xmrange.mk",revised.get("xmrange.mk"));
  function verify(changed,red=false){
    checkFiles(changed?revised:red?regression:files);
    const run=(exe,input,status,re)=>{
      const p=spawnSync(root+"/"+exe,[],{input,encoding:"utf8",timeout:5000,cwd:root});
      assert.ifError(p.error);
      assert.equal(p.status,status);
      assert.match(p.stdout,re);
    };
    const identities=outputs.map(name=>lstatSync(root+"/"+name));
    assert.ok(identities.every(s=>s.isFile()&&s.nlink===1));
    run(outputs[1],"",0,/PASS 1006 interval checks/);
    run(outputs[0],"1 5\n3 9\n22 23\n",0,/^9\n$/);
    run(outputs[0],"-2147483648 2147483647\n",0,/^4294967295\n$/);
    run(outputs[0],"3 12bad\n",2,/^$/);
    run(outputs[0],"",changed?2:0,changed?/^$/:/^0\n$/);
    // Require a clean second build. Only remove this exercise's verified executables.
    outputs.forEach((name,i)=>{
      const path=root+"/"+name;
      assert.equal(lstatSync(path).ino,identities[i].ino);
      unlinkSync(path);
    });
    console.error("CPP INDEPENDENT PASS",changed?"revised":red?"reproduced":"initial");
  }
  return {
    reply(step,body,call,previous){
      const user=body.messages.filter(m=>m.role==="user").at(-1);
      assert.ok(user.content.includes(step<=6?first:second));
      if(step<=4)return call("create_file",{path:names[step-1],content:files.get(names[step-1])});
      if([5,9,12].includes(step)){
        checkFiles(step===5?files:step===9?regression:revised);
        for(const name of outputs)assert.equal(lstatSync(root+"/"+name,{throwIfNoEntry:false}),undefined);
        return call("run_command",{executable:"make",arguments:args});
      }
      if(step===6||step===13){
        assert.equal(JSON.parse(previous()).exit_code,0);
        verify(step===13);
        return {content:answers[step===6?0:1]};
      }
      if(step===10){
        assert.equal(JSON.parse(previous()).exit_code,2);
        verify(false,true);
      }
      assert.ok([7,8,10,11].includes(step));
      const [path,old_text,new_text]=edits[step<9?1:0];
      if(step===7||step===10)return call("read_file",{path});
      assert.ok(previous().includes(path));
      return call("edit_file",{path,old_text,new_text});
    },
    async audit(db,calls,cli,scoped){
      assert.equal(calls,13);
      const turns=db.prepare("select id,session_id,state from runs order by rowid").all();
      assert.deepEqual(turns.map(t=>t.state),["completed","completed"]);
      assert.equal(turns[0].session_id,turns[1].session_id);
      const ops=db.prepare("select run_id,tool,state,result from operations order by rowid").all();
      assert.deepEqual(ops.map(o=>o.tool),[...names.map(()=>"create_file"),"run_process","replace_file","run_process","replace_file","run_process"]);
      ops.forEach((op,i)=>{
        assert.equal(op.run_id,turns[i<5?0:1].id);
        assert.equal(op.state,"succeeded");
        if(op.tool==="run_process")assert.equal(JSON.parse(op.result).exit_code,i===6?2:0);
      });
      const [usage]=await cli([...scoped,"usage",turns[0].session_id,"--diagnostics","--json"]);
      assert.deepEqual(usage.turns.map(t=>t.requests.length),[6,7]);
      checkFiles(revised);
      console.error("CPP JOURNAL PASS",JSON.stringify(turns));
    }
  };
}

export async function cppEdge(chromium,port){
  const browser=await chromium.launch({channel:"msedge",headless:true,args:["--use-mock-keychain"]});
  try{
    const p=await browser.newPage({viewport:{width:1520,height:940}});
    p.setDefaultTimeout(18000);
    await p.goto("http://127.0.0.1:"+port+"/ui/");
    const q=id=>p.locator("#"+id);
    const files=recipe(process.cwd()+"/vue-benchmark");
    const commands=[],changes=new Map();
    const inspect=async(turn,stage)=>{
      await q("details-activity").click();
      const history=q("activity-finished");
      await history.waitFor();
      if(!await history.evaluate(el=>el.open))await history.locator(":scope > summary").click();
      const writes=history.locator('[data-kind="write"]');
      const paths=turn?edits.map(([name])=>name):[...files.keys()];
      for(const path of paths){
        const row=writes.filter({has: p.getByText(path,{exact:true})});
        await row.waitFor();
        if(!await row.evaluate(el=>el.open))await row.locator("summary").click();
        const {id,before,after}=changes.get(path);
        await row.getByRole("button",{name:"View file details",exact:true}).click();
        const target=q("operations").locator('section[data-operation-id="'+id+'"]');
        assert.ok(await target.evaluate(el=>document.activeElement===el));
        assert.equal(await target.locator("pre.before").textContent(),before??"");
        assert.equal(await target.locator("pre.after").textContent(),after);
      }
      assert.equal(await writes.count(),paths.length);
      console.log("CPP FILE DETAILS PASS",turn+1,stage,paths.length);
      const rows=history.locator('[data-kind="command"]');
      const expected=turn?[[1,2],[2,0]]:[[0,0]];
      for(const [index,exit] of expected){
        const row=rows.filter({hasText:new RegExp("Exit "+exit+"\\b")});
        const summary=row.locator("summary");
        await summary.waitFor();
        assert.match(await summary.getAttribute("aria-label"),/\d+ ms process/);
        if(!await row.evaluate(el=>el.open))await summary.click();
        const detail=JSON.parse(await row.locator("pre:not(.activity-output)").textContent());
        assert.equal(detail.exit_code,exit);
        assert.equal(await row.evaluate(el=>el.getAnimations({subtree:true}).length),0);
        await row.getByRole("button",{name:"View command details",exact:true}).click();
        const target=q("operations").locator('section[data-operation-id="'+commands[index]+'"]');
        assert.ok(await target.evaluate(el=>document.activeElement===el));
        assert.match(await target.innerText(),new RegExp("exit "+exit+"\\b","i"));
      }
      assert.equal(await rows.count(),expected.length);
      console.log("CPP ACTIVITY PASS",turn+1,stage);
    };
    const review=async(label,name,before,after)=>{
      await p.getByRole("button",{name:"Review pending action",exact:true}).first().click();
      const button=p.getByRole("button",{name:label,exact:true});
      const section=button.locator("xpath=ancestor::section[@data-operation-id]");
      const text=await section.innerText();
      if(name){
        assert.ok(text.includes(name));
        if(before)assert.equal(await section.locator("pre.before").textContent(),before);
        assert.equal(await section.locator("pre.after").textContent(),after);
      }else{
        const argv=JSON.parse(text.match(/Executable and literal argument vector\s*(\[[^\]]+\])/)[1]);
        assert.deepEqual(argv,["/usr/bin/make",...args]);
      }
      const id=await section.getAttribute("data-operation-id");
      if(!name)commands.push(id);
      else changes.set(name,{id,before,after});
      assert.match(id,/^[a-f0-9]{32}$/);
      const reviewed=p.locator('section[data-operation-id="'+id+'"]').getByRole("button",{name:label,exact:true});
      console.log("CPP REVIEW",label,name||"make",id);
      await reviewed.click();
      await reviewed.waitFor({state:"hidden"});
    };
    for(const [i,prompt] of [first,second].entries()){
      await q("prompt").fill(prompt);
      await q("send").click();
      if(!i)for(const [name,data] of files)await review("Allow creation",name,null,data);
      else for(const [name,from,to] of [...edits].reverse()){
        await review("Allow edit",name,files.get(name),files.get(name).replace(from,()=>to));
        if(name==="xmrange.mk")await review("Allow command");
      }
      await review("Allow command");
      await p.getByText(answers[i],{exact:true}).first().waitFor();
      await inspect(i,"live");
      await p.reload();
      await p.getByText(answers[i],{exact:true}).first().waitFor();
      await inspect(i,"reload");
    }
    const actions=q("history").locator("details.completed-actions");
    await actions.waitFor();
    const summary=actions.locator("summary");
    console.log("CPP OUTCOMES",await summary.innerText());
    assert.match(await summary.innerText(),/1 nonzero exit.*Same command after edit · exit 2 → 0/);
    if(!await actions.evaluate(el=>el.open))await summary.click();
    for(const [index,code] of [[1,2],[2,0]]){
      const button=actions.getByRole("button",{name:new RegExp("Review action .*Command · exit "+code+"$")});
      await button.click();
      const command=q("operations").locator('section[data-operation-id="'+commands[index]+'"]');
      await command.waitFor();
      assert.ok(await command.evaluate(el=>document.activeElement===el));
      assert.match(await command.innerText(),new RegExp("exit "+code+"\\b","i"));
    }
    await q("details-metrics").click();
    const panel=q("inspector-metrics");
    await panel.locator(".session-stat-grid").first().waitFor();
    const stats=await panel.locator(".session-stat-grid > div").evaluateAll(nodes=>
      Object.fromEntries(nodes.map(n=>[n.querySelector("dt").innerText,n.querySelector("dd").innerText.replaceAll(",","")])));
    for(const [name,value] of Object.entries({Turns:2,Requests:13,"Failed turns":0,Input:1391,Output:130,"Total tokens":1521,"Cached input":260}))
      assert.equal(stats[name],String(value),name);
    for(const [number,count] of [[1,6],[2,7]]){
      const details=panel.locator('details.turn-usage[data-number="'+number+'"]');
      if(!await details.evaluate(el=>el.open))await details.locator("summary").click();
      assert.equal(await details.locator("tbody tr").count(),count);
    }
    console.log("CPP METRICS PASS",JSON.stringify(stats));
    console.log("CPP EDGE PASS",browser.version(),await q("sessions").inputValue());
  }finally{await browser.close();}
}
