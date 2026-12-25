// Change this revision when releasing a new set of files.
const prefix = 'word-trainer-' + self.registration.scope + '-';
const cacheName = prefix + 'v21';
const files = ['./', './index.html', './style.css', './app.js', './stats.js', './firebase.js', './boards.js', './words.txt', './frequencies.json', './learn.css', './learn.js', './search.js',
  './maple.png', './grove.svg', './icon-180.png', './icon-192.png', './icon-512.png',
  './app.webmanifest', './WORDS-LICENSE.txt'];
const allowed = new Set(files.map(path=>new URL(path,self.registration.scope).href));
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(files.map(path=>
    new Request(new URL(path,self.registration.scope), {cache:'reload'})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async()=>{
    for(const name of await caches.keys()) if(name.startsWith(prefix)&&name!==cacheName)await caches.delete(name);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  if(event.request.method!=='GET')return;
  const url = new URL(event.request.url);
  url.search='';
  if(!allowed.has(url.href))return;
  // Refresh the application on open while retaining an offline fallback.
  if(event.request.mode==='navigate' || /\/(app|firebase|learn|search|stats)\.(js|css)$/.test(url.pathname)){
    event.respondWith((async()=>{
      const cache=await caches.open(cacheName);
      try{
        const response=await fetch(event.request,{cache:'no-cache'});
        if(response.ok){
          await cache.put(url.href,response.clone()).catch(()=>{});
          return response;
        }
        return (await cache.match(url.href)) || response;
      }catch{
        return (await cache.match(url.href)) || Response.error();
      }
    })());
    return;
  }
  event.respondWith(caches.open(cacheName).then(cache=>cache.match(url.href)).then(hit=>hit||fetch(event.request)));
});
