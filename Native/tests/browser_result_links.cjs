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
      matches:()=>false,getAttribute:()=>null,closest:()=>({querySelector:()=>visible('Visible snippet')}),
      querySelector:selector=>selector==='h3'&&google?visible('Article'):null};
  });
  const read=runInNewContext(dom,{location:new URL('https://'+host+'/search'),
    getComputedStyle:()=>({visibility:'visible'}),document:{title:'Search',getElementById:()=>null,
      querySelectorAll:s=>s.includes('a[href]')?anchors:[]}});
  const args={action:'snapshot',start:0,controlScope:'test'};
  const plain=read(args);
  assert.ok(plain.searchResults.every(item=>!('url' in item)));
  const cited=read({...args,cite:true});
  assert.equal(cited.searchResults.length,anchors.length);
  assert.equal(cited.searchResults[0].url,target);
  assert.equal(cited.searchResults[0].snippet,'Visible snippet');
  assert.equal(cited.searchResults[0].index,plain.searchResults[0].index);
  if(google)assert.equal(cited.searchResults[0].label,'Article');
  assert.ok(cited.searchResults.slice(1).every(item=>!('url' in item)));
  assert.equal(cited.citation,undefined);
  assert.ok(read(args).searchResults.every(item=>!('url' in item)));
}
console.log('Search result link checks passed');
