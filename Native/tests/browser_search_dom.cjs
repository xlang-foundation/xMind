// Offline Edge fixture for the exact isolated-world code used by browser_use.
// Run with playwright-core installed and Microsoft Edge available.
const {chromium}=require('playwright-core');
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const dom=readFileSync(require.resolve('../src/browser_dom.hpp'),'utf8').split('R"JS(')[1].split(')JS"')[0];
(async()=>{
  const edge=await chromium.launch({channel:'msedge',args:['--use-mock-keychain']});
  try{
    const page=await edge.newPage();
    const source='https://docs.example.org/reference/Array/map';
    const unsafe=['http://docs.example.org/map',source+'?q=private',source+'#section',
      'https://localhost/map','https://127.0.0.1/map','https://docs.example.org/token/abc',
      'https://demo.local/map','https://docs.example.org:8080/map','https://demo:pw@docs.example.org/map'];
    const list=[source,...unsafe].map((url,i)=>
      '<li class="b_algo"><h2><a href="'+url+'">Example '+i+'</a></h2></li>').join('');
    await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:
      route.request().url().startsWith('https://www.bing.com/search')
        ? '<ul id="b_results" style="visibility:hidden">'+list+'</ul>'
        : '<link rel="canonical" href="'+source+'"><main><h1>Observed page</h1></main>'}));
    const client=await page.context().newCDPSession(page);
    async function observe(args){
      const {frameTree}=await client.send('Page.getFrameTree');
      const {executionContextId}=await client.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'xmind-controls'});
      const response=await client.send('Runtime.evaluate',{contextId:executionContextId,returnByValue:true,
        expression:dom+'('+JSON.stringify({controlScope:'fixture',start:0,...args})+')'});
      assert.equal(response.exceptionDetails,undefined);
      return response.result.value;
    }
    const snapshot={action:'snapshot'};
    await page.goto('https://www.bing.com/search?q=fixture');
    const hidden=await observe(snapshot);
    assert.equal(hidden.searchResults,undefined);
    assert.doesNotMatch(JSON.stringify(hidden),/Example 0/);
    await page.evaluate(()=>document.querySelector('#b_results').style.visibility='visible');
    const results=await observe(snapshot);
    assert.equal(results.searchResults.length,unsafe.length+1);
    assert.doesNotMatch(JSON.stringify(results),/q=private|demo:pw|reference\/Array/);
    for(const [i,link] of results.searchResults.entries()){
      const point=await observe({action:'click',index:link.index});
      assert.equal(point.citationCandidate,i===0?source:'');
    }
    // A result can change from a redirect to a direct link while waiting
    // for approval. Neither the click nor the old index may survive.
    const original=results.searchResults[0].index;
    await page.locator('#b_results a').first().evaluate(e=>e.href+='-updated');
    const changed=await observe({action:'click',index:original});
    assert.equal(changed.stale,true);
    const refreshed=(await observe(snapshot)).searchResults;
    assert.notEqual(refreshed[0].index,original);
    assert.equal(refreshed[1].index,results.searchResults[1].index);
    assert.ok((await observe({action:'click',index:original})).error);
    await page.goto(source);
    assert.equal((await observe(snapshot)).citation,undefined);
    assert.equal((await observe(snapshot)).matchesRequestedUrl,undefined);
    assert.equal((await observe({...snapshot,requestedUrl:source})).matchesRequestedUrl,true);
    const changed=await observe({...snapshot,requestedUrl:source+'?q=private'});
    assert.equal(changed.matchesRequestedUrl,false);
    assert.doesNotMatch(JSON.stringify(changed),/q=private|reference\/Array/);
    const cite={...snapshot,citationCandidate:source};
    assert.equal((await observe(cite)).citation,source);
    assert.equal((await observe({...cite,citationCandidate:source+'/other'})).citation,undefined);
    await page.evaluate(()=>document.querySelector('link[rel=canonical]').href='/other');
    assert.equal((await observe(cite)).citation,undefined);
    console.log('Offline Edge search visibility and citation checks passed');
  }finally{await edge.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
