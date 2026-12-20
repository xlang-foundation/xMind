// Deterministic model responses on Linux and macOS. Real CLI and native tools.
import assert from "node:assert/strict";
import { readTurnOutcomes } from "./application-client-v1.mjs";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:https";
import {
  copyFileSync, appendFileSync, renameSync, constants,
  readFileSync, statSync,
  writeFileSync,
  mkdirSync,
  linkSync,
  existsSync,
} from "node:fs";
import { once } from "node:events";
import { randomBytes, createHash } from "node:crypto";
import { execFile, spawnSync } from "node:child_process";

// The guest workspace is disposable. Never seed or stage in the Mac checkout.
function guestGit(root,changeBranch,linked,changeOrigin) {
  assert.equal(process.platform,"linux");
  assert.equal(root,"/tmp/vue-benchmark");
  assert.ok(!existsSync(root+"/.git"));
  let cwd=root;
  const git=(...args)=>{
    const result=spawnSync("/git",args,{cwd,encoding:"utf8",timeout:10000,
      env:{HOME:"/tmp",PATH:"/:/usr/bin:/bin",GIT_CONFIG_NOSYSTEM:"1",GIT_OPTIONAL_LOCKS:"0"}});
    assert.ifError(result.error);
    assert.equal(result.status,0,result.stderr);
    return result.stdout;
  };
  git("init","--template=","-b",linked?"review/main":"review/nested");
  git("config","remote.origin.url","https://example.invalid/fixture/vue.git");
  const target="packages/shared/user work.txt";
  const extra="packages/shared/notes.txt";
  writeFileSync(root+"/"+target,"baseline\n",{flag:"wx"});
  git("add","--","package.json",target);
  git("-c","user.name=Fixture","-c","user.email=fixture@example.invalid","commit","-m","Initial fixture");
  if(linked){
    cwd="/tmp/worktree-source";
    assert.ok(!existsSync(cwd));
    renameSync(root,cwd);
    git("worktree","add","-b","review/nested",root,"HEAD");
    cwd=root;
    assert.ok(statSync(root+"/.git").isFile());
    assert.equal(git("rev-parse","--git-common-dir").trim(),"/tmp/worktree-source/.git");
    console.error("LINKED WORKTREE READY");
  }
  writeFileSync(root+"/"+target,"staged\n");
  git("add","--",target);
  appendFileSync(root+"/"+target,"unstaged\n");
  writeFileSync(root+"/"+extra,"untracked\n",{flag:"wx"});
  const snapshot=()=>({
    root:git("rev-parse","--show-toplevel").trim(),
    branch:git("branch","--show-current").trim(),
    remote:git("config","--get","remote.origin.url").trim(),
    head:git("rev-parse","HEAD").trim(),
    index:git("ls-files","--stage","-z"),
    staged:git("diff","--cached","--binary"),
    unstaged:git("diff","--binary"),
    notes:readFileSync(root+"/"+extra,"utf8"),
    status:git("status","--porcelain=v1","-z","-uall","--",target,extra)
  });
  const replacementRemote="https://example.invalid/fixture/replaced-origin.git";
  const before=snapshot();
  assert.equal(before.root,root);
  assert.equal(before.branch,"review/nested");
  assert.equal(before.remote,"https://example.invalid/fixture/vue.git");
  assert.match(before.head,/^[0-9a-f]{40}$/);
  assert.equal(before.status,"MM "+target+"\0?? "+extra+"\0");
  assert.match(before.staged,/\+staged/);
  assert.match(before.unstaged,/\+unstaged/);
  return {
    head:before.head,
    switchOrigin(){
      git("config","remote.origin.url",replacementRemote);
      assert.deepEqual(snapshot(),{...before,remote:replacementRemote});
    },
    switchBranch(){
      git("branch","review/next");
      git("pack-refs","--all");
      git("symbolic-ref","HEAD","refs/heads/review/next");
      assert.deepEqual(snapshot(),{...before,branch:"review/next"});
    },
    verify(){
      const branch=changeBranch?"review/next":before.branch;
      assert.deepEqual(snapshot(),{...before,branch,remote:changeOrigin?replacementRemote:before.remote});
      if(changeOrigin)console.error("ORIGIN CHANGE PASS",before.head);
      assert.equal(git("status","--porcelain=v1","-z","--","packages/shared/clamp.cjs"),"?? packages/shared/clamp.cjs\0");
      console.error("GIT PRESERVATION PASS",branch,before.head);
    }
  };
}

