// Exercise the actual snapshot code against synthetic search anchors.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const dom=readFileSync(require.resolve('../src/browser_dom.hpp'),'utf8').split('R"JS(')[1].split(')JS"')[0];
const target='https://docs.example.org/gallery/a-long-descriptive-title-that-is-cut-off-on-screen/';
const omitted=['https://docs.example.org/'+ 'a'.repeat(48),'https://docs.example.org/'+ 'AbC-1234_'.repeat(6),target+'?private=1',target+'#section','https://example.internal/path',
  'https://a:b@docs.example.org/path','https://docs.example.org/session/id',
  'https://docs.example.org/short...',target+'more/'.repeat(100),'https://www.google.com/url'];
const visible=innerText=>({innerText,isConnected:true,getClientRects:()=>[{}],querySelector:()=>null});
for(const host of ['www.google.com','www.bing.com'])for(let i=0;i<omitted.length;i+=9){
  const google=host.includes('google');
  const anchors=[target,...omitted.slice(i,i+9)].map(href=>{
    const {protocol,hostname,pathname}=new URL(href);
    return {...visible('Article docs.example.org/gallery/a-long…'),href,protocol,hostname,pathname,
      matches:s=>s==='a[href]',hasAttribute:()=>false,getAttribute:()=>null,closest:()=>({querySelector:()=>visible('Visible snippet')}),
      querySelector:selector=>selector==='h3'&&google?visible('Article'):null};
  });
  for(const anchor of anchors){
    const body={...visible('Visible snippet'),contains:()=>false,closest:()=>null};
    anchor.contains=()=>false;
    anchor.parentElement={matches:()=>false,querySelectorAll:s=>s.includes('h3')?[anchor]:[body]};
  }
  const window={document:{elementFromPoint:()=>anchors[0]}};
  let clicks=0;
  Object.assign(anchors[0],{ownerDocument:{defaultView:window},contains:e=>e===anchors[0],
    getBoundingClientRect:()=>({left:10,top:20,width:10,height:20}),click:()=>++clicks});
  const read=runInNewContext(dom,{window,location:new URL('https://'+host+'/search'),
    getComputedStyle:()=>({visibility:'visible'}),document:{title:'Search',getElementById:()=>null,
      querySelectorAll:s=>s.includes('a[href]')?anchors:[]}});
  const args={action:'snapshot',start:0,controlScope:'test'};
  const plain=read(args);
  assert.equal(plain.matchesRequestedUrl,undefined);
  assert.equal(read({...args,requestedUrl:'https://'+host+'/search'}).matchesRequestedUrl,true);
  for(const suffix of ['/', '?q=private', '#private']){
    const redirected=read({...args,requestedUrl:'https://'+host+'/search'+suffix});
    assert.equal(redirected.matchesRequestedUrl,false);
    assert.doesNotMatch(JSON.stringify(redirected),/private|requestedUrl/);
  }
  assert.ok(plain.searchResults.every(item=>!('url' in item)));
  const cited=read({...args,cite:true});
  assert.equal(cited.searchResults.length,anchors.length);
  assert.equal(cited.searchResults[0].url,target);
  assert.equal(cited.searchResults[0].snippet,'Visible snippet');
  assert.equal(cited.searchResults[0].index,plain.searchResults[0].index);
  if(google)assert.equal(cited.searchResults[0].label,'Article');
  assert.ok(cited.searchResults.slice(1).every(item=>!('url' in item)));
  assert.equal(cited.citation,undefined);
  const one={action:'read_result',index:cited.searchResults[0].index,cite:true,controlScope:'test'};
  const direct=read(one).listingResult;
  assert.equal(direct.url,target);
  assert.equal(direct.snippet,'Visible snippet');
  anchors[0].href='https://docs.example.org/changed';
  assert.equal(read(one).stale,true);
  anchors[0].href=target;
  // A changed control stays retired even if its old address is restored.
  assert.equal(read(one).stale,true);
  const refreshed=read({...args,cite:true}).searchResults[0];
  assert.equal(refreshed.url,target);
  assert.notEqual(refreshed.index,one.index);
  one.index=refreshed.index;
  const first=anchors[0],parent=first.parentElement;
  first.parentElement={matches:()=>false,querySelectorAll:s=>s.includes('h3')?[first]:[]};
  first.nextElementSibling={...visible('An adjacent visible description of the requested article.'),matches:()=>false};
  assert.equal(read(one).listingResult.snippet,first.nextElementSibling.innerText);
  first.parentElement.querySelectorAll=()=>[first,anchors[1]];
  assert.equal(read(one).listingResult.snippet,undefined);
  first.parentElement=parent;
  const activate={action:'click',index:one.index,controlScope:'test',verify:true,activateResult:{x:15,y:30}};
  assert.ok(read({...activate,activateResult:{x:16,y:30}}).error);
  assert.equal(clicks,0);
  assert.equal(read(activate).activated,true);
  assert.equal(clicks,1);
  assert.equal(anchors[0].target,'_self');
  assert.ok(read(args).searchResults.every(item=>!('url' in item)));
}
console.log('Search result link checks passed');

for(const href of [target,...omitted.slice(0,-1)]){
  const observe=runInNewContext(dom,{location:new URL(href),getComputedStyle:()=>({visibility:'visible'}),document:{readyState:'complete',
    title:'Example',body:visible('Destination excerpt'),getElementById:()=>null,querySelectorAll:()=>[]}});
  const args={action:'result_page',expected:href};
  assert.equal(observe({...args,expected:href+'changed'}).pending,true);
  const result=observe(args);
  if(href===target){
    assert.equal(result.url,target);
    assert.equal(result.excerpt,'Destination excerpt');
    assert.equal(result.citation,undefined);
  }else assert.equal(result.unavailable,true);
}
console.log('Destination binding and URL exclusion checks passed');
