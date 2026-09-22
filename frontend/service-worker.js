const CACHE = "overmorrow-flat-v1";
const ASSETS = [
  "./",
  "./index.html","./forecast.html","./favorites.html","./compare.html",
  "./style.css","./app.js","./manifest.json"
];

self.addEventListener("install", e=>{
  e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)));
});
self.addEventListener("activate", e=>{
  e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))));
});
self.addEventListener("fetch", e=>{
  const u = new URL(e.request.url);
  const isAPI = u.origin.includes("localhost:8000");
  if(isAPI){
    e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)));
  }else{
    e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)));
  }
});
