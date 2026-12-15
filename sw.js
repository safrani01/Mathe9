const VERSION='mathe9-v17';
const BASE=new URL('./',self.location.href);
const SHELL=['./','./index.html','./manifest.webmanifest','./icon.svg','./apple-touch-icon.png'];
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(VERSION);
    await Promise.all(SHELL.map(async path=>{
      try{
        const response=await fetch(new URL(path,BASE),{cache:'reload'});
        if(response.ok)await cache.put(new URL(path,BASE),response);
      }catch(e){}
    }));
    // Activate the newest worker immediately; the page reloads once on controllerchange.
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(key=>key.startsWith('mathe9-')&&key!==VERSION).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('message',event=>{if(event.data&&event.data.type==='SKIP_WAITING')self.skipWaiting()});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin||!url.pathname.startsWith(BASE.pathname))return;
  event.respondWith((async()=>{
    const cache=await caches.open(VERSION);
    try{
      const response=await fetch(request,{cache:'no-store'});
      if(response&&response.ok)await cache.put(request,response.clone());
      return response;
    }catch(error){
      const cached=await cache.match(request,{ignoreSearch:true});
      if(cached)return cached;
      if(request.mode==='navigate'){
        const shell=await cache.match(new URL('./index.html',BASE));
        if(shell)return shell;
      }
      throw error;
    }
  })());
});