export async function handoff(root, local, program = local?.program ?? "/xmind", editor=local?.editor) {
  const empty=local?local.empty:existsSync("/empty-reply-handoff.mjs")?
    (existsSync("/empty-short")?"empty-short":"empty"):null;
  if(empty)return (await import("./empty-reply-handoff.mjs")).emptyFixture(root,local,program,empty==="empty-short");
  const linuxBrowser=!local&&existsSync("/browser-mode")?JSON.parse(readFileSync("/browser-mode","utf8")):null;
  const browserTest=linuxBrowser?await (await import("./browser-handoff.mjs")).browserFixture(null,linuxBrowser.attached,linuxBrowser,{root}):local?.browserTest;
  const serverCrash=local?local.serverCrash:existsSync("/server-crash.mjs");
  const serverModule=serverCrash&&!local?"./server-crash.mjs":"./server-handoff.mjs";
  const server=(local?local.server:serverCrash||existsSync("/server-handoff.mjs"))?(await import(serverModule)).serverPeer(root,local,serverCrash):null;
  const inspectGit=local?local.gitReview:existsSync("/git-review-handoff.mjs");
  if(inspectGit&&!local){
    mkdirSync("/usr/bin",{recursive:true});
    linkSync("/git","/usr/bin/git");
    mkdirSync(root+"/packages/shared",{recursive:true});
    guestGit(root,false,true,false);
  }
  const sourceTest=local?local.sourceTest:existsSync("/source-handoff.mjs");
  const queueStop=local?local.queueStop:existsSync("/queue-stop.mjs");
  const repositoryTest=queueStop?(await import("./queue-stop.mjs")).queuePeer(root):sourceTest?(await import("./source-handoff.mjs")).sourcePeer(root,local):inspectGit?(await import("./git-review-handoff.mjs")).gitReviewPeer(root,!!local):null;
  const cpp=(local?local.cpp:existsSync("/cpp-handoff.mjs"))?(await import("./cpp-handoff.mjs")).cppPeer(root,local):null;
  const discovery=editor?.reviewQueue?(await import("./editor-queue-review.mjs")).reviewPeer(editor,root,local):
    editor?.heldQueue?(await import("./editor-held-queue.mjs")).heldQueuePeer(editor,root):(local?local.discovery:existsSync("/discovery-send.mjs"))?(await import("./discovery-send.mjs")).discoveryPeer(editor):null;
  const httpWrite=(local?local.httpWrite:existsSync("/http-write-handoff.mjs"))?(await import("./http-write-handoff.mjs")).httpWritePeer:null;
  const node = local?.node ?? "/node";
  const key = randomBytes(32).toString("hex"),
    secondKey = randomBytes(32).toString("hex"),
    auth = randomBytes(32).toString("hex");
  const source =
    "module.exports = (value, min, max) => Math.max(min, Math.min(max, value));\n";
  const test = `const test=require('node:test'), assert=require('node:assert/strict'), clamp=require('./clamp.cjs');
for(const [a,b] of [[-7,-2],[-2,-2],[0,0],[3,3],[9,3]]) test('clamp '+a,()=>assert.equal(clamp(a,-2,3),b));
`;
  const crashMode=local ? undefined : existsSync("/crash-after-write") && readFileSync("/crash-after-write","utf8").trim();
  const stopCommand=local ? local.stopCommand : crashMode==="handoff-stop-command";
  const commandCrash=stopCommand||(local ? local.commandCrash : crashMode==="handoff-crash-command");
  const marker=root+"/clamp-process.pids";
  let interrupted;
  const reversed = commandCrash ? `require("node:fs").writeFileSync("clamp-process.pids",JSON.stringify([process.ppid,process.pid]),{flag:"wx"});
console.log("Command started");
setTimeout(()=>process.exit(1),30000);
` : `const test=require('node:test'), assert=require('node:assert/strict'), clamp=require('./clamp.cjs');
test('reversed bounds',()=>assert.equal(clamp(0,3,-2),0));
`;
  const original = "Math.max(min, Math.min(max, value))";
  const replacement = "Math.max(Math.min(min, max), Math.min(Math.max(min, max), value))";
  const fixed = source.replace(original, replacement);
  const resume=local?local.resume:existsSync("/resume-check");
  const outcome=resume&&(local?process.env.EDGE_TEST_LOST_REPLY:readFileSync("/resume-check","utf8").trim());
  const denyResume=outcome==="denied",failResume=outcome==="failed";
  const delayedResume=outcome==="retry";
  let resumeAfter;
  const switching=local?local.switching:existsSync("/workspace-check");
  const mode=!local&&switching&&readFileSync("/workspace-check","utf8").trim();
  const linked=mode==="handoff-worktree";
  const changeBranch=linked||mode==="handoff-checkout";
  const changeOrigin=mode==="handoff-origin";
  const checkoutConflict=changeBranch||changeOrigin;
  const nested=local?local.nested:checkoutConflict||mode==="handoff-nested";
  const stopStream=local?local.guidance&&!local.nested&&process.env.EDGE_TEST_SWITCH_STOP==="stream":mode==="handoff-stream";
  let disconnected;
  const stopAcross=stopStream||(local?local.guidance&&!local.nested&&process.env.EDGE_TEST_SWITCH_STOP==="1":mode==="handoff-stop");
  const guidance=local?local.guidance:nested||mode==="handoff-guidance"||stopAcross;
  const relative=nested?"packages/shared/clamp.cjs":"clamp.cjs";
  const instructions=nested?"packages/AGENTS.md":"AGENTS.md";
  const file=root+"/"+relative;
  if(nested&&!local)mkdirSync(root+"/packages/shared",{recursive:true});
  const repository=nested&&!local?guestGit(root,changeBranch,linked,changeOrigin):null;
  const expectedCheckout=initial=>local
    ? {state:local.branch?"branch":"detached",branch:local.branch,revision:local.revision}
    : {state:"branch",branch:changeBranch&&!initial?"review/next":"review/nested",revision:repository.head};
  const added="Preserve the Vue workspace convention QX-772.\n";
  const leaf="Keep the shared module convention SL-831.\n";
  const restoreRoot="Preserve the restored workspace convention RR-915.\n";
  const addGuide=(path,text)=>{
    writeFileSync(root+"/"+path,text,{flag:"wx"});
    local?.files.set(path,[text]);
  };
  const crash = !stopCommand&&(local ? local.crash : !!crashMode);
  const offlineEdit=local ? local.offlineEdit : crashMode==="handoff-crash-edit";
  const addition='module.exports.unit = "degrees";\n';
  const expectedFile=offlineEdit ? source+addition : source;
  const waiting = Promise.withResolvers();
  if(!browserTest&&!server&&!repositoryTest&&!cpp&&!httpWrite&&!discovery)writeFileSync(root + "/reversed.test.cjs", reversed, { flag: "wx" });
  if(!browserTest&&!server&&!repositoryTest&&!cpp&&!httpWrite&&!discovery)writeFileSync(root + "/clamp.test.cjs", test, { flag: "wx" });
  if (local && !browserTest && !server && !repositoryTest && !cpp && !httpWrite && !discovery) {
    local.files.set("clamp.test.cjs", [test]);
    local.files.set("reversed.test.cjs", [reversed]);
    local.files.set(relative, [source, fixed]);
  } else if(!local) {
    assert.equal(process.platform, "linux");
    mkdirSync("/usr/bin", { recursive: true });
    if (!existsSync("/usr/bin/node")) linkSync("/node", "/usr/bin/node");
    copyFileSync("/outage.crt", "/etc/ssl/certs/ca-certificates.crt");
  }
  const restartPlan=local?local.restartPlan:existsSync("/context-restart.mjs");
  const contextModule=!local&&restartPlan?"./context-restart.mjs":"./context-handoff.mjs";
  const context=(local?local.context:restartPlan||existsSync("/context-handoff.mjs"))
    ?(await import(contextModule)).contextPeer(root,local,source,original,replacement,node,restartPlan):null;
  let port,
    catalogues = 0, secondReads = 0,
    calls = 0,
    session,
    first,
    cursor,
    creation, primaryId;
  let failure;
  const remote=httpWrite?await httpWrite(local?.db??"/tmp/state.sqlite",local?.tls??{key:readFileSync("/outage.key"),cert:readFileSync("/outage.crt")}):null;
  const peer = createServer(
    local?.tls ?? { key: readFileSync("/outage.key"), cert: readFileSync("/outage.crt") },
    (req, res) => respond(req, res).catch(error => {
      failure ??= error;
      if (!res.headersSent) res.writeHead(400);
      res.end();
    }),
  );
  async function respond(req, res) {
    if (local?.catalogue && req.headers.authorization === "Bearer " + secondKey) {
      assert.equal(catalogues, 2);
      assert.equal(req.method, "GET");
      assert.equal(req.url, "/v1/models");
      assert.equal(++secondReads, 1);
      res.writeHead(403, {"Content-Type":"application/json"});
      res.end('{"error":{"message":"Fixture access denied"}}');
      return;
    }
    assert.ok(req.headers.authorization === "Bearer " + key);
    if (req.method === "GET" && req.url === "/v1/models") {
      if(discovery)return discovery.models(res);
      if (local?.catalogue) {
        const firstRead = ++catalogues === 1;
        await new Promise(resolve => setTimeout(resolve, firstRead ? 3000 : 12000));
        if (firstRead) {
          res.writeHead(429, {"Content-Type":"application/json"});
          res.end('{"error":{"type":"rate_limit_error","message":"Test throttling"}}');
          return;
        }
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          object: "list",
          data: [{ id: "handoff-test", object: "model" },
            ...(local?.catalogue ? [{id:"alternate-test", object:"model"}] : [])],
        }),
      );
      return;
    }
    assert.equal(req.url, "/v1/chat/completions");
    let text = "";
    for await (const chunk of req) text += chunk;
    const body = JSON.parse(text);
    assert.equal(body.model, "handoff-test");
    assert.ok(body.stream);
    const step = ++calls;
    console.error("HANDOFF model", step);
    assert.ok(step <= (sourceTest?13:discovery?32:browserTest?27:cpp?13:10));
    const previousResult = () => {
      const results = body.messages.filter(m => m.role === "tool");
      const result = results.find(m => m.tool_call_id === "handoff-" + (step - 1));
      assert.ok(result, "Missing preceding tool result");
      return result.content;
    };
    const observed = (needle) => assert.ok(previousResult().includes(needle), "Missing " + needle);
    const testsReported = (passed, failed) => {
      // The bounded stdout tail may omit the summary at the beginning.
      const {exit_code, reported_tests: counts} = JSON.parse(previousResult());
      assert.equal(exit_code, failed ? 1 : 0);
      assert.deepEqual([counts.passed, counts.failed, counts.total], [passed, failed, passed + failed]);
    };
    const call = (name, args) => ({
      tool_calls: [
        {
          index: 0,
          id: "handoff-" + step,
          type: "function",
          function: { name, arguments: JSON.stringify(args) },
        },
      ],
    });
    if(queueStop)return repositoryTest.respond(step,body,call,res,delta=>sendDelta(res,step,delta));
    if(context)return context.respond(step,body,call,res,delta=>sendDelta(res,step,delta));
    if(editor?.heldQueue)return discovery.respond(step,body,res,delta=>sendDelta(res,step,delta),call);
    if(discovery)return sendDelta(res,step,discovery.reply(step,body));
    if(remote)return sendDelta(res,step,remote.reply(step,body,call));
    if(browserTest)return sendDelta(res,step,await browserTest.reply(step,body,call,previousResult));
    if(server)return sendDelta(res,step,await server.reply(step,body,call,previousResult));
    // Keep request two open while Edge reloads and measures both live clocks.
    if(sourceTest&&step===2)await new Promise(resolve=>setTimeout(resolve,23000));
    if(repositoryTest)return sendDelta(res,step,repositoryTest.reply(step,body,call,previousResult));
    if(cpp)return sendDelta(res,step,cpp.reply(step,body,call,previousResult));
    if(stopCommand&&step>=4){
      assert.ok(step<=6);
      if(step===4){
        for(const pid of interrupted.pids)assert.throws(()=>process.kill(pid,0),{code:"ESRCH"});
        assert.equal(readFileSync(marker,"utf8"),JSON.stringify(interrupted.pids));
        assert.equal(readFileSync(file,"utf8"),source);
        const db=new DatabaseSync(local?.db??"/tmp/state.sqlite",{readOnly:true});
        try{
          const op=db.prepare("select state,result from operations where id=?").get(interrupted.operation);
          assert.equal(op.state,"uncertain");
          const result=JSON.parse(op.result);
          assert.equal(result.termination,"cancelled");
          assert.equal(result.process_tree_retired,true);
          assert.equal(result.output_artifact.state,"complete");
        }finally{db.close();}
        interrupted.elapsed=Math.ceil(performance.now()-interrupted.started);
        assert.ok(interrupted.elapsed<15000);
      }
      if(step===6)testsReported(5,0);
    }else if (commandCrash && step>=5) {
      assert.ok(step<=8);
      if(step===6||step===8)observed(original);
      assert.equal(readFileSync(file,"utf8"),source);
    } else if (!nested && step === 6) {
      testsReported(0, 1);
      observed("reversed bounds");
      assert.equal(readFileSync(file, "utf8"), source);
    }
    if (!commandCrash && step === 7) observed(original);
    if (!nested && !commandCrash && step === 8) assert.equal(readFileSync(file, "utf8"), fixed);
    if (!nested && step === 9) testsReported(1, 0);
    if (step === 10) testsReported(6, 0);
    if(guidance){
      assert.ok(step<=(nested?9:stopStream?5:4));
      const guide=readFileSync(root+"/xlang3/AGENTS.md","utf8");
      const messages=body.messages.map(m=>m.content??"").join("\n");
      const hasGuide=text=>messages.includes(JSON.stringify(text).slice(1,-1));
      const follow=stopStream&&step===5;
      assert.equal(hasGuide(guide),step===2||follow,"Secondary instructions crossed workspace boundary");
      if(stopStream&&step>=3){
        assert.ok(disconnected,"The interrupted stream remained open");
        assert.doesNotMatch(JSON.stringify(body.messages),/STREAM_SENTINEL/);
        if(follow)assert.match(messages,/two plus three/);
      }
      if(nested&&(step===4||step===8))observed("repository_instructions_required");
      assert.equal(hasGuide(added),nested?[4,5,8,9].includes(step):step>=3&&!follow,"Incorrect primary instruction snapshot");
      if(nested){
        const checkout=expectedCheckout(step===1);
        assert.equal(messages.includes(checkout.revision),step!==2);
        if(checkout.branch)assert.equal(messages.includes(checkout.branch),step!==2);
        assert.doesNotMatch(messages,/example\.invalid\/fixture|replaced-origin/);
        if(linked)assert.doesNotMatch(messages,/worktree-source|review\/main/);
        assert.equal(hasGuide(leaf),step>=8);
        if(step>=8)assert.ok(messages.indexOf("QX-772")<messages.indexOf("SL-831"));
        if(step===5)addGuide("packages/shared/AGENTS.md",leaf);
        if(step===9)addGuide("AGENTS.md",restoreRoot);
      }
      if(step===2){
        assert.ok(messages.includes("secondary policy example"));
        if(changeOrigin)repository.switchOrigin();
        else if(changeBranch)repository.switchBranch();
        else addGuide(instructions,added);
      }
      if(checkoutConflict&&step===3)addGuide(instructions,added);
      if(step<=(nested?4:3))assert.ok(!existsSync(file));
      else assert.equal(readFileSync(file,"utf8"),step===9?fixed:source);
    } else if (step === 2) {
      assert.equal(readFileSync(file, "utf8"), source);
      if (crash && !commandCrash) {
        // Do not send headers. The preceding native create has returned to the model.
        waiting.resolve();
        return;
      }
    }
    if(resume){
      assert.ok(step<=4);
      if(step===2){
        assert.ok(previousResult().includes("clamp.cjs"));
        if(delayedResume){
          resumeAfter=Date.now()+12000;
          res.writeHead(503,{"Content-Type":"application/json","Retry-After":"12"});
        }else res.writeHead(504,{"Content-Type":"application/json"});
        res.end(JSON.stringify({error:{message:"Private fixture diagnostic"}}));
        return;
      }
      if(step===3){
        if(delayedResume)assert.ok(Date.now()>=resumeAfter,"Recovery sent before Retry-After");
        const prompt=body.messages.filter(m=>m.role==="user").at(-1).content;
        assert.match(prompt,/1 file change recorded/);
        assert.match(prompt,/do not repeat completed actions/);
        assert.match(prompt,/Read clamp.cjs to confirm the export/);
        assert.doesNotMatch(prompt,/Private fixture|Unsent draft/);
      }
      if(step===4){
        observed(original);
        if(failResume){
          res.writeHead(502,{"Content-Type":"application/json"});
          res.end(JSON.stringify({error:{message:"Private fixture second failure"}}));
          return;
        }
      }
    }
    if ((crash||stopCommand) && step === 3) {
      const target=commandCrash?"reversed.test.cjs":"clamp.test.cjs";
      assert.ok(body.messages.some(m=>m.role==="user" && m.content.includes("Run node --test "+target)));
      assert.equal(readFileSync(file, "utf8"), expectedFile);
    }
    if (commandCrash && step===4) {
      assert.ok(interrupted);
      assert.ok(body.messages.some(m=>m.role==="user" && m.content.includes("Run node --test clamp.test.cjs")));
    } else if (!resume && !guidance && step === 4) testsReported(5, 0);
    const tests = (...paths) => call("run_command", {
      executable: "node", arguments: ["--test", ...paths],
    });
    if(stopStream&&step===2){
      const started=performance.now();
      res.once("close",()=>{
        disconnected={elapsed:Math.ceil(performance.now()-started),finished:res.writableFinished};
        console.error("STREAM DISCONNECTED",JSON.stringify(disconnected));
      });
      // A syntactically complete proposal is still provisional before the
      // finish frame. Keep the stream open until the native client stops.
      res.writeHead(200,{"Content-Type":"text/event-stream"});
      res.flushHeaders();
      await new Promise(resolve=>setTimeout(resolve,120));
      const delta=call("create_file",{path:"clamp.cjs",content:"// STREAM_SENTINEL\n"});
      res.write("data: "+JSON.stringify({choices:[{index:0,delta,finish_reason:null}]})+"\n\n");
      return;
    }
    const delta = stopStream&&step===5 ? {content:"Two plus three is five."}:
      stopCommand&&step>=5 ? (step===5?tests("clamp.test.cjs"):{content:"Five tests passed after review."}):
      resume&&step>=3 ? (step===3?call("read_file",{path:relative}):
      denyResume?call("edit_file",{path:relative,old_text:original,new_text:replacement}):
      {content:"Confirmed the clamp export without rewriting it."}) : nested&&step>=6 ? [
      call("read_file",{path:relative}),
      call("edit_file",{path:relative,old_text:original,new_text:replacement}),
      call("edit_file",{path:relative,old_text:original,new_text:replacement}),
      {content:"Updated clamp.cjs for reversed bounds."}
    ][step-6] : guidance ? (step===(nested?5:4)?{content:"Created clamp.cjs."}:
      call("create_file",{path:step===2?"clamp.cjs":relative,content:source})) : commandCrash && step>=5 ? [
      call("read_file",{path:"clamp.cjs"}),
      call("edit_file",{path:"clamp.cjs",old_text:original,new_text:replacement}),
      call("read_file",{path:"clamp.cjs"}),
      {content:"The original clamp expression is still present."}
    ][step-5] : [
      call("create_file", { path: "clamp.cjs", content: source }),
      { content: "Created clamp.cjs." },
      tests(commandCrash?"reversed.test.cjs":"clamp.test.cjs"),
      commandCrash ? tests("clamp.test.cjs") : { content: "Five tests passed." },
      tests("reversed.test.cjs"),
      call("read_file", { path: "clamp.cjs" }),
      call("edit_file", { path: "clamp.cjs", old_text: original, new_text: replacement }),
      tests("reversed.test.cjs"),
      tests("clamp.test.cjs", "reversed.test.cjs"),
      { content: "Reversed bounds failed before the fix. All six tests now pass." },
    ][step-1];
    sendDelta(res,step,delta);
  }
  function sendDelta(res,step,delta){
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "X-Request-ID": "fixture-" + step,
    });
    for (const event of [
      { choices: [{ index: 0, delta, finish_reason: null }] },
      {
        choices: [
          {
            index: 0,
            delta: {},
            finish_reason: delta.tool_calls ? "tool_calls" : "stop",
          },
        ],
      },
      {
        choices: [],
        usage: repositoryTest?.usage?.(step) ?? discovery?.usage?.(step) ?? {
          prompt_tokens: 100 + step,
          completion_tokens: 10,
          total_tokens: 110 + step,
          prompt_tokens_details: { cached_tokens: 20 },
        },
      },
    ])
      res.write("data: " + JSON.stringify(event) + "\n\n");
    res.end("data: [DONE]\n\n");
  }
  peer.listen(0, "127.0.0.1");
  await once(peer, "listening");
  async function cli(args, input = "", expected = 0, profileKey = key) {
    return new Promise((resolve, reject) => {
      const child = execFile(
        program,
        ["--port", port, ...args],
        {
          cwd: root,
          env: {
            ...process.env,
            XMIND_AUTH_TOKEN: auth,
            ...(args.includes("chat") ? { XMIND_CLI_OUTPUT:"human" } : {}),
            ...(args[0] === "save-profile" ? { TEST_KEY: profileKey } : {}),
          },
          timeout: 16000,
        },
        (err, out, stderr) => {
          try {
            assert.ok(![key, secondKey, auth].some((x) => (out + stderr).includes(x)));
            if ((err?.code ?? 0) !== expected)
              console.error(args[0], stderr.slice(0, 170));
            assert.equal(err?.code ?? 0, expected);
            if(expected===1&&(args.includes("enqueue")||args.includes("decide"))){
              assert.equal(out,"");
              return resolve([]);
            }
            if(args.includes("chat"))return resolve(stderr);
            resolve(
              !args.includes("--jsonl")
                ? [JSON.parse(out)]
                : out
                    .trim()
                    .split(/\r?\n/)
                    .map((line) => JSON.parse(line)),
            );
          } catch (e) {
            reject(e);
          }
        },
      );
      child.stdin.end(input);
    });
  }
  const scoped = ["--workspace", root];
  if(editor?.heldQueue)editor.command=async(args,input,expected)=>(await cli([...scoped,...args,"--json"],input,expected))[0];
  let conflict;
  async function changeDuringReview(mode) {
    if (mode === "cli-deny") {
      assert.ok(!conflict && calls === 1 && !existsSync(file));
      const [review] = await cli([...scoped, "review", first, creation, "--json"]);
      assert.equal(review.session_id, session);
      assert.equal(review.operation_id, creation);
      assert.equal(review.tool, "create_file");
      const args = JSON.parse(review.arguments_json);
      assert.equal(args.path, "clamp.cjs");
      assert.equal(args.after_content, source);
      const [receipt] = await cli([...scoped, "decide", first, creation, "--stdin", "--json"],
        JSON.stringify({review_id:review.review_id, decision:"deny"}));
      assert.equal(receipt.state, "denied");
      assert.equal(receipt.review_id, review.review_id);
      assert.equal(receipt.operation_id, creation);
      assert.equal(receipt.run_id, first);
      conflict = {mode};
      console.error("HANDOFF CLI DENY", JSON.stringify({session,run:first,operation:creation}));
      return;
    }
    assert.ok(!conflict && ["delete", "recreate", "restore"].includes(mode));
    const db = new DatabaseSync(local?.db ?? "/tmp/state.sqlite", {readOnly:true});
    try {
      const rows = db.prepare("select id,run_id,tool,arguments from operations where state='awaiting_approval'").all();
      assert.equal(rows.length, 1);
      const op = rows[0], plan = JSON.parse(op.arguments);
      const removing = mode === "delete", restoring = mode === "restore";
      const before = restoring ? fixed : removing ? source : "";
      assert.equal(op.tool, restoring ? "replace_file" : removing ? "patch_file" : "create_file");
      assert.equal(plan.path, "clamp.cjs");
      assert.equal(plan.before_content, before);
      assert.equal(plan.after_content, removing ? "" : source);
      assert.equal(calls, restoring ? 10 : 2);
      const suffix = "// Independent developer change while review is open.\n";
      const expected = before + suffix;
      if (removing || restoring) {
        if (removing) assert.equal(plan.action, "delete");
        assert.equal(readFileSync(file, "utf8"), before);
        appendFileSync(file, suffix, {flag:constants.O_WRONLY | constants.O_APPEND | constants.O_NOFOLLOW});
      } else {
        writeFileSync(file, expected, {flag:"wx"});
      }
      local?.files.get("clamp.cjs").push(expected);
      assert.equal(readFileSync(file, "utf8"), expected);
      conflict = {mode, expected, run:op.run_id, operation:op.id, tool:op.tool};
    } finally {
      db.close();
    }
  }
  async function auditConflict(db) {
    if (conflict.mode === "cli-deny") {
      assert.equal(calls, 1);
      assert.ok(!existsSync(file));
      const ops = db.prepare("select id,state from operations").all();
      assert.deepEqual(ops.map(o => [o.id, o.state]), [[creation,"denied"]]);
      const runs = db.prepare("select id,state from runs").all();
      assert.deepEqual(runs.map(r => [r.id, r.state]), [[first,"cancelled"]]);
      const events = db.prepare("select payload from events where run_id=? and kind='run.cancelled'").all(first);
      assert.equal(events.length, 1);
      assert.equal(JSON.parse(events[0].payload).reason, "permission_denied");
      const replay = await cli([...scoped,"watch",first,"--after",String(cursor),"--jsonl","--diagnostics"], "", 130);
      const [history] = await cli([...scoped, "usage", session, "--diagnostics", "--json"]);
      assert.equal(replay.at(-1).kind, "run.cancelled");
      assert.deepEqual(replay.at(-1).payload, {state:"cancelled",reason:"permission_denied"});
      assert.equal(history.turns.length, 1);
      const [turn] = history.turns;
      assert.equal(turn.run_id, first);
      assert.equal(turn.state, "cancelled");
      assert.equal(turn.failure_reason, undefined);
      assert.equal(turn.cancellation_reason, "permission_denied");
      const [basic] = await cli([...scoped,"usage",session,"--json"]);
      assert.equal(basic.turns[0].cancellation_reason, undefined);
      const host = await readTurnOutcomes({
        program, port:Number(port), token:auth, workspace:root,
        checkpoint:{run_id:first, session_id:session}, terminal:"run.cancelled",
      });
      assert.deepEqual(host.operations, [{operation_id:creation,tool:"create_file",state:"denied"}]);
      console.error("HANDOFF cancellation", JSON.stringify({session,run:first,operation:creation,
        reason:turn.cancellation_reason,calls,file:existsSync(file)}));
      return;
    }
    const {mode, expected, run, operation, tool} = conflict;
    const row = db.prepare("select state,result from operations where run_id=? and id=?").get(run, operation);
    assert.equal(row.state, "failed");
    const restoring = mode === "restore";
    const reason = restoring ? "stale_edit_precondition" : mode === "delete" ? "removal_precondition_failed" : "creation_precondition_failed";
    assert.equal(JSON.parse(row.result).reason, reason);
    const [event] = db.prepare("select payload from events where run_id=? and kind='run.failed'").all(run);
    assert.deepEqual(JSON.parse(event.payload),{reason:"file_version_conflict",restore_action:mode,restore_path:"clamp.cjs"});
    const count = mode === "delete" ? 2 : 3;
    assert.equal(db.prepare("select count(*) n from operations").get().n, restoring ? 9 : count);
    assert.equal(db.prepare("select count(*) n from runs").get().n, restoring ? 6 : count);
    assert.equal(calls, restoring ? 10 : 2);
    const host = await readTurnOutcomes({
      program, port:Number(port), token:auth, workspace:root,
      checkpoint:{run_id:run, session_id:session}, terminal:"run.failed",
    });
    assert.deepEqual(host.operations, [{operation_id:operation, tool, state:"failed"}]);
    const replay = await cli([...scoped, "watch", run, "--after", "0", "--jsonl", "--diagnostics"], "", 1);
    assert.equal(replay.at(-1).kind, "run.failed");
    assert.equal(replay.at(-1).payload.reason, "file_version_conflict");
    assert.ok(replay.every(e => e.run_id === run));
    const [usage] = await cli([...scoped, "usage", session, "--diagnostics", "--json"]);
    assert.equal(usage.turns.at(-1).run_id, run);
    assert.equal(usage.turns.at(-1).failure_reason, "file_version_conflict");
    assert.equal(usage.summary.total.value, restoring ? 1155 : 223);
    assert.equal(usage.turns.at(-1).requests.length,0);
    assert.ok(!JSON.stringify(replay.at(-1)).includes("clamp.cjs"));
    if (restoring) {
      assert.equal(readFileSync(file,"utf8"),expected);
      const rerun=spawnSync(node,["--test","clamp.test.cjs","reversed.test.cjs"],{cwd:root,encoding:"utf8",timeout:10000});
      assert.equal(rerun.status,0);
      assert.match(rerun.stdout,/pass 6\b/);
    }
    assert.equal(readFileSync(file, "utf8"), expected);
    assert.equal(readFileSync(root + "/clamp.test.cjs", "utf8"), test);
    assert.equal(readFileSync(root + "/reversed.test.cjs", "utf8"), reversed);
    console.error("HANDOFF protected", JSON.stringify({mode, session, run, operation, reason, calls,
      operationState:host.operations[0].state, terminal:replay.at(-1).kind, diagnostic:replay.at(-1).payload.reason,
      totalTokens:usage.summary.total.value, sha256:createHash("sha256").update(expected).digest("hex")}));
  }
  return {
    auth,
    base: "https://127.0.0.1:" + peer.address().port + "/v1",
    mcpEnv:remote?{XMIND_MCP_CONFIG:remote.config}:{},
    async interrupt(child) {
      if(serverCrash||restartPlan){
        assert.equal(calls,serverCrash?2:7);
        const db=new DatabaseSync(local?.db??"/tmp/state.sqlite",{readOnly:true});
        try{if(serverCrash)await server.beforeRestart(db);else context.beforeRestart(db);}finally{db.close();}
        const exit=once(child,"close");
        assert.ok(child.kill("SIGKILL"));
        assert.equal((await exit)[1],"SIGKILL");
        if(serverCrash)await server.verifyShutdown();else context.offlineChange();
        return;
      }
      if(remote){
        await remote.restart();
        const done=once(child,"exit");child.kill();await done;return;
      }
      assert.ok(crash||stopCommand);
      if(commandCrash){
        const alive=pid=>{
          try{process.kill(pid,0);return true;}
          catch(e){if(e.code==="ESRCH")return false;throw e;}
        };
        for(let i=0;i<200 && !existsSync(marker);i++)await new Promise(resolve=>setTimeout(resolve,25));
        const pids=JSON.parse(readFileSync(marker,"utf8"));
        assert.equal(pids.length,2);
        assert.ok(pids.every(pid=>Number.isSafeInteger(pid)&&pid>1&&pid!==child.pid&&alive(pid)));
        assert.notEqual(pids[0],pids[1]);
        local?.files.set("clamp-process.pids",[JSON.stringify(pids)]);
        assert.equal(calls,3);
        const db=new DatabaseSync(local?.db ?? "/tmp/state.sqlite",{readOnly:true});
        try{
          const active=db.prepare("select id,run_id from operations where tool='run_process' and state='executing'").all();
          assert.equal(active.length,1);
          const [{id:operation,run_id:run}]=active;
          assert.equal(db.prepare("select state from runs where id=? and session_id=?").get(run,session).state,"running");
          interrupted={session,first,creation,run,operation,pids};
        }finally{db.close();}
        if(stopCommand){
          interrupted.started=performance.now();
          console.error("COMMAND LIVE",JSON.stringify(interrupted));
          return;
        }
        const exit=once(child,"close"),started=performance.now();
        assert.ok(child.kill("SIGKILL"));
        assert.equal((await exit)[1],"SIGKILL");
        while(pids.some(alive)&&performance.now()-started<5000)await new Promise(resolve=>setTimeout(resolve,25));
        const elapsed=Math.ceil(performance.now()-started);
        assert.deepEqual(pids.filter(alive),[]);
        assert.ok(elapsed<5000);
        console.error("HANDOFF command exit",JSON.stringify({...interrupted,elapsed}));
        return;
      }
      let timer;
      try {
        await Promise.race([waiting.promise,new Promise((_,reject)=>{
          timer=setTimeout(()=>reject(Error("Model did not receive the created file result")),10000);
        })]);
      } finally { clearTimeout(timer); }
      assert.equal(calls,2);
      const db=new DatabaseSync(local?.db ?? "/tmp/state.sqlite",{readOnly:true});
      try {
        assert.equal(db.prepare("select state from runs where id=?").get(first).state,"running");
        assert.equal(db.prepare("select state from operations where id=?").get(creation).state,"succeeded");
      } finally { db.close(); }
      const exit=once(child,"close");
      assert.ok(child.kill("SIGKILL"));
      assert.equal((await exit)[1],"SIGKILL");
      if (offlineEdit) {
        assert.equal(readFileSync(file,"utf8"),source);
        appendFileSync(file,addition,{flag:constants.O_WRONLY|constants.O_APPEND|constants.O_NOFOLLOW});
        local?.files.get("clamp.cjs").push(expectedFile);
        assert.equal(readFileSync(file,"utf8"),expectedFile);
      }
      console.error("HANDOFF crash",JSON.stringify({session,run:first,operation:creation}));
    },
    async configure(child, restart=false) {
      port=undefined;
      let output = "";
      for await (const chunk of child.stdout.iterator({
        destroyOnReturn: false,
      })) {
        output += chunk;
        const match = output.match(
          /Server listening on http:\/\/127\.0\.0\.1:(\d+)/,
        );
        if (match) {
          port = match[1];
          child.stdout.resume();
          break;
        }
      }
      assert.ok(port);
      if (restart) {
        if(remote||restartPlan||serverCrash)return;
        assert.ok(crash && calls===(commandCrash?3:2));
        assert.equal(readFileSync(file,"utf8"),expectedFile);
        const events=await cli([...scoped,"watch",commandCrash?interrupted.run:first,"--after",commandCrash?"0":String(cursor),"--jsonl","--diagnostics"],"",1);
        assert.equal(events.at(-1).kind,"run.failed");
        assert.equal(events.at(-1).payload.reason,"server_restart");
        return;
      }
      await cli([
        "save-profile",
        "handoff",
        "openai.compatible",
        "handoff-test",
        "0",
        "TEST_KEY",
        "--activate",
      ]);
      if (local?.catalogue) {
        await cli(["save-profile","test-18bc019f-968a-43fb-bfa2-445656e13589",
          "openai.compatible","handoff-test","1","TEST_KEY"], "", 0, secondKey);
        return;
      }
      if(browserTest||server||repositoryTest||cpp||remote||discovery||context)return;
      const [caps] = await cli([...scoped, "capabilities", "--json"]);
      assert.ok(caps.jsonl_commands.includes("exec"));
      const events = await cli(
        ["exec", ...scoped, "--stdin", "--jsonl", "--protocol", "1"],
        JSON.stringify({
          request_id: "clamp-create",
          prompt:
            "Create "+relative+" exporting a function that clamps a number to a minimum and maximum. Leave the tests alone.",
        }),
        4,
      );
      const last = events.at(-1);
      session = last.session_id;
      first = last.run_id;
      cursor = last.seq;
      console.error("HANDOFF CLI", session, first, last.kind, cursor);
      assert.ok(session && first && cursor);
      assert.equal(last.kind, "operation.awaiting_approval");
      assert.equal(last.request_id, "clamp-create");
      const [proposal] = await cli([
        ...scoped,
        "review",
        first,
        last.payload.operation_id,
        "--json",
      ]);
      creation = proposal.operation_id;
      primaryId = proposal.workspace_id;
      assert.equal(proposal.session_id, session);
      assert.equal(proposal.tool, "create_file");
      const args = JSON.parse(proposal.arguments_json);
      assert.equal(args.path, relative);
      assert.equal(args.after_content, source);
      const [commands] = await cli([...scoped, "commands", session, "--json"]);
      console.error("HANDOFF permission", commands.access_mode);
      assert.equal(commands.access_mode, "default");
      assert.equal(commands.workspace.workspace_id, proposal.workspace_id);
      assert.equal(
        commands.workspace.workspace_revision,
        proposal.workspace_revision,
      );
      assert.ok(!existsSync(file));
    },
    changeDuringReview,
    get failure() { return failure; },
    dispose() {
      remote?.dispose();
      peer.close();
      peer.closeAllConnections();
    },
    async close() {
      this.dispose();
      if (failure) throw failure;
      if (local?.catalogue) {
        assert.equal(catalogues, 2);
        assert.equal(secondReads, 1);
        assert.equal(calls, 0);
        console.error("MAC CATALOGUE PASS 2 active reads 1 alternate read 0 inference calls");
        return;
      }
      const db = new DatabaseSync(local?.db ?? "/tmp/state.sqlite", { readOnly: true });
      if(context){try{return await context.audit(db,calls,cli,scoped);}finally{db.close();}}
      if(discovery){try{return await discovery.audit(db,calls,cli,scoped);}finally{db.close();}}
      if(remote){try{return remote.audit(db,calls);}finally{db.close();}}
      if(browserTest){try{return await browserTest.audit(db,calls,cli,scoped);}finally{db.close();if(linuxBrowser)await browserTest.dispose();}}
      if(server){try{return await server.audit(db,calls,cli,scoped);}finally{db.close();}}
      if(repositoryTest){try{return await repositoryTest.audit(db,calls,cli,scoped,sourceTest?{port,auth}:undefined);}finally{db.close();}}
      if(cpp){try{return await cpp.audit(db,calls,cli,scoped);}finally{db.close();}}
      if (conflict) {
        try { return await auditConflict(db); } finally { db.close(); }
      }
      const runs = db
        .prepare("select id,session_id,state from runs order by rowid")
        .all();
      const ops = db
        .prepare("select id,run_id,tool,state from operations order by rowid")
        .all();
      if(resume){
        try{
          assert.equal(calls,4);
          assert.equal(first,runs[0].id);
          assert.deepEqual(runs.map(r=>[r.session_id,r.state]),[[session,"failed"],[session,denyResume?"cancelled":failResume?"failed":"completed"]]);
          const expected=[[creation,first,"create_file","succeeded"]];
          if(denyResume)expected.push([ops[1].id,runs[1].id,"replace_file","denied"]);
          assert.deepEqual(ops.map(o=>[o.id,o.run_id,o.tool,o.state]),expected);
          const [usage]=await cli([...scoped,"usage",session,"--diagnostics","--json"]);
          assert.deepEqual(usage.turns.map(t=>t.requests.length),[2,2]);
          assert.equal(usage.turns[0].failure_reason,"provider_http_error");
          const failure=JSON.parse(db.prepare("SELECT payload FROM events WHERE kind='run.failed' AND run_id=?").get(first).payload);
          assert.equal(failure.status,delayedResume?503:504);
          if(delayedResume)assert.ok(failure.retry_at_ms>=resumeAfter);
          if(failResume||denyResume){
            const kind=denyResume?"run.cancelled":"run.failed";
            const events=db.prepare("SELECT payload FROM events WHERE kind=? AND run_id=?").all(kind,runs[1].id);
            assert.equal(events.length,1);
            const terminal=JSON.parse(events[0].payload);
            if(denyResume){
              assert.equal(terminal.reason,"permission_denied");
              assert.equal(usage.turns[1].cancellation_reason,terminal.reason);
            }else{
              assert.equal(terminal.status,502);
              assert.equal(usage.turns[1].failure_reason,"provider_http_error");
            }
          }
          assert.equal(readFileSync(file,"utf8"),source);
          const result=spawnSync(node,["--test","clamp.test.cjs"],{cwd:root,encoding:"utf8",timeout:10000});
          assert.equal(result.status,0);
          assert.match(result.stdout,/pass 5/);
          console.error("RESUME JOURNAL PASS",JSON.stringify({session,first,second:runs[1].id,creation,calls}));
          return;
        }finally{db.close();}
      }
      if(switching){
        try{
          if(guidance){
            const expectedFailure=checkoutConflict?"git_checkout_changed":"repository_guidance_changed";
            assert.equal(calls,nested?9:stopStream?5:4);
            if(changeOrigin){
              for(const {payload} of db.prepare("SELECT payload FROM events").all())
                assert.doesNotMatch(payload,/example\.invalid\/fixture|replaced-origin/);
            }
            const watch=await cli([...scoped,"watch",first,"--after","0","--jsonl","--diagnostics"],"",1);
            assert.equal(watch.at(-1).payload.reason,expectedFailure);
            const [usage]=await cli([...scoped,"usage",session,"--diagnostics","--json"]);
            assert.equal(usage.turns.find(t=>t.run_id===first).failure_reason,expectedFailure);
            assert.deepEqual(runs.map(r=>[r.session_id,r.state]),[[session,"failed"],...Array(nested?4:1).fill([session,"completed"])]);
            assert.equal(runs[0].id,first);
            assert.deepEqual(ops.map(o=>[o.run_id,o.tool,o.state]),[[first,"create_file","failed"],[runs[1].id,"create_file","succeeded"],
              ...runs.slice(2).map(r=>[r.id,"replace_file","succeeded"])]);
            assert.equal(ops[0].id,creation);
            assert.equal(JSON.parse(db.prepare("SELECT payload FROM events WHERE run_id=? AND kind='run.failed'").get(first).payload).reason,expectedFailure);
          }else{
            assert.equal(calls,2);
            assert.deepEqual(runs.map(r=>[r.id,r.session_id,r.state]),[[first,session,"completed"]]);
            assert.deepEqual(ops.map(o=>[o.id,o.run_id,o.tool,o.state]),[[creation,first,"create_file","succeeded"]]);
          }
          const rows=db.prepare("SELECT * FROM session_inbox").all();
          assert.equal(rows.length,1);
          const [item]=rows;
          assert.deepEqual([item.session_id,item.workspace_id,item.state,item.run_id],[session,primaryId,"cancelled",null]);
          assert.equal(item.content,"Add a comment to clamp.cjs only in the original project.");
          assert.equal(readFileSync(file,"utf8"),nested?fixed:source);
          if(nested){
            const check=spawnSync(node,["-p","require('./packages/shared/clamp.cjs')(0,3,-2)"],{cwd:root,encoding:"utf8",timeout:10000});
            assert.equal(check.status,0);
            assert.equal(check.stdout.trim(),"0");
            repository?.verify();
            const context=await cli([...scoped,"chat",session],"/exit\n");
            const current=expectedCheckout(false);
            const label=current.branch||"detached@"+current.revision.slice(0,12);
            assert.ok(context.split(/\r?\n/).some(line=>line.endsWith(" · Git  "+label)),"Missing CLI checkout");
            console.error("CLI CHECKOUT PASS",label);
          }
          assert.ok(!existsSync(root+"/xlang3/clamp.cjs"));
          const identity=path=>{
            const s=statSync(path,{bigint:true});
            return "posix-local-file-v1:"+s.dev+":"+s.ino;
          };
          assert.equal(primaryId,identity(root));
          const secondary=identity(root+"/xlang3");
          assert.notEqual(secondary,primaryId);
          const op=db.prepare("SELECT workspace,arguments FROM operations WHERE id=?").get(creation);
          assert.equal(op.workspace,primaryId);
          assert.equal(JSON.parse(op.arguments).workspace_id,primaryId);
          const other=new DatabaseSync((local?.db??"/tmp/state.sqlite")+"."+secondary+".sqlite",{readOnly:true});
          try{
            if(guidance){
              const verify=(journal,workspace,expected)=>{
                const rows=journal.prepare("SELECT arguments,workspace FROM operations ORDER BY rowid").all();
                assert.equal(rows.length,expected.length);
                for(const [i,row] of rows.entries()){
                  const bound=JSON.parse(row.arguments).repository_guidance;
                  assert.equal(row.workspace,workspace);
                  const primaryNested=nested&&workspace===primaryId;
                  if(primaryNested)assert.deepEqual(bound.checkout,expectedCheckout(i===0));
                  assert.equal(bound.directory,primaryNested?"packages/shared":".");
                  const rules=expected[i];
                  assert.equal(bound.sources.length,rules.length);
                  for(const [index,[path,text]] of rules.entries()){
                    const source=bound.sources[index];
                    assert.equal(source.workspace_id,workspace);
                    assert.equal(source.path,path);
                    assert.equal(source.content_sha256,createHash("sha256").update(text).digest("hex"));
                    assert.equal(source.byte_count,Buffer.byteLength(text));
                    assert.equal(source.content,undefined);
                  }
                }
              };
              const parent=[instructions,added];
              const edit=[parent,["packages/shared/AGENTS.md",leaf]];
              const restore=[["AGENTS.md",restoreRoot],...edit];
              verify(db,primaryId,[[],[parent],...(nested?[edit,restore,restore]:[])]);
              if(stopStream){
                assert.equal(disconnected.finished,false);
                const turns=other.prepare("select id,session_id,state from runs order by rowid").all();
                assert.deepEqual(turns.map(r=>r.state),["cancelled","completed"]);
                assert.equal(turns[0].session_id,turns[1].session_id);
                for(const table of ["operations","session_inbox"])
                  assert.equal(other.prepare("select count(*) n from "+table).get().n,0);
                const events=other.prepare("select kind from events where run_id=? order by seq").all(turns[0].id).map(e=>e.kind);
                assert.ok(events.includes("model.tool_delta"));
                assert.equal(events.filter(k=>k==="run.cancelled").length,1);
                assert.ok(!events.some(k=>["conversation.tool_turn","conversation.assistant","tool.started"].includes(k)));
                const [usage]=await cli(["--workspace",root+"/xlang3","usage",turns[0].session_id,"--diagnostics","--json"]);
                assert.deepEqual(usage.turns.map(t=>[t.run_id,t.state,t.requests.length]),turns.map(t=>[t.id,t.state,1]));
                const [attempt,reply]=usage.turns.map(t=>t.requests[0]);
                assert.equal(attempt.status,"unconfirmed");
                assert.ok(Number.isSafeInteger(attempt.ttft)&&attempt.ttft>=100&&attempt.ttft<=attempt.ms);
                const keys=["input","output","cache","total"];
                assert.ok(keys.every(k=>attempt[k]===undefined));
                assert.deepEqual(keys.map(k=>reply[k]),[105,10,20,115]);
                console.error("STREAM TIMING",attempt.ttft,attempt.ms);
                console.error("STREAM JOURNAL PASS",JSON.stringify({turns,disconnected,calls}));
                return;
              }
              verify(other,secondary,[[["AGENTS.md",readFileSync(root+"/xlang3/AGENTS.md","utf8")]]]);
              assert.deepEqual(other.prepare("SELECT state FROM operations").all().map(o=>o.state),[stopAcross?"cancelled":"denied"]);
              assert.deepEqual(other.prepare("SELECT state FROM runs").all().map(o=>o.state),["cancelled"]);
              assert.equal(other.prepare("SELECT count(*) n FROM session_inbox").get().n,0);
              console.error("GUIDANCE JOURNAL PASS",JSON.stringify({session,first,second:runs[1].id,creation,calls}));
              return;
            }
            for(const table of ["sessions","runs","operations","session_inbox"])
              assert.equal(other.prepare("SELECT count(*) n FROM "+table).get().n,0,table);
          }finally{other.close();}
          console.error("WORKSPACE JOURNAL PASS",JSON.stringify({session,run:first,primary:primaryId,secondary,inbox:item.id,creation,calls}));
          return;
        }finally{db.close();}
      }
      if(commandCrash){
        try{
          const {run,operation,pids}=interrupted;
          if(stopCommand){
            assert.equal(calls,6);
            assert.deepEqual(runs.map(r=>[r.session_id,r.state]),["completed","cancelled","failed","completed"].map(state=>[session,state]));
            assert.equal(runs[0].id,first);
            assert.equal(runs[1].id,run);
            assert.deepEqual(ops.map(o=>[o.run_id,o.tool,o.state]),[[first,"create_file","succeeded"],
              [run,"run_process","failed"],[runs[2].id,"run_process","cancelled"],[runs[3].id,"run_process","succeeded"]]);
            assert.equal(ops[1].id,operation);
            const receipt=JSON.parse(db.prepare("select result from operations where id=?").get(operation).result);
            assert.equal(receipt.reconciliation.acknowledges_possible_side_effects,true);
            assert.equal(db.prepare("select count(*) n from events where run_id=? and kind='operation.reconciled'").get(run).n,1);
            assert.equal(receipt.termination,"cancelled");
            assert.equal(receipt.operation_id,operation);
            for(const pid of pids)assert.throws(()=>process.kill(pid,0),{code:"ESRCH"});
            assert.equal(readFileSync(marker,"utf8"),JSON.stringify(pids));
            assert.equal(readFileSync(file,"utf8"),source);
            const events=await cli([...scoped,"watch",run,"--after","0","--jsonl","--diagnostics"],"",130);
            assert.equal(events.filter(e=>e.kind==="run.cancelled").length,1);
            const [usage]=await cli([...scoped,"usage",session,"--diagnostics","--json"]);
            assert.deepEqual(usage.turns.map(t=>[t.state,t.requests.length]),[["completed",2],["cancelled",1],["failed",1],["completed",2]]);
            const {elapsed}=interrupted;
            console.error("COMMAND STOP JOURNAL PASS",JSON.stringify({session,run,operation,pids,elapsed}));
            return;
          }
          assert.equal(calls,8);
          const blocked=runs[2].id,attempt=ops[2].id;
          const edit=runs[3].id,write=ops[3].id,inspect=runs[4].id;
          assert.deepEqual(runs.map(r=>[r.session_id,r.id,r.state]),[[session,first,"completed"],[session,run,"failed"],[session,blocked,"failed"],[session,edit,"failed"],[session,inspect,"completed"]]);
          assert.deepEqual(ops.map(o=>[o.id,o.run_id,o.tool,o.state]),[[creation,first,"create_file","succeeded"],
            [operation,run,"run_process","uncertain"],[attempt,blocked,"run_process","cancelled"],[write,edit,"replace_file","cancelled"]]);
          const writeEvents=db.prepare("select kind from events where run_id=? and kind like 'operation.%' order by seq").all(edit).map(row=>row.kind);
          assert.deepEqual(writeEvents,["operation.cancelled"]);
          const change=db.prepare("select arguments,decision_actor,result from operations where id=?").get(write);
          assert.equal(change.decision_actor,"");
          const hold={reason:"workspace_effect_uncertain",blocking_run_id:run,blocking_operation_id:operation};
          assert.deepEqual(JSON.parse(change.result),hold);
          const plan=JSON.parse(change.arguments);
          assert.deepEqual([plan.path,plan.before_content,plan.after_content],["clamp.cjs",source,fixed]);
          console.error("HANDOFF protected edit",JSON.stringify({session,edit,write,inspect,writeEvents,sha256:createHash("sha256").update(readFileSync(file)).digest("hex")}));
          const events=await cli([...scoped,"watch",blocked,"--after","0","--jsonl","--diagnostics"],"",1);
          assert.equal(events.at(-1).kind,"run.failed");
          assert.equal(events.at(-1).payload.reason,"workspace_effect_uncertain");
          const lifecycle=db.prepare("select kind from events where run_id=? and kind like 'operation.%' order by seq").all(blocked).map(row=>row.kind);
          assert.deepEqual(lifecycle,["operation.cancelled"]);
          const {decision_actor:actor,result}=db.prepare("select decision_actor,result from operations where id=?").get(attempt);
          assert.equal(actor,"");
          assert.deepEqual(JSON.parse(result),hold);
          assert.ok(!events.some(e=>["operation.awaiting_approval","operation.ready","operation.executing"].includes(e.kind)));
          console.error("HANDOFF preflight",JSON.stringify({blocked,attempt,events:lifecycle,actor}));
          const receipt=JSON.parse(db.prepare("select result from operations where id=?").get(operation).result);
          assert.equal(receipt.reason,"server_restart");
          assert.equal(readFileSync(marker,"utf8"),JSON.stringify(pids));
          assert.equal(readFileSync(file,"utf8"),source);
          assert.equal(readFileSync(root+"/reversed.test.cjs","utf8"),reversed);
          const [usage]=await cli([...scoped,"usage",session,"--diagnostics","--json"]);
          assert.deepEqual(usage.turns.map(t=>t.requests.length),[2,1,1,2,2]);
          assert.equal(usage.turns[1].failure_reason,"server_restart");
          assert.equal(usage.turns[2].failure_reason,"workspace_effect_uncertain");
          assert.equal(usage.turns[3].failure_reason,"workspace_effect_uncertain");
          assert.equal(usage.summary.total.value,916);
          console.error("HANDOFF command recovery",JSON.stringify({session,run,operation,blocked,attempt,calls,state:ops[1].state,reason:receipt.reason,tokens:usage.summary.total.value}));
          return;
        }finally{db.close();}
      }
      if (crash) {
        try {
          assert.equal(calls,4);
          const resumed=runs.at(-1);
          if (offlineEdit) {
            const undo=runs[1].id;
            const events=await cli([...scoped,"watch",undo,"--after","0","--jsonl","--diagnostics"],"",1);
            assert.equal(events.at(-1).kind,"run.failed");
            assert.equal(events.at(-1).payload.reason,"file_version_conflict");
            assert.ok(!events.some(e=>e.kind==="operation.awaiting_approval"));
            assert.ok(!JSON.stringify(events.at(-1)).includes("clamp.cjs"));
            assert.equal(readFileSync(file,"utf8"),expectedFile);
            const probe=spawnSync(node,["-p","require('./clamp.cjs').unit"],{cwd:root,encoding:"utf8",timeout:10000});
            assert.equal(probe.status,0);
            assert.equal(probe.stdout.trim(),"degrees");
            console.error("HANDOFF offline edit",JSON.stringify({session,undo,sha256:createHash("sha256").update(expectedFile).digest("hex")}));
          }
          assert.deepEqual(runs.map(r=>[r.session_id,r.state]),
            [[session,"failed"],...(offlineEdit?[[session,"failed"]]:[]),[session,"completed"]]);
          assert.equal(runs[0].id,first);
          assert.equal(ops[0].id,creation);
          assert.deepEqual(ops.map(o=>[o.run_id,o.tool,o.state]),[[first,"create_file","succeeded"],[resumed.id,"run_process","succeeded"]]);
          const receipt=JSON.parse(db.prepare("select result from operations where id=?").get(creation).result);
          assert.equal(receipt.after_sha256,createHash("sha256").update(source).digest("hex"));
          assert.equal(readFileSync(file,"utf8"),expectedFile);
          const independent=spawnSync(node,["--test","clamp.test.cjs"],{cwd:root,encoding:"utf8",timeout:10000});
          assert.equal(independent.status,0);
          assert.match(independent.stdout,/pass 5\b/);
          const [usage]=await cli([...scoped,"usage",session,"--diagnostics","--json"]);
          assert.deepEqual(usage.turns.map(t=>t.requests.length),offlineEdit?[2,0,2]:[2,2]);
          if(offlineEdit)assert.equal(usage.turns[1].failure_reason,"file_version_conflict");
          assert.equal(usage.turns[0].failure_reason,"server_restart");
          const requests=usage.turns.flatMap(t=>t.requests);
          assert.deepEqual(requests.map(r=>[r.input??null,r.output??null,r.cache??null]),
            [[101,10,20],[null,null,null],[103,10,20],[104,10,20]]);
          assert.deepEqual(requests.map(r=>r.status),["completed","interrupted","completed","completed"]);
          console.error("HANDOFF recovered",JSON.stringify({session,first,second:resumed.id,creation,
            command:ops[1].id,sha256:receipt.after_sha256,requests:requests.map(r=>r.status)}));
          return;
        } finally { db.close(); }
      }
      const changes = db.prepare("select arguments,result from operations where tool='replace_file' and state='succeeded' order by rowid").all();
      const cycle = db.prepare("select id,result from operations order by rowid limit 3").all();
      db.close();
      const denial = runs.pop(), denied = ops.pop();
      assert.equal(denial.session_id, session);
      assert.equal(denial.state, "failed");
      assert.equal(denied.run_id, denial.id);
      assert.equal(denied.tool, "replace_file");
      assert.equal(denied.state, "denied");
      console.error("HANDOFF denied " + JSON.stringify({session, run:denial.id, operation:denied.id}));
      assert.equal(changes.length, 3);
      const hash = text => createHash("sha256").update(text).digest("hex");
      const [created, removed, recreated] = cycle.map(row => JSON.parse(row.result));
      assert.equal(removed.file_id, created.file_id);
      assert.equal(removed.operation_id, ops[1].id);
      assert.equal(removed.after_exists, false);
      assert.equal(removed.removed_sha256, hash(source));
      assert.equal(removed.removed_size, Buffer.byteLength(source));
      for (const receipt of [created, removed, recreated]) {
        assert.equal(receipt.path, "clamp.cjs");
        assert.equal(receipt.workspace_id, created.workspace_id);
        assert.equal(receipt.parent_id, created.parent_id);
      }
      for (const receipt of [created, recreated]) {
        assert.equal(receipt.after_sha256, removed.removed_sha256);
        assert.equal(receipt.size, removed.removed_size);
      }
      console.error("HANDOFF cycle", JSON.stringify({ids:cycle.map(row => row.id),
        sha256:removed.removed_sha256, bytes:removed.removed_size}));
      for (const [i, change] of changes.entries()) {
        const plan = JSON.parse(change.arguments), receipt = JSON.parse(change.result);
        const [before, after] = i === 1 ? [fixed, source] : [source, fixed];
        assert.equal(plan.path, "clamp.cjs");
        assert.equal(receipt.path, plan.path);
        assert.equal(plan.before_content, before);
        assert.equal(plan.after_content, after);
        assert.equal(receipt.before_sha256, hash(before));
        assert.equal(receipt.after_sha256, hash(after));
        console.error("HANDOFF change", receipt.before_sha256, receipt.after_sha256);
      }
      console.error("HANDOFF journal " + JSON.stringify({ runs, ops, calls }));
      assert.equal(runs.length, 7);
      assert.equal(ops[0].id, creation);
      assert.deepEqual(
        ops.map((o) => o.state),
        Array(10).fill("succeeded"),
      );
      assert.equal(runs[0].id, first);
      assert.ok(
        runs.every((r) => r.session_id === session && r.state === "completed"),
      );
      assert.equal(readFileSync(file, "utf8"), fixed);
      assert.equal(readFileSync(root + "/reversed.test.cjs", "utf8"), reversed);
      assert.equal(readFileSync(root + "/clamp.test.cjs", "utf8"), test);
      assert.deepEqual(
        ops.map((o) => o.tool),
        ["create_file", "patch_file", "create_file", "run_process", "run_process", "replace_file", "run_process", "run_process", "replace_file", "replace_file"],
      );
      const resumed = await cli([
        ...scoped,
        "watch",
        first,
        "--after",
        String(cursor),
        "--jsonl",
      ]);
      assert.ok(resumed.every((e) => e.seq > cursor && e.run_id === first));
      assert.equal(resumed.at(-1).kind, "run.completed");
      const [usage] = await cli([
        ...scoped,
        "usage",
        session,
        "--diagnostics",
        "--json",
      ]);
      assert.deepEqual(
        usage.turns.map((t) => t.run_id),
        [...runs, denial].map((r) => r.id),
      );
      assert.deepEqual(
        usage.turns.map((t) => t.requests.length),
        [2, 0, 0, 2, 6, 0, 0, 0],
      );
      assert.equal(usage.turns.at(-1).failure_reason, "permission_denied");
      assert.deepEqual(
        usage.turns.flatMap((t) =>
          t.requests.map((r) => [r.input, r.output, r.cache, r.total]),
        ),
        Array.from({length: 10}, (_, i) => [101+i, 10, 20, 111+i]),
      );
      for (const [field, value] of Object.entries({
        input: 1055,
        output: 100,
        total: 1155,
        cache: 200,
      }))
        assert.equal(usage.summary[field].value, value);
      for (const [i, run] of runs.entries()) {
        const [outcome] = await cli([...scoped, "outcomes", run.id, "--json"]);
        assert.equal(outcome.session_id, session);
        assert.equal(outcome.run_id, run.id);
        const expected = ops.filter(op => op.run_id === run.id);
        assert.deepEqual(outcome.operations.map(op => op.operation_id), expected.map(op => op.id));
        const checks = outcome.operations.filter(op => op.process).map(({process}) => [
          process.exit_code, process.reported_tests?.passed, process.reported_tests?.failed,
        ]);
        const host = await readTurnOutcomes({
          program, port: Number(port), token: auth, workspace: root,
          checkpoint: {run_id:run.id, session_id:session}, terminal:"run.completed",
        });
        assert.deepEqual(host.operations.map(op => op.operation_id), expected.map(op => op.id));
        const actions = [ ["add"], ["delete"], ["add"], [], ["update"], ["update"], ["update"] ][i];
        const changes = host.operations.filter(op => op.tool !== "run_process").map(op => op.change);
        console.error("HANDOFF actions", i+1, JSON.stringify(changes.map(c => c?.action)));
        assert.deepEqual(changes.map(c => c?.action), actions);
        assert.ok(changes.every(c => c.path === "clamp.cjs" && c.folder_id === host.workspace_id && c.workspace_revision === 1));
        const labels = host.operations.filter(op => op.process).map(op => op.process.test_status);
        assert.deepEqual(labels, i >= 5 ? [] : [[], [], [], ["passed"], ["failed","passed","passed"]][i]);
        console.error("HANDOFF test outcomes", i+1, JSON.stringify(checks), labels.join(" "));
        assert.deepEqual(checks, i >= 5 ? [] : [[], [], [], [[0,5,0]], [[1,0,1],[0,1,0],[0,6,0]]][i]);
      }
      assert.equal(calls, 10);
      const independent = spawnSync(node, ["--test", "clamp.test.cjs", "reversed.test.cjs"], {
        cwd: root,
        encoding: "utf8",
        timeout: 5000,
      });
      assert.equal(independent.status, 0);
      assert.match(independent.stdout, /pass 6/);
      const oracle = spawnSync(
        node,
        [
          "-e",
          "const f=require('./clamp.cjs');for(let i=-50;i<=50;i++)for(const [a,b] of [[1,7],[7,1],[1,1]])if(f(i,a,b)!==[a,b,i].sort((x,y)=>x-y)[1])process.exit(1)",
        ],
        { cwd: root, timeout: 5000 },
      );
      assert.equal(oracle.status, 0);
      // Scope every inverse to the same successful redo. Neither a denial nor
      // a conflict may consume that saved version or overwrite newer bytes.
      const suffix = "// Simulated developer edit during restore review.\n";
      const ledger = new DatabaseSync(local?.db ?? "/tmp/state.sqlite", {readOnly:true});
      const requestRestore = async () => {
        const response = await fetch("http://127.0.0.1:" + port + "/v1/operations/" + ops.at(-1).id + "/restore", {
          method:"POST", headers:{Authorization:"Bearer " + auth, "Content-Type":"application/json"},
          body:JSON.stringify({session_id:session}), signal:AbortSignal.timeout(5000),
        });
        assert.equal(response.status, 202);
        const run = await response.json();
        assert.equal(run.restored_operation_id, ops.at(-1).id);
        assert.equal(run.session_id, session);
        return run.id;
      };
      async function waitForRow(query, id) {
        const stmt = ledger.prepare(query);
        for (let i = 0; i < 150; i++) {
          const row = stmt.get(id);
          if (row) return row;
          await new Promise(resolve => setTimeout(resolve, 40));
        }
        throw Error("Missing restore evidence for " + id);
      }
      async function failedRun(id) {
        const row = await waitForRow("select payload from events where run_id=? and kind='run.failed'", id);
        const run = ledger.prepare("select state,session_id from runs where id=?").get(id);
        assert.equal(run.session_id, session);
        assert.equal(run.state, "failed");
        return JSON.parse(row.payload).reason;
      }
      try {
        for (const decision of ["deny", "allow"]) {
          const id = await requestRestore();
          const pending = await waitForRow("select id from operations where run_id=? and state='awaiting_approval'", id);
          const [review] = await cli([...scoped, "review", id, pending.id, "--json"]);
          assert.equal(review.session_id, session);
          assert.equal(review.operation_id, pending.id);
          assert.equal(review.tool, "replace_file");
          const plan = JSON.parse(review.arguments_json);
          assert.equal(plan.path, "clamp.cjs");
          assert.equal(plan.before_content, fixed);
          assert.equal(plan.after_content, source);
          assert.equal(readFileSync(file, "utf8"), fixed);
          if (decision === "allow") {
            local?.files.get("clamp.cjs").push(fixed + suffix);
            appendFileSync(file, suffix, {flag:constants.O_WRONLY | constants.O_APPEND | constants.O_NOFOLLOW});
          }
          const [receipt] = await cli([...scoped, "decide", id, pending.id, "--stdin", "--json"],
            JSON.stringify({review_id:review.review_id, decision}));
          assert.equal(receipt.operation_id, pending.id);
          assert.equal(receipt.run_id, id);
          assert.equal(receipt.review_id, review.review_id);
          assert.equal(receipt.decision, decision);
          const reason = await failedRun(id);
          const rows = ledger.prepare("select state from operations where run_id=?").all(id);
          assert.equal(rows.length, 1);
          console.error("HANDOFF decision", decision, id, pending.id, receipt.state, rows[0].state, reason);
          assert.equal(receipt.state, decision === "deny" ? "denied" : "ready");
          assert.equal(rows[0].state, decision === "deny" ? "denied" : "failed");
          assert.equal(reason, decision === "deny" ? "permission_denied" : "file_version_conflict");
          const watch = [...scoped, "watch", id, "--after", "0", "--jsonl"];
          const basic = await cli(watch, "", 1);
          assert.equal(basic.at(-1).kind, "run.failed");
          assert.equal(basic.at(-1).payload.reason, undefined);
          const diagnostics = await cli([...watch, "--diagnostics"], "", 1);
          assert.equal(diagnostics.at(-1).payload.reason, reason);
          const [history] = await cli([...scoped, "usage", session, "--diagnostics", "--json"]);
          const turn = history.turns.find(t => t.run_id === id);
          assert.equal(turn.failure_reason, reason);
          assert.equal(turn.requests.length, 0);
          assert.equal(history.summary.total.value, 1155);
          console.error("HANDOFF replay", id, reason, "private by default, watch and usage agree");
          assert.equal(readFileSync(file, "utf8"), decision === "deny" ? fixed : fixed + suffix);
        }
        const stale = await requestRestore();
        assert.equal(await failedRun(stale), "file_version_conflict");
        assert.equal(ledger.prepare("select count(*) as n from operations where run_id=?").get(stale).n, 0);
        assert.equal(ledger.prepare("select count(*) as n from operations").get().n, 13);
        assert.equal(readFileSync(file, "utf8"), fixed + suffix);
        console.error("HANDOFF conflict", stale, "file_version_conflict 0 operations, developer edit preserved");
      } finally {
        ledger.close();
      }
      console.error("HANDOFF PASS 3 turns 10 requests 6 tests + undo and redo");
    },
  };
}
