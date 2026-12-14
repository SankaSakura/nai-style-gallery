const directory = 'data/01/'
const dbName = 'nai-style-gallery.key.v1'
const cacheName = 'nai-style-gallery.encrypted.01'
const catalogName = 'forum02.bin'
const originPath = name => new URL(directory + name, import.meta.url).href
const contexts = new TextEncoder()
let cacheTask
let unlockedKey
const pending = new Map()
const urls = new Map()
const shell = 'serviceWorker' in navigator
  ? navigator.serviceWorker.register('./sw.js', {scope:'./'}).then(() => navigator.serviceWorker.ready).catch(()=>null)
  : Promise.resolve(null)

export function device(op='get',key) {
  return new Promise((resolve,reject)=>{
    const open = indexedDB.open(dbName,1)
    open.onupgradeneeded = () => open.result.createObjectStore('device')
    open.onerror = open.onblocked = () => reject(new Error('无法访问本机存储'))
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction('device',op==='get'?'readonly':'readwrite')
        const store = tx.objectStore('device')
        const req = op==='get' ? store.get('key') : op==='set' ? store.put(key,'key') : store.delete('key')
        tx.oncomplete = () => {db.close();resolve(req.result)}
        tx.onabort = tx.onerror = () => {db.close();reject(new Error('设备未能保存更改'))}
      } catch(e){db.close();reject(e)}
    }
  })
}

function storage() {
  if(!cacheTask) cacheTask = typeof caches==='undefined' ? Promise.resolve(null) : caches.open(cacheName).catch(()=>null)
  return cacheTask
}
async function getAsset(name,mustSave=false,signal) {
  const url = originPath(name)
  const cache = await storage()
  if(mustSave && !cache)throw Error('storage')
  let found
  if(cache)found=await cache.match(url).catch(()=>null)
  if(found)return found
  const response=await fetch(url,{mode:'same-origin',credentials:'omit',redirect:'error',signal})
  if(!response.ok)throw Error('network')
  if(cache) {
    const store = cache.put(url,response.clone())
    if(mustSave)await store
    else store.catch(()=>{})
  }
  return response
}
async function decrypt(key,name){
  const response = await getAsset(name)
  const bytes = new Uint8Array(await response.arrayBuffer())
  const algorithm = {name:'AES-GCM', iv:bytes.subarray(0,12), tagLength:128, additionalData:contexts.encode(directory+name)}
  return crypto.subtle.decrypt(algorithm,key,bytes.subarray(12))
}
export async function openLibrary(input) {
  let key=input
  if(typeof input==='string'){
    const code=input.split('#k=').pop().replace(/\s/g,'')
    if(!/^[A-Za-z0-9_-]{43}$/.test(code))throw Error('code')
    const bytes=Uint8Array.from(atob(code.replaceAll('-','+').replaceAll('_','/')+'='),c=>c.charCodeAt(0))
    key=await crypto.subtle.importKey('raw',bytes,{name:'AES-GCM'},false,['decrypt'])
    bytes.fill(0)
  }
  const plain=await decrypt(key,catalogName)
  const catalog=JSON.parse(new TextDecoder().decode(plain))
  unlockedKey=key
  return {key,catalog}
}
export async function forget(){
  await device('delete')
  unlockedKey = null
  for(const url of urls.values())URL.revokeObjectURL(url)
  urls.clear()
}
function getUrl(ref) {
  if(urls.has(ref)) {
    const url=urls.get(ref)
    urls.delete(ref); urls.set(ref,url)
    return Promise.resolve(url)
  }
  if(pending.has(ref))return pending.get(ref)
  const task = decrypt(unlockedKey,ref+'.bin').then(buffer=>{
    const url=URL.createObjectURL(new Blob([buffer],{type:'image/webp'}))
    urls.set(ref,url)
    if(ref[0]==='a'){
      const large=[...urls.keys()].filter(k=>k[0]==='a')
      for(const k of large.slice(0,-12)) {
        URL.revokeObjectURL(urls.get(k))
        urls.delete(k)
      }
    }
    return url
  }).finally(()=>pending.delete(ref))
  pending.set(ref,task)
  return task
}

let active=0
const queue=[]
const lazy = 'IntersectionObserver' in window ? new IntersectionObserver(entries=>{
  for(const e of entries)if(e.isIntersecting){
    lazy.unobserve(e.target)
    queue.push(e.target)
  }
  pump()
},{rootMargin:'350px 0px'}) : null
function pump(){
  while(active<4 && queue.length) {
    const img=queue.shift()
    if(!img.isConnected)continue
    active++
    load(img).finally(()=>{active--;pump()})
  }
}
async function load(img) {
  const container=img.parentElement
  if(!container)return
  const ref=img.dataset.asset
  const preview='t'+ref.slice(1)
  const failure=container.querySelector('.failed')
  if(failure)failure.hidden=true
  img.onerror=()=>{if(failure)failure.hidden=false}
  if(ref.startsWith('a') && urls.has(preview)) {
    img.src=urls.get(preview)
    img.classList.add('ready')
  }
  try{
    const url=await getUrl(ref)
    if(!img.isConnected)return
    img.src=url
    img.classList.add('ready')
  }catch{
    if(failure)failure.hidden=false
  }
}
export function retryPic(target) {
  const img=target.parentElement.querySelector('[data-asset]')
  if(img)load(img)
}
export function hydrate(root,now=false) {
  for(const img of root.querySelectorAll('img[data-asset]:not([data-watched])')){
    img.dataset.watched='1'
    if(now)load(img)
    else if(lazy)lazy.observe(img)
    else queue.push(img)
  }
  pump()
}
export function detach(root) {
  if(lazy)for(const img of root.querySelectorAll('img[data-watched]'))lazy.unobserve(img)
}
export async function download(catalog,signal,onChange) {
  if(!await storage())throw Error('storage')
  const supported=await Promise.race([shell,new Promise(resolve=>setTimeout(()=>resolve(null),16000))])
  if(!supported)throw Error('shell')
  const names=[catalogName,...[...'ta'].flatMap(prefix=>catalog.media.map(key=>prefix+key+'.bin'))]
  let index=0,done=0
  onChange(done,names.length)
  async function run(){
    while(!signal.aborted && index<names.length){
      const name=names[index++]
      const response=await getAsset(name,true,signal)
      if(response.body)response.body.cancel().catch(()=>{})
      onChange(++done,names.length)
    }
  }
  await Promise.all(Array.from({length:4},run))
  if(signal.aborted)throw Error('cancel')
}
