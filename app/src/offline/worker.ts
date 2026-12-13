// A deterministic worker template, also exercised in unit tests.
// An update copies files whose hash is unchanged from the previous cache and downloads only the rest.
// A handover worker is this same worker served at the address of an older worker. Browsers re-check that address on
// their own, so an installed copy that predates the Update Now button downloads the new app in the background and
// switches to it the next time every app window has been closed. HANDOVER only marks those copies for the build.
export function workerSource(version: string, paths: string[], hashes: Record<string, string> = {}, handover = false): string {
  return `const VERSION=${JSON.stringify(version)};
const HANDOVER=${handover};
const PREFIX='gre-studio-shell-';
const CACHE=PREFIX+VERSION+(HANDOVER?'-handover':'');
const INVENTORY='/__inventory.json';
const PATHS=${JSON.stringify(paths)};
const HASHES=${JSON.stringify(hashes)};
async function reusable(){
  const found={};
  for(const name of await caches.keys()){
    if(name===CACHE||!name.startsWith(PREFIX))continue;
    const old=await caches.open(name),record=await old.match(INVENTORY);
    if(!record)continue;
    const before=await record.json();
    for(const path of PATHS) if(!found[path]&&HASHES[path]&&before[path]===HASHES[path]) found[path]=old;
  }
  return found;
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  try {
    const found=await reusable(),missing=[];
    for(const path of PATHS){ const hit=found[path]&&await found[path].match(path); if(hit) await cache.put(path,hit); else missing.push(path); }
    await cache.addAll(missing.map(path=>new Request(path,{cache:'reload'})));
    await cache.put(INVENTORY,new Response(JSON.stringify(HASHES),{headers:{'content-type':'application/json'}}));
  } catch(error){ await caches.delete(CACHE); throw error; }
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await self.clients.claim();
  for(const name of await caches.keys()) if(name!==CACHE&&name.startsWith(PREFIX)) await caches.delete(name);
})()));
self.addEventListener('message',event=>{
  if(event.data?.type==='STATUS') event.source?.postMessage({type:'OFFLINE_READY',version:VERSION,files:PATHS.length});
  if(event.data?.type==='CLIENT_COUNT') event.waitUntil((async()=>{const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});event.ports?.[0]?.postMessage({count:clients.length});})());
  if(event.data?.type==='ACTIVATE') event.waitUntil((async()=>{
    const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    if(clients.length>1){event.source?.postMessage({type:'UPDATE_BLOCKED',message:'Close other Prep Room tabs before updating.'});return;}
    await self.skipWaiting();
  })());
});
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin)return;
  const path=request.mode==='navigate'&&(url.pathname==='/'||url.pathname==='/index.html')?'/index.html':url.pathname;
  if(!PATHS.includes(path))return;
  event.respondWith((async()=>{const cache=await caches.open(CACHE);return await cache.match(path)||fetch(request);})());
});
`;
}
