const CACHE = 'suivi-recoltes-v1-6-0';
const ASSETS = ['./','./index.html','./styles.css?v=1.6.0','./app.js?v=1.6.0','./drive.js?v=1.6.0','./history-data.js','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png'];
self.addEventListener('install', e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('suivi-recoltes-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return; const url=new URL(e.request.url);if(!url.href.startsWith(self.registration.scope))return;
  e.respondWith(caches.match(e.request).then(hit=>hit||fetch(e.request).then(res=>{if(res.ok){const clone=res.clone();caches.open(CACHE).then(cache=>cache.put(e.request,clone));}return res;})));
});
