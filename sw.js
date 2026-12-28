const CACHE='personal-finance-shell-v1.0.1';
const ASSETS=['./','./index.html','./app.js','./styles.css','./core.js','./views.js','./views.css','./entry.js','./entry.css','./settings.js','./settings.css','./manifest.webmanifest','./version.json','./icon.svg','./icon-180.png','./icon-192.png','./icon-512.png','./fonts/DMSans_400Regular.ttf','./fonts/DMSans_700Bold.ttf','./fonts/PlayfairDisplay_700Bold.ttf'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('personal-finance-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('message',event=>{if(event.data?.type==='SKIP_WAITING'||event.data==='SKIP_WAITING')self.skipWaiting()});
self.addEventListener('fetch',event=>{let req=event.request,url=new URL(req.url);if(req.method!=='GET'||url.origin!==self.location.origin)return;
 if(url.pathname.endsWith('/version.json')){event.respondWith(fetch(req,{cache:'no-store'}).catch(()=>caches.match(req)));return;}
 event.respondWith(caches.match(req,{ignoreSearch:true}).then(hit=>hit||fetch(req).catch(()=>req.mode==='navigate'?caches.match('./index.html'):Response.error())));
});
