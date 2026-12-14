import {$,$$,esc,norm,join,press,icon,iconBtn,pic,toast,copy,readPref,writePref,tagLink} from './common.js'
import {device,openLibrary,forget,hydrate,detach,download,retryPic} from './vault.js'
import {createReader} from './reader.js'

const login=$('#access'), submit=$('#enter'), message=$('#notice')
let persisted=false,working=false
for (const node of $$('[data-icon]'))node.innerHTML=icon(node.dataset.icon)
async function unlock(input,remember){
  if(working||!input)return
  working=true
  submit.disabled=true
  message.textContent='正在打开图鉴…'
  let data
  try{
    const {key,catalog}=await openLibrary(input)
    data=catalog
    if(remember){
      try{await device('set',key);persisted=true}catch{persisted=false}
    }else{
      await device('delete').catch(()=>{})
    }
  }catch(e){
    working=false;submit.disabled=false
    message.textContent=e.name==='OperationError'||e.message==='code'
      ?'解锁码不匹配，请重新扫码或粘贴完整的解锁码。'
      :'暂时读不到图鉴，请检查网络后重新打开。'
    return
  }
  login.reset()
  $('#gate').hidden=true
  $('#library').hidden=false
  start(data)
  if(remember&&!persisted)toast('本次已打开。此浏览器无法记住解锁码。')
}
login.addEventListener('submit',e=>{
  e.preventDefault()
  const field=$('#secret'), value=field.value.trim()
  field.value=''
  unlock(value,$('#remember').checked)
})
async function boot(){
  const direct=window.takeEntry()
  if(!window.crypto?.subtle){
    message.textContent='请使用手机系统浏览器打开 HTTPS 网页。'
    return
  }
  const available=direct||await device().catch(()=>null)
  if(available)await unlock(available,true)
  else {message.textContent='';submit.disabled=false}
}
boot()

