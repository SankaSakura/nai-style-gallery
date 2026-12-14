export const $ = (css,root=document)=>root.querySelector(css)
export const $$ = (css,root=document)=>[...root.querySelectorAll(css)]
export const esc = x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
export const norm = s=>String(s||'').toLowerCase().normalize('NFKC').replace(/[\s_]+/g,' ').trim()
export const join = (...parts)=>parts.filter(Boolean).join('\n')
export const press = (a,label,value='',cls='',aria=undefined)=>
  `<button type="button" class="${cls}" data-action="${a}" data-value="${esc(value)}"${aria===undefined?'':' aria-pressed="'+!!aria+'"'}>${label}</button>`
export const tagLink = (url,title)=>!/^https:\/\//i.test(url||'')?'':`<a href="${esc(url)}" rel="noreferrer noopener" target="_blank">${esc(title)} ↗</a>`
const icons={
 bookmark:'M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4z',
 search:'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0ZM15.5 15.5 21 21',
 tuning:'M3 7h4m4 0h10M3 17h10m4 0h4M7 4v6h4V4zm6 10v6h4v-6z',
 left:'m15 5-7 7 7 7',right:'m9 5 7 7-7 7',back:'M4 12h16M11 5l-7 7 7 7',up:'M5 11l7-7 7 7M12 4v16',
 plus:'M4 12h16M12 4v16',close:'M6 6l12 12M6 18 18 6',check:'M4 12l5 5L20 6',
 copy:'M9 9h11v12H9zM15 6V3H4v12h2',
 compare:'M3 5h7v14H3zM14 5h7v14h-7z',
 menu:'M4 6h16M4 12h16M4 18h16',list:'M4 5h16v5H4zM4 14h16v5H4z',
 grid:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
 stack:'m12 3-9 5 9 5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5',
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
 expand:'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
 down:'m5 9 7 7 7-7',image:'M3 4h18v16H3zM3 16l6-6 6 6 3-3 3 3M15 8h1',
 hide:'M3 3l18 18M6 6.5Q3 9 2 12q4 7 10 7 3 0 5-1M10 5q8-1 12 7l-2 3m-6-1q-4 2-5-4'
}
export const icon = name=>`<svg class="i i-${name}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`
export const iconBtn = (action,name,title,value='',cls='round',state=undefined)=>
  `<button type="button" aria-label="${esc(title)}" title="${esc(title)}" class="${cls}" data-action="${action}" data-value="${esc(value)}"${state===undefined?'':' aria-pressed="'+state+'"'}>${icon(name)}</button>`
export const pic = (key,label,large=false)=>`<img alt="${esc(label)}" decoding="async" data-asset="${large?'a':'t'}${esc(key)}"><span data-action="retryPic" class="failed" hidden>加载失败，点此重试</span>`
export function readPref(key,def){
  try{const value=localStorage.getItem('style-atlas:'+key);return value==null?def:JSON.parse(value)}catch{return def}
}
export function writePref(key,value) {
  try{localStorage.setItem('style-atlas:'+key,JSON.stringify(value));return true}catch{return false}
}
let toastTimer
export function toast(text) {
  const node=$('#toast')
  const dialog=$$('dialog[open]').at(-1)
  ;(dialog||document.body).append(node)
  node.textContent=text
  node.hidden=false
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>{node.hidden=true;document.body.append(node)},2100)
}
export async function copy(value) {
  if(!value)return
  try {
    await navigator.clipboard.writeText(value)
    toast('已复制')
  } catch {
    const t=$('#manual textarea')
    t.value=value
    $('#manual').showModal()
    t.focus();t.select();t.setSelectionRange(0,t.value.length)
  }
}
export function swipe(node,act,can=()=>true){
  let start=null
  node.addEventListener('touchstart',e=>{
    start=e.touches.length===1&&can(e)?e.touches[0]:null
  },{passive:true})
  node.addEventListener('touchmove',e=>{if(e.touches.length>1)start=null},{passive:true})
  node.addEventListener('touchcancel',()=>{start=null})
  node.addEventListener('touchend',e=>{
    if(!start || !e.changedTouches.length || (window.visualViewport?.scale||1)>1.05)return
    const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY
    start=null
    if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.7){
      if(e.cancelable)e.preventDefault()
      act(dx<0?1:-1)
    }
  },{passive:false})
}
