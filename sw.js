// 页面资源与加密数据分开存放。更新页面文件时换用新的编号。
const cacheName='nai-style-gallery.shell.04'
const scope = self.registration.scope
const shell = ['./','./index.html','./entry.js','./app.js','./common.js','./gallery.css','./reading.css','./vault.js','./reader.js','./mark.svg','./front.svg','./manifest.webmanifest']
const paths = new Set(shell.map(p=>new URL(p,scope).href))
self.addEventListener('install', event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(cacheName)
    await cache.addAll(shell.map(p=>new Request(new URL(p,scope),{cache:'reload'})))
    const data=await caches.open('nai-style-gallery.encrypted.01')
    const url=new URL('data/01/forum03.bin',scope)
    if(!await data.match(url))await data.add(new Request(url,{cache:'reload'}))
    await self.skipWaiting()
  })())
})
self.addEventListener('activate', event=>{
  event.waitUntil((async()=>{
    for (const k of await caches.keys()) if (k.startsWith('nai-style-gallery.shell.') && k!==cacheName) await caches.delete(k)
    const data=await caches.open('nai-style-gallery.encrypted.01')
    const old=['index.bin','forum02.bin',...Array.from({length:19},(_,n)=>['a'+(151+n)+'.bin','t'+(151+n)+'.bin']).flat()]
    await Promise.all(old.map(file=>data.delete(new URL('data/01/'+file,scope))))
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event=>{
  if(event.request.method!=='GET')return
  const url=new URL(event.request.url)
  url.search=''
  url.hash=''
  if(!paths.has(url.href))return
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName)
    return (await cache.match(url.href)) || fetch(event.request)
  })())
})