function searchIndex(r) {
  const positive=join(r.style,r.tail,r.fragments,r.extraStyle,r.publishedStyle,r.actors,r.paint,...r.album.map(p=>p.style))
  const negative=join(r.uc,r.extraUC,r.publishedUC,...r.album.map(p=>p.uc),...(r.negativeOptions||[]).map(x=>x.uc))
  const minus=[]
  const style=positive.replace(/-\d+(?:\.\d+)?::([\s\S]*?)::/g,s=>{minus.push(s);return ' '})
  const main=join(r.id,r.section,r.model,r.title,r.author,r.authorNotes,r.observation,r.extraNotes,r.lenses.join(' '),r.seriesTitle,r.seriesNote,r.variant,...r.album.map(p=>p.label),positive)
  return {normal:norm(main),style:norm(style),minus:norm(minus.join(' ')),uc:norm(negative),all:norm(join(main,negative,r.base,r.settingsNote,r.imageNote,JSON.stringify(r.chars),JSON.stringify(r.negchars),JSON.stringify(r.settings),JSON.stringify(r.album)))}
}
function start(catalog) {
  const {rows,leads,sets,titles,dimensions,collections=[]}=catalog
  $('#directories').innerHTML=collections.map(collection=>{
    const links=collection.items.map(site=>{
      const samples=site.links?.map(([title,url])=>tagLink(url,title)).join('')||''
      return '<div class="destination"><div class="siteName">'+tagLink(site.url,site.name)+'</div><p>'+esc(site.note)+'</p>'+
        (samples?'<div class="samples">'+samples+'</div>':'')+'</div>'
    }).join('')
    return '<section class="directory"><h3>'+esc(collection.name)+'</h3>'+links+'</section>'
  }).join('')
  const byId=new Map(rows.map(r=>[r.id,r]))
  const indices=new Map(rows.map(r=>[r.id,searchIndex(r)]))
  const group=r=>(r.series||[r.id]).map(id=>byId.get(id)).filter(Boolean)
  const ranked=[...new Set([...leads.map(k=>byId.get(k)).filter(Boolean),...rows])]
  const faves=new Set(readPref('stars',[])), shown=new Set()
  const input=$('#q'), grid=$('#grid'),notes=$('#notes'),form=$('#filterForm'),fields=form.elements
  const basic=()=>({section:'',author:'',lens:'',pair:'',scope:'normal',collection:'',strict:false,strings:false,meta:false,multi:false})
  const filterLabels={section:'来源',author:'作者',lens:'画法',pair:'图文关系',scope:'搜索',collection:'专题',strict:'仅 V5',strings:'有画风串',meta:'有图内参数',multi:'组内对照'}
  let f=basic(),onlyNotes=false,starred=false,hide=readPref('veil',true),dense=readPref('dense',false)
  let deck=[],matches=[],text=[],pick=[],reader,offlineTask=null
  const masked=(r,p)=>hide&&(r.sensitive||p?.sensitive)&&!shown.has(r.id)
  const mainTitle=r=>titles[r.cardId]||r.seriesTitle||r.title
  const starButton=r=>iconBtn('star','bookmark',faves.has(r.id)?'取消收藏 '+r.id:'收藏 '+r.id,r.id,'round save',faves.has(r.id))
  const comparisonButton=r=>iconBtn('pick','compare',pick.includes(r.id)?'从对比移除 '+r.id:'加入对比 '+r.id,r.id,'round pick',pick.includes(r.id))
  const quickCopy=r=>r.style?press('copyStyle',icon('copy')+'复制',r.id,'quick'):press('open','查看',r.id,'quick')
  const summaryTitle=t=>`<span class="truncated">${esc(t)}</span>`
  function tile(r) {
    const groupRows=group(r).filter(x=>x.album.length)
    const n=groupRows.reduce((s,x)=>s+x.album.length,0)
    const p=r.album[0], [w,h]=dimensions[p.key]
    const count=groupRows.length>1?groupRows.length+' 版 · '+n+' 图':n+' 图'
    const title=mainTitle(r)
    const hero=masked(r,p)?`<span class="veiled">${icon('hide')}点击查看</span>`:pic(p.key,p.label||title)
    return `<article class="card" data-card="${r.id}">
      <div class="poster${w>h?' landscapeCard':''}">
        <button type="button" class="cover" data-action="open" data-value="${r.id}" aria-label="打开 ${esc(title)}">${hero}</button>
        ${n>1?' <span class="badge">'+icon('stack')+count+'</span>':''}
        ${starButton(r)}
      </div>
      <div class="caption">
        <div class="byline"><b>${r.id}</b>${summaryTitle(r.author)}</div>
        <h3>${esc(title)}</h3>
        <div class="cardTools">${quickCopy(r)}${comparisonButton(r)}</div>
      </div>
    </article>`
  }
  function textItem(r){
    return `<article class="textItem" data-card="${r.id}"><div class="byline"><b>${r.id}</b> ${summaryTitle(r.author)} <span>${esc(r.association)}</span></div>
      ${press('open',esc(r.title),r.id,'textTitle')}<p>${esc(r.observation||r.authorNotes||r.imageNote)}</p>
      <div class="row">${quickCopy(r)}${comparisonButton(r)}${starButton(r)}</div></article>`
  }
  function drawFilters() {
    const panel=$('#applied')
    const chips=Object.keys(f).filter(k=>f[k]!==basic()[k])
    $('#fc').hidden=!chips.length;$('#fc').textContent=chips.length
    $('#filterBtn').classList.toggle('active',!!chips.length)
    panel.innerHTML=chips.map(k=>{
      let label=f[k]===true?filterLabels[k]:f[k]
      if(k==='scope')label=filterLabels[k]+' · '+Array.from(fields.scope.options).find(x=>x.value===f[k])?.textContent
      if(k==='collection')label=sets[+f[k]].name
      return press('unfilter',esc(label)+icon('close'),k,'chip')
    }).join('')+(chips.length>1?press('clearFilters','全部清除','','bare clear'):'')
    const notice=$('#groupnote')
    notice.hidden=!f.collection
    notice.textContent=f.collection?sets[+f.collection].note:''
    const strip=$('#pills'),previous=strip.scrollLeft
    strip.innerHTML=press('all','全部','','pill',!onlyNotes&&!f.multi&&!f.meta&&!f.collection)+
      press('multi','组内对照','','pill',f.multi)+press('meta','有参数','','pill',f.meta)+
      press('notes','文字 '+text.length,'','pill',onlyNotes)+
      sets.map((s,i)=>press('set',esc(s.name),i,'pill',f.collection===String(i))).join('')
    strip.scrollLeft=previous
    $('#faves').setAttribute('aria-pressed',starred)
  }
  function draw() {
    const tokens=input.value.split(/[,，]/).map(norm).filter(Boolean)
    const pool=f.collection?sets[+f.collection].list.map(k=>byId.get(k)).filter(Boolean):ranked
    matches=pool.filter(r=>(!starred||faves.has(r.id))&&(!f.section||f.section===r.section)&&(!f.author||f.author===r.author)
      &&(!f.lens||r.lenses.includes(f.lens))&&(!f.pair||f.pair===r.association)
      &&(!f.meta||r.metaCount>0)&&(!f.multi||r.series||r.comparePics)&&(!f.strings||r.style)&&(!f.strict||/^V5/i.test(r.model))
      &&tokens.every(t=>indices.get(r.id)[f.scope].includes(t)||t===r.id.toLowerCase()||(f.scope==='normal'&&norm(mainTitle(r)).includes(t))))
    const aligned=new Map()
    text=matches.filter(r=>!r.album.length)
    for(const r of matches)if(r.album.length&&!aligned.has(r.cardId))aligned.set(r.cardId,r)
    deck=Array.from(aligned.values()).map(r=>{
      const base=byId.get(r.cardId)
      return !tokens.length && base?.album.length && matches.includes(base)?base:r
    })
    if(tokens.length===1){
      const exact=byId.get(tokens[0].toUpperCase())
      if(matches.includes(exact)&&exact.album.length)deck=[exact,...deck.filter(x=>x.cardId!==exact.cardId)]
    }
    drawFilters()
    const readingNotes=onlyNotes||(!deck.length&&!!text.length)
    const list=readingNotes?text:deck
    const count=matches.reduce((n,r)=>n+r.album.length,0)
    const info=readingNotes?text.length+' 条文字记录':deck.length+' 张图卡　·　'+count+' 张例图'
    $('#stats').textContent=(starred?'收藏　/　':'')+info
    const layout=$('#density')
    layout.hidden=readingNotes||!list.length
    layout.innerHTML=dense?icon('grid')+'图卡':icon('list')+'紧凑'
    layout.setAttribute('aria-label',dense?'切换到图卡布局':'切换到紧凑布局')
    detach(grid)
    grid.classList.toggle('compact',dense)
    grid.innerHTML=readingNotes?'':deck.map(tile).join('')
    notes.innerHTML=readingNotes?text.map(textItem).join(''):''
    if(!list.length)notes.innerHTML=`<div class="empty">${icon(starred?'bookmark':'search')}<h3>${starred&&!faves.size?'还没有收藏':'没有匹配的记录'}</h3><p>${starred&&!faves.size?'点图卡右上角的书签，把喜欢的画风留在这里。':'可以清空筛选，或试试单独搜索编号。'}</p>${press('home','查看全部','','accent')}</div>`
    $('#endline').innerHTML=!readingNotes&&text.length?press('notes','另有 '+text.length+' 条文字记录 '+icon('right'),'','bare'):readingNotes&&deck.length?press('toCards','查看 '+deck.length+' 张图卡 '+icon('right'),'','bare'):''
    hydrate(grid)
    tray()
  }
  function options(field,items){
    const values=Array.from(new Set(items.filter(Boolean)))
    field.replaceChildren(new Option('全部',''),...values.map(v=>new Option(v,v)))
  }
  function authors(scope){
    options(fields.author,rows.filter(r=>!scope||r.section===scope).map(r=>r.author))
  }
  options(fields.section,rows.map(r=>r.section))
  options(fields.lens,rows.flatMap(r=>r.lenses))
  options(fields.pair,rows.map(r=>r.association))
  fields.collection.replaceChildren(new Option('全部专题',''),...sets.map((x,i)=>new Option(x.name,String(i))))
  fields.section.onchange=()=>authors(fields.section.value)
  function populate(o){
    authors(o.section)
    for(const [name,value] of Object.entries(o)){
      if(typeof value==='boolean')fields[name].checked=value
      else fields[name].value=value
    }
  }
  form.onsubmit=e=>{
    e.preventDefault()
    for(const name of Object.keys(f)) f[name]=fields[name].type==='checkbox'?fields[name].checked:fields[name].value
    $('#filters').close()
    onlyNotes=false
    refresh()
  }
  function tray(){
    const holder=$('#tray')
    holder.hidden=!pick.length
    document.body.classList.toggle('selecting',!!pick.length)
    holder.innerHTML=pick.map(id=>press('pick',id+icon('close'),id,'chosen')).join('')+
      press('clearPick','清空','','bare')+press('compare',pick.length>1?'并排看':'查看','','accent')
    for(const btn of $$('.cardTools .pick,#notes .pick')){
      const status=pick.includes(btn.dataset.value)
      btn.setAttribute('aria-pressed',status)
      btn.title=(status?'从对比移除 ':'加入对比 ')+btn.dataset.value
      btn.setAttribute('aria-label',btn.title)
    }
  }
  function select(id){
    if(pick.includes(id))pick=pick.filter(k=>k!==id)
    else if(pick.length>=3){toast('最多比较三条，请先移除一条');return}
    else pick.push(id)
    tray()
    reader?.sync()
  }
  function favorite(id){
    if(faves.has(id))faves.delete(id)
    else faves.add(id)
    const saved=writePref('stars',[...faves])
    if(starred)draw()
    else for(const btn of $$('[data-action="star"]'))if(btn.dataset.value===id){
      btn.setAttribute('aria-pressed',faves.has(id))
      btn.title=(faves.has(id)?'取消收藏 ':'收藏 ')+id
      btn.setAttribute('aria-label',btn.title)
    }
    reader?.sync()
    toast(!saved?'本次收藏只在当前页面有效':faves.has(id)?'已收藏 '+id:'已移出收藏')
  }
  function refresh(){draw();window.scrollTo(0,0)}
  function home(){
    f=basic();starred=false;onlyNotes=false;input.value=''
    $('#pills').scrollLeft=0
    refresh()
  }
  reader=createReader({
    byId,group,mainTitle,masked,starButton,comparisonButton,
    selected:()=>pick, deck:()=>onlyNotes||!deck.length?text:deck,
    reveal:id=>{shown.add(id);draw()}
  })
  input.oninput=()=>{onlyNotes=false;draw();if(scrollY>$('#tools').offsetTop)window.scrollTo(0,$('.mast').offsetHeight)}
  input.onkeydown=e=>{if(e.key==='Enter')input.blur()}
  $('#hideSensitive').checked=hide
  $('#hideSensitive').onchange=e=>{hide=e.target.checked;shown.clear();writePref('veil',hide);draw()}
  $('#snapshot').textContent=rows.length+' 条记录 · '+rows.reduce((s,r)=>s+r.album.length,0)+' 张例图 · '+catalog.date
  $('#deviceState').textContent=persisted?'已在这个浏览器上记住解锁码。':'解锁码未保存，刷新后需要重新解锁。'
  $('#offlineDesc').textContent='约 '+Math.ceil(catalog.mediaBytes/1048576+1)+' MB，含全部图卡、例图、文字和参数。下载期间请保持页面打开。'
  async function offline(){
    if(offlineTask)return
    const controller=new AbortController()
    offlineTask=controller
    const status=$('#offlineStatus'),button=$('#offline'),bar=$('#progress'),cancel=$('#cancelOffline')
    status.textContent='正在准备离线阅读…'
    button.disabled=true;cancel.hidden=false;bar.value=0;bar.hidden=false
    try{
      await download(catalog,controller.signal,(count,total)=>{
        bar.max=total;bar.value=count
        status.textContent='正在保存　'+count+' / '+total
      })
      status.textContent=persisted?'已离线保存。请用当前浏览器打开图鉴。':'已离线保存。请保留解锁码，离线打开时仍需要它。'
      button.textContent='重新保存'
      if(!$('#options').open)toast('已离线保存')
    }catch(e){
      status.textContent=controller.signal.aborted?'已暂停，可以继续保存。':e.message==='shell'||e.message==='storage'?'当前无法保存离线页面，请使用常用浏览器并保持联网。':'下载中断，请检查网络和可用空间后继续保存。'
      controller.abort()
      button.textContent='继续保存'
    }finally{button.disabled=false;cancel.hidden=true;offlineTask=null}
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-action]')
    if(!b){
      const card=e.target.closest('[data-card]')
      if(card&&!e.target.closest('button,a,select,input')&&!getSelection()?.toString())reader.open(card.dataset.card)
      return
    }
    const a=b.dataset.action,v=b.dataset.value
    switch(a) {
      case 'home':home();break
      case 'filters':populate(f);$('#filters').showModal();break
      case 'defaultFilters':populate(basic());break
      case 'unfilter':f[v]=basic()[v];refresh();break
      case 'clearFilters':f=basic();onlyNotes=false;refresh();break
      case 'cancel':b.closest('dialog').close();break
      case 'options':$('#options').showModal();break
      case 'discover':
        $('#discoverTitle').focus({preventScroll:true})
        $('#discover').scrollIntoView({block:'start'})
        break
      case 'all':onlyNotes=false;f.meta=false;f.multi=false;f.collection='';refresh();break
      case 'meta':case 'multi':onlyNotes=false;f[a]=!f[a];refresh();break
      case 'set':onlyNotes=false;f.collection=f.collection===v?'':v;refresh();break
      case 'notes':onlyNotes=!onlyNotes;refresh();break
      case 'toCards':onlyNotes=false;refresh();break
      case 'density':dense=!dense;writePref('dense',dense);draw();break
      case 'favorites':starred=!starred;onlyNotes=false;refresh();break
      case 'star':favorite(v);break
      case 'pick':select(v);break
      case 'clearPick':pick=[];tray();break
      case 'compare':if(pick.length)reader.open(pick.join('+'));break
      case 'copyStyle':copy(byId.get(v)?.style);break
      case 'open':reader.open(v);break
      case 'retryPic':retryPic(b);break
      case 'top':window.scrollTo(0,0);break
      case 'offline':offline();break
      case 'cancelOffline':offlineTask?.abort();break
      case 'forget':
        offlineTask?.abort()
        forget().then(()=>location.replace(location.pathname)).catch(()=>toast('请通过浏览器的清除网站数据功能忘记解锁码'))
        break
      default:reader.act(a,v,b)
    }
  })
  for(const modal of $$('.sheet'))modal.addEventListener('click',e=>{
    if(e.target!==modal)return
    const rect=modal.getBoundingClientRect()
    if(e.clientY<rect.top||e.clientY>rect.bottom||e.clientX<rect.left||e.clientX>rect.right)modal.close()
  })
  window.addEventListener('scroll',()=>{$('#goUp').hidden=scrollY<800},{passive:true})
  draw()
  reader.route()
}
