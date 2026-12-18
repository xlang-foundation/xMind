// Manual browser transport test only. Allow normal dispatch, drop two response bodies.
const loseOnce = new Map([
  ['For a C++ vector with 27 elements, what is the last valid zero-based index? Answer briefly without tools.', 'run'],
  ['If I append five more elements to that vector, what is the new last index? Answer briefly without tools.', 'inbox']
]);
let lostLookup;
async function browserFetch(input, options={}) {
  const response=await normalFetch(input,options);
  if (!response.ok) return response;
  const path=new URL(input,window.location.origin).pathname;
  if (options.method==='POST' && /\/(runs|inbox)$/.test(path)) {
    const body=JSON.parse(options.body), text=body.prompt??body.content;
    const kind=loseOnce.get(text);
    if(!kind||!body.id)return response;
    loseOnce.delete(text);
    lostLookup=kind==='run'?'/runs/'+body.id:path.slice(path.indexOf('/sessions/'));
  } else if(options.method==='GET'&&lostLookup&&path.endsWith(lostLookup)) {
    lostLookup=undefined;
  } else return response;
  await response.body?.cancel();
  throw new TypeError('Test transport discarded a successful response');
}
