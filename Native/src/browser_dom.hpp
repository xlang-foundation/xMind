#pragma once
namespace agentflow {
// Executed only in the selected tab's isolated world. Model input is supplied
// as a serialized argument. Node identities never depend on document order.
inline constexpr char browser_dom[]=R"JS(
(a=>{
 const root=globalThis;
 if(document.getElementById('provider-settings'))return {error:'xMind cannot operate its own settings.'};
 const field=e=>e.matches('input,textarea,select');
 // A wrapping label can also contain the entire option list or textarea.
 // Read only rendered label text, without copying nested field contents.
 const renderedText=(node,limit,captionOnly=false)=>{
   const doc=node.ownerDocument,walker=doc.createTreeWalker(node,NodeFilter.SHOW_TEXT);
   const range=doc.createRange();
   let text='';
   for(let i=0;i<(captionOnly?128:512)&&text.length<limit*2;i++){
     const part=walker.nextNode();
     if(!part)break;
     const parent=part.parentElement||part.parentNode?.host;
     if(!parent||parent.closest('input,textarea,select,script,style,[contenteditable]')||
        (captionOnly&&parent.closest('button'))||
        getComputedStyle(parent).visibility!=='visible')continue;
     range.selectNodeContents(part);
     if(range.getClientRects().length)text+=part.data.slice(0,limit*2);
   }
   return text.replace(/\s+/g,' ').trim().slice(0,limit);
 };
 const caption=node=>renderedText(node,140,true);
 // innerText falls back to raw textContent for an unrendered root.
 const visibleRoot=e=>e?.isConnected&&e.getClientRects().length&&
   getComputedStyle(e).visibility==='visible'&&!e.isContentEditable;
 const firstVisible=selector=>Array.from(document.querySelectorAll(selector)).find(visibleRoot);
 const excerpt=(node,limit)=>{
   if(!visibleRoot(node))return '';
   if(node.querySelector('[contenteditable],textarea')||!('innerText' in node))return renderedText(node,limit);
   return node.innerText.slice(0,limit);
 };
 const fieldLabel=e=>{
   const refs=e.getAttribute('aria-labelledby')?.trim().slice(0,512).split(/\s+/).slice(0,8)||[];
   const referenced=refs.map(id=>e.getRootNode().getElementById(id)).filter(Boolean).map(caption).filter(Boolean).join(' ');
   return (referenced||e.getAttribute('aria-label')?.trim()||
     Array.prototype.slice.call(e.labels||[],0,8).map(caption).filter(Boolean).join(' ')).slice(0,140);
 };
 const label=e=>field(e)?fieldLabel(e):String(e.getAttribute('aria-label')||excerpt(e,140)||e.title||e.name||e.id||'').trim().slice(0,140);
 const textField=e=>e.isContentEditable||['text','textarea','search','url','email','tel','number'].includes(e.type);
 const shown=e=>e.isConnected&&e.getClientRects().length&&getComputedStyle(e).visibility==='visible'&&!e.matches(':disabled');
 const identity=e=>JSON.stringify([e.id,e.name,e.type,e.getAttribute('role'),e.target,
   e.formAction,e.formTarget,e.form?.action,e.form?.target,e.isContentEditable,e.placeholder,e.title]);
 const sensitive=e=>/password|hidden/.test(e.type)||/password|one-time-code|cc-|token|secret|api.key/i.test(
   [label(e),e.isContentEditable?e.innerText.slice(0,140):'',e.name,e.autocomplete,e.placeholder,e.id,e.title,e.getAttribute('aria-label')].join(' '));
 // Values stay in this document's isolated world. Never use a prefix as
 // evidence that a longer draft is unchanged, or serialize it in a receipt.
 const draft=e=>{
   if(!textField(e)||sensitive(e))return undefined;
   const value=e.isContentEditable?e.innerText:e.value;
   return value.length<=65536?value:null;
 };
 const choices=e=>Array.from(e.options).filter(o=>!o.matches(':disabled')&&!o.closest('[hidden]')&&
   getComputedStyle(o).display!=='none'&&getComputedStyle(o).visibility==='visible');
 const bing=/(^|\.)bing\.com$/.test(location.hostname)&&location.pathname==='/search';
 const google=/^(www\.)?google\.com$/.test(location.hostname)&&location.pathname==='/search';
 // Listing targets are observations, never proof of a visited destination.
 // Keep opaque identifiers private. A long lowercase article slug may consist
 // of several short words separated by hyphens. Only listings allow these.
 const publicResultUrl=(e,listing=false)=>typeof e.href==='string'&&e.href.length<=512&&
   /^https:\/\/(?:[a-z0-9-]+\.)+[a-z]{2,}\/[A-Za-z0-9_./~-]*$/.test(e.href)&&
   !/\.(local|internal|localhost|test|invalid)$/.test(e.hostname)&&
   !/(?:token|secret|password|session)/i.test(e.pathname) &&
   !e.pathname.split('/').some(part=>/[a-z0-9_-]{40,}/i.test(part)&&
     !(listing&&/^[a-z]{1,16}(?:-[a-z]{1,16}){3,}$/.test(part))) &&
   !e.pathname.includes('...') ? e.href : '';
 const page=()=>({title:document.title.slice(0,200),site:location.hostname,heading:excerpt(firstVisible('h1'),200),
   ...(a.requestedUrl?{matchesRequestedUrl:location.href===a.requestedUrl}:{})});
 // Internal observation after one requested result navigation. Do not
 // expose the redirect address or claim the landed URL is canonical.
 if(a.action==='result_page'){
   if(location.href!==a.expected || document.readyState==='loading')return {pending:true};
   const url=publicResultUrl(location,true);
   if(!url)return {unavailable:true};
   const main=firstVisible('main,article')||document.body;
   return {...page(),url,excerpt:excerpt(main,360)};
 }
 if(a.action==='scroll'){
   const from=window.scrollY;
   window.scrollBy({top:a.delta,behavior:'instant'});
   return {from,to:window.scrollY};
 }
 if(a.action==='wait')return {found:document.body?.innerText.includes(a.text)||false};
 let state=root.__xmindNodes;
 if(!state||state.scope!==a.controlScope){
   if(a.action!=='snapshot')return {error:'Control belongs to another connection. Read a new snapshot.',stale:true};
   // Keep only the allocation cursor when a new controller attaches to this
   // document. A new Connection starts at zero and must not recycle old IDs.
   state=root.__xmindNodes={scope:a.controlScope,next:state?.next??0,ids:new WeakMap(),nodes:new Map()};
 }
 // The same allowlist and visible fields apply to the listing and a
 // single result. A listed link is evidence of the anchor, not a visit.
 const listed=e=>{
   const heading=excerpt(e.querySelector('h3'),180);
   // Search engines change card wrappers and nest hidden snippet variants.
   // Walk only the branch of this heading, stopping before another result.
   const selector=google?'[data-sncf],.VwiC3b,.IsZvec,[role="text"]':'.b_caption p';
   let snippet='';
   for(let branch=e,depth=0;branch.parentElement&&depth<9;branch=branch.parentElement,depth++){
     const parent=branch.parentElement;
     if(parent.matches('body,main,#search,#b_results') || parent.childElementCount>64 ||
        parent.querySelectorAll('a[href] h3,h2 a[href]').length>1)break;
     for(const text of parent.querySelectorAll(selector)){
       if(e.contains(text)||text.contains(e)||text.closest('[aria-hidden=true],[hidden]'))continue;
       snippet=excerpt(text,220).trim();
       if(snippet)break;
     }
     if(snippet)break;
     // Prefer a visible description alongside the heading, never another
     // link, control, field, or a combined block spanning multiple results.
     for(let block=branch.nextElementSibling;block;block=block.nextElementSibling){
       const exclude='a,button,form,input,select,textarea,[contenteditable],[role=button],[aria-hidden=true],[hidden],h2,h3';
       if(block.matches(exclude)||block.querySelector(exclude)||block.closest?.('[aria-hidden=true],[hidden]'))continue;
       const text=excerpt(block,220).trim();
       if(text.length>=35 && /\s/.test(text)){snippet=text;break;}
     }
     if(snippet)break;
   }
   const url=a.cite===true && !/(^|\.)(google|bing)\.com$/.test(e.hostname) ? publicResultUrl(e,true) : '';
   return {label:heading||label(e),source:e.hostname.slice(0,120),
     ...(snippet?{snippet}:{}),...(url?{url}:{})};
 };
 if(a.action==='snapshot'){
   if(a.expectedListing && (location.href!==a.expectedListing || !(google||bing)))return {pending:true};
   let next=Math.max(a.start,state.next);
   if(a.renewControls)state.ids=new WeakMap();
   state.nodes.clear();
   const register=(e,result=false)=>{
    let index=state.ids.get(e);
    if(index===undefined){index=next++;state.next=next;state.ids.set(e,index)}
    state.nodes.set(index,{e,result,href:e.href,label:label(e),identity:identity(e),draft:draft(e)});
    return index;
   };
   const results=(google?Array.from(document.querySelectorAll('#search a[href]')).filter(e=>e.querySelector('h3')):bing?Array.from(document.querySelectorAll('#b_results .b_algo h2 a[href]')):[])
    .filter(e=>shown(e)&&/^https?:$/i.test(e.protocol)).slice(0,10);
   if(results.length){
     const searchResults=results.map(e=>{
       // Display breadcrumbs can be shortened or unrelated to the anchor target.
       return {index:register(e,true),...listed(e)};
     });
     const linkPolicy=a.cite===true
       ? 'Use this listing to answer when sufficient. Copy only exact url fields. For missing URLs use read_result with the current index and cite:true.'
       : 'For result URLs use snapshot with cite:true now. This reads exact links in one step without opening each page. Never guess URLs from labels or snippets.';
     return {...page(),linkPolicy,searchResults,next};
   }
   const controls=[],frames=[],extra=[];
   function scan(scope,depth){
     if(!scope||depth>6)return;
     for(const e of scope.querySelectorAll('*')){
       if(controls.length>=100)break;
       if(e.shadowRoot){
         if(extra.length<5){
           const text=renderedText(e.shadowRoot,300);
           if(text)extra.push(text);
         }
         scan(e.shadowRoot,depth+1);
       }
       if(e.tagName==='IFRAME'&&shown(e)){
         const d=e.contentDocument;
         frames.push({title:e.title.slice(0,100),accessible:!!d});
         if(d){
           if(extra.length<5){
             const text=excerpt(d.body,500);
             if(text)extra.push(text);
           }
           scan(d,depth+1);
         }
       }
       if(e.matches('a[href],button,input,textarea,select,[role=button],[role=link],[contenteditable=true],[draggable=true],[ondrop],[tabindex]')&&shown(e)){
         const index=register(e);
         const control={index,kind:e.type||e.tagName,label:state.nodes.get(index).label};
         if(field(e)){
           if(e.type==='number'&&!sensitive(e)&&e.value.length<=24&&Number.isFinite(e.valueAsNumber))
             control.number=e.valueAsNumber;
           if(e.placeholder)control.placeholder=e.placeholder.slice(0,140);
           if(!control.label&&!control.placeholder)control.hint=(e.title||e.name||e.id||'').slice(0,140);
         }
         if(e.tagName==='SELECT'&&!sensitive(e)){
           const options=choices(e).slice(0,50).map(o=>({o,text:o.label.trim(),value:o.value}));
           state.nodes.get(control.index).options=options;
           control.options=options.map(o=>o.text.slice(0,140));
           if(e.multiple){
             const selected=[...e.selectedOptions];
             state.nodes.get(index).selection=selected;
             control.selected=options.filter(o=>o.o.selected).map(o=>o.text.slice(0,140));
           }else control.selected=options.find(o=>o.o.selected)?.text.slice(0,140);
         }
         controls.push(control);
       }
     }
   }
   scan(document,0);
   const main=firstVisible('main,article')||document.body;
   const citation=a.citationCandidate && location.href===a.citationCandidate &&
     document.querySelector('link[rel~="canonical"]')?.href===location.href
       ? {citation:location.href} : {};
   // A dashboard can render its results outside its primary landmark,
   // including inside an open shadow tree. Keep the preview and the
   // model observation on the same bounded, visible text.
   let text=excerpt(main,3600),remaining=2000;
   const regions=(scope,depth)=>{
     if(depth>5||remaining<=0)return;
     for(const region of scope.querySelectorAll('table,[role=table],[role=grid],[role=status],[role=alert],[aria-live],output,pre')){
       if(remaining<=0)break;
       if(!visibleRoot(region)||region.closest('[contenteditable],textarea,select,[aria-hidden=true]'))continue;
       const part=renderedText(region,Math.min(900,remaining));
       if(!part||text.includes(part))continue;
       text+='\n'+part;
       remaining-=part.length+1;
     }
     for(const host of Array.from(scope.querySelectorAll('*')).slice(0,512))
       if(host.shadowRoot&&visibleRoot(host))regions(host.shadowRoot,depth+1);
   };
   regions(document,0);
   return {...page(),...citation,controls,frames,next,text,embedded:extra,
     code:Array.from(main?.querySelectorAll('pre')||[]).filter(visibleRoot).slice(0,3).map(p=>excerpt(p,500)).filter(Boolean)};
 }
 const saved=state.nodes.get(a.index),e=saved?.e;
 if(!e||!shown(e)||e.href!==saved.href||label(e)!==saved.label||identity(e)!==saved.identity){
   // Retire the approved identity even if the same anchor is reused.
   if(e){
     state.ids.delete(e);
     state.nodes.delete(a.index);
   }
   return {error:'Stale control. Read a new snapshot.',stale:true};
 }
 if(a.action==='read_result'&&(!saved.result||!(google||bing)||!e.matches('a[href]')||e.hasAttribute('download')||e.username||e.password||e.protocol!=='https:'))
   return {error:'Choose an HTTPS result from the current listing.'};
 if(sensitive(e)||e.type==='file'&&a.action!=='upload')return {error:'Sensitive controls require manual input.'};
 if(a.action==='read_result' && a.cite===true && !a.verify){
   const result=listed(e);
   if(result.url)return {listingResult:result};
 }
 if(!a.check&&textField(e)){
   if(saved.draft===null)return {error:'Draft too large to verify. Use manual input.'};
   if(draft(e)!==saved.draft)return {error:'Stale control. Read a new snapshot.'};
 }
 if(e.href&&!/^https?:\/\//i.test(e.href)&&a.action!=='download')return {error:'Unsupported link.'};
 if(a.action==='upload'){
   if(e.type!=='file')return {error:'Select a file input.'};
   const data=Uint8Array.from(atob(a.file.data),c=>c.charCodeAt(0));
   const dt=new DataTransfer();dt.items.add(new File([data],a.file.name));
   e.files=dt.files;
   for(const name of ['input','change'])e.dispatchEvent(new Event(name,{bubbles:true}));
   return {attached:e.files.length===1};
 }
 if(a.action==='type'&&(!textField(e)||e.readOnly))
   return {error:'Choose an editable text field.'};
 if(a.check){
   const matches=draft(e)===a.text;
   if(matches)saved.draft=a.text;
   return {matches};
 }
 if(a.action==='click'&&e.tagName==='SELECT'&&e.multiple)
   return {error:'Use select with one exact option label to replace the selection.'};
 if(!a.verify&&a.action!=='drag')e.scrollIntoView({block:'center',inline:'center',behavior:'instant'});
 if(['key','type','enter'].includes(a.action)){
   if(a.verify){
     // A focus handler can collapse the replacement selection without
     // changing either the selected element or its current value.
     if(a.action==='type'){
       if(e.isContentEditable){
         const selection=e.ownerDocument.getSelection();
         const range=selection?.rangeCount===1&&selection.getRangeAt(0);
         if(!range||range.startContainer!==e||range.endContainer!==e||
            range.startOffset!==0||range.endOffset!==e.childNodes.length)
           return {error:'Selection changed. Read a new snapshot.'};
       }else if(e.selectionStart!=null&&(e.selectionStart!==0||e.selectionEnd!==e.value.length)){
         return {error:'Selection changed. Read a new snapshot.'};
       }
     }
     // Do not reclaim focus. Follow the active chain out of shadow trees
     // and same-origin frames, whose local activeElement may be stale.
     for(let node=e;node;){
       const scope=node.getRootNode();
       if(scope.activeElement!==node)return {error:'Focus changed. Read a new snapshot.'};
       if(scope===document)return {focused:true};
       node=scope.host||scope.defaultView?.frameElement;
     }
     return {error:'Control left the selected page. Read a new snapshot.'};
   }
   e.focus();
   if(e.getRootNode().activeElement!==e)return {error:'Control cannot receive keyboard input.'};
   if(a.action==='type'){
     if(e.isContentEditable){const range=e.ownerDocument.createRange();range.selectNodeContents(e);const selection=e.ownerDocument.getSelection();selection.removeAllRanges();selection.addRange(range)}
     else e.select();
   }
   return {focused:true};
 }
 const box=e.getBoundingClientRect();
 let x=box.left+box.width/2,y=box.top+box.height/2,win=e.ownerDocument.defaultView;
 for(;;){
   let hit=win.document.elementFromPoint(x,y);
   while(hit?.shadowRoot){const child=hit.shadowRoot.elementFromPoint(x,y);if(!child||hit===child)break;hit=child}
   if(win===e.ownerDocument.defaultView&&(!hit||!e.contains(hit)))return {error:'Control is obscured or outside the viewport.'};
   if(win===window)break;
   const frame=win.frameElement,b=frame.getBoundingClientRect();
   x+=b.left+frame.clientLeft;y+=b.top+frame.clientTop;win=win.parent;
   if(win.document.elementFromPoint(x,y)!==frame)return {error:'Frame is covered.'};
 }
 if(a.action==='select'){
   if(!saved.options||e.matches(':disabled'))return {error:'Choose an enabled selection list.'};
   // Selecting a single exact label replaces the selection. Never clear
   // unobserved, disabled or subsequently changed selections.
   if(e.multiple){
     const selected=[...e.selectedOptions];
     if(selected.length!==saved.selection?.length||selected.some((o,i)=>
       saved.selection[i]!==o||!choices(e).includes(o)||!saved.options.some(item=>
         item.o===o&&item.value===o.value&&item.text===o.label.trim()&&item.text.length<=140)))
       return {error:'Selection changed or contains unavailable options. Read a new snapshot.'};
   }
   const matches=choices(e).filter(o=>o.label.trim()===a.text);
   const option=matches[0];
   if(matches.length!==1||!saved.options.some(item=>item.o===option&&item.text===a.text&&item.value===option.value))
     return {error:'Option missing, ambiguous or changed. Read a new snapshot.'};
   if(!option.selected||e.selectedOptions.length!==1){
     e.selectedIndex=option.index;
     for(const name of ['input','change'])e.dispatchEvent(new Event(name,{bubbles:true}));
   }
   return {matches:e.isConnected&&e.selectedOptions.length===1&&e.selectedOptions[0]===option,next:'snapshot'};
 }
 // A shared tab can be backgrounded. Activate a native button once in
 // this isolated world after rechecking its identity and hit target. Do
 // not fall back to another input method after dispatch.
 if(a.action==='click'&&a.activateButton&&e.matches('button,input[type=submit],input[type=button]')){
   if(!shown(e)||identity(e)!==saved.identity||label(e)!==saved.label||sensitive(e))
     return {error:'Button changed. Read a new snapshot.'};
   e.click();
   return {dispatched:'click',next:'snapshot'};
 }
 const search=!!(e.href&&(bing||google));
 // Background tabs may not receive platform pointer events. Activate a
 // verified visible result once, after the hit test and coordinate check.
 if(search&&saved.result&&a.action==='click'&&a.verify&&a.activateResult&&
    e.matches('a[href]')&&!e.hasAttribute('download')&&!e.username&&!e.password&&e.protocol==='https:'){
   if(x!==a.activateResult.x||y!==a.activateResult.y)return {error:'Control moved. Read a new snapshot.'};
   e.target='_self';
   e.click();
   return {x,y,activated:true};
 }
 if(search&&(a.action==='click'||a.action==='read_result')&&a.verify)e.target='_self';
 // Keep the candidate internal. Never use redirect, query, fragment,
 // credential, local or non-standard-port URLs as source citations.
 const citationCandidate=search&&a.action==='click' ? publicResultUrl(e) : '';
 return {x,y,search,label:saved.label,citationCandidate};
})
)JS";
}
