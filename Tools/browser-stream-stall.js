// Insert before the module export in a disposable browser.js. Load in a private
// loopback fixture. No generated events, synthetic model answers or writes.
(()=>{
  if(location.hostname!=='127.0.0.1')throw new Error('Use a loopback test view');
  const prototype=BrowserSessionClient.prototype;
  const open=prototype.openEventStream;
  let root,attempts=0;
  const started=[];
  const report=state=>{
    const offsets=started.map(time=>Math.round(time-started[0]));
    document.title='xMind stream test · '+state+' · '+root+' · '+offsets.join(',');
  };
  prototype.openEventStream=async function(route,signal){
    const response=await open.call(this,route,signal);
    const match=/\/runs\/([a-f0-9]{32})\/(?:tree-)?events\/stream\?after=\d+$/.exec(route);
    if(!match||!response.ok||signal?.aborted||attempts>=4||root&&root!==match[1])return response;
    root=match[1];started.push(performance.now());
    const number=++attempts;
    report('silent '+number);
    if(number===4)prototype.openEventStream=open;
    // Keep the real upstream body unread until the production reader gives up.
    const body=new ReadableStream({cancel(){
      report('cancelled '+number);
      return response.body.cancel();
    }});
    return new Response(body,{headers:response.headers});
  };
})();
