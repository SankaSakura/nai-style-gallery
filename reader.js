import {$,$$,esc,join,press,icon,iconBtn,pic,tagLink,copy,swipe} from './common.js'
import {hydrate,detach} from './vault.js'

// 一条帖子可能给每张图写了不同的负面、种子或模型。只让明确继承的样图使用首图数据。
function material({r,p}) {
  if(!p)return r
  const a={...r}
  if(p.style)a.style=p.style
  if(!p.inherited && p.base){
    for(const k of ['base','uc','settings','settingsNote','chars','negchars'])a[k]=p[k]
  }else if(!p.inherited && (r.settings||r.base)){
    for(const k of ['base','settings','chars','negchars'])a[k]=null
    a.settingsNote=r.postSettings||''
    a.uc=r.publishedUC||''
  }
  if(p.negative){
    a.negativeOptions=(r.negativeOptions||[]).filter(n=>n.name===p.negative)
    a.ucName=p.negative
  }
  if(p.model)a.model=p.model.replace('NovelAI Diffusion ','')
  if(p.model&&/^V5/.test(a.model)&&/^V5 /.test(r.model))a.model=r.model
  if(p.source!==r.source)a.sampleSource=p.source
  a.evidence=a.base&&a.settings?'图内参数':r.evidence==='原 PNG'?'作者图注':r.evidence
  return a
}
const combined=r=>join(r.style,r.tail)
const ucText=r=>join(r.uc || r.negativeOptions?.map(n=>n.uc).join('\n'),r.extraUC)
const label=t=>t.p?.label || t.r.variant || t.r.title
const item=(r,i=0)=>({r,p:r.album[i],i,code:r.id+(i?'~'+i:'')})
const short=t=>t.r.id+(t.r.album.length>1?' · '+(t.i+1):'')
const allPics=r=>r.album.length?r.album.map((_,i)=>item(r,i)):[item(r)]
const paragraph=(name,s)=>s?`<p class="paragraph"><b>${esc(name)}</b>${esc(s)}</p>`:''
const fold=(name,body)=>body?`<details class="fold"><summary>${esc(name)}</summary>${body}</details>`:''
const unique=items=>[...new Map(items.map(t=>[t.code,t])).values()]
const tokens=s=>String(s).replace(/::(?=[\w.\-]+::|flat color)/g,'::,').split(/[,，\n]+/).map(t=>t.trim()).filter(Boolean)
function diff(a,b){
  if(a===b)return '<span>相同</span>'
  const x=tokens(a),y=tokens(b),key=s=>s.replace(/\s+/g,' ').toLowerCase()
  if(x.length*y.length>240000)return '<span>长串请查看各自的完整文本。</span>'
  const dp=Array.from({length:x.length+1},()=>new Uint16Array(y.length+1))
  for(let i=x.length-1;i>=0;i--)for(let j=y.length-1;j>=0;j--)
    dp[i][j]=key(x[i])===key(y[j])?1+dp[i+1][j+1]:Math.max(dp[i+1][j],dp[i][j+1])
  const minus=[],plus=[]
  let i=0,j=0
  while(i<x.length||j<y.length){
    if(i<x.length&&j<y.length&&key(x[i])===key(y[j])){i++;j++}
    else if(i<x.length&&(j===y.length||dp[i+1][j]>=dp[i][j+1]))minus.push(x[i++])
    else plus.push(y[j++])
  }
  const bits=(v,c,sign)=>v.map(t=>`<code class="${c}">${sign} ${esc(t)}</code>`).join('')
  return bits(minus,'remove','−')+bits(plus,'add','+')||'顺序外的空格、大小写或标点有差异。'
}
function differences(left,right) {
  const a=material(left),b=material(right)
  let out=''
  if(combined(a)&&combined(b))out+='<div><b>画风</b>'+diff(combined(a),combined(b))+'</div>'
  if(ucText(a)&&ucText(b))out+=ucText(a)===ucText(b)?'<div><b>负面</b>相同</div>':fold('负面词变化',diff(ucText(a),ucText(b)))
  if(a.settings&&b.settings){
    const fields={model_name:'模型',sampler:'采样',scale:'Scale',cfg_rescale:'Rescale',steps:'步数',noise_schedule:'噪声',width:'宽',height:'高',seed:'种子'}
    const changes=Object.entries(fields).filter(([k])=>a.settings[k]!=null&&b.settings[k]!=null&&a.settings[k]!==b.settings[k])
    if(changes.length)out+='<div><b>参数</b>'+changes.map(([k,name])=>esc(name+' '+a.settings[k]+' → '+b.settings[k])).join('　')+'</div>'
  }
  return `<div class="delta"><h4>${esc(short(left))} → ${esc(short(right))}</h4>${out||'没有能直接比较的字段，请分别看图注。'}</div>`
}

export function createReader(ctx) {
  const dialog=$('#reader'), root=$('#reading'),zoom=$('#zoom')
  let state=null,copies=[],zoomState=null
  const fromCode=code=>{
    const [key,j]=code.split('~'),r=ctx.byId.get(key.toUpperCase())
    return r?item(r,Number.isInteger(+j)&&r.album[+j]?+j:0):null
  }
  function init(hash){
    const requested=unique(hash.replace(/^one-/,'').split('+').map(fromCode).filter(Boolean)).slice(0,3)
    if(!requested.length)return null
    const t=requested[0],r=t.r,manual=requested.length>1
    const members=manual?[...new Set(requested.map(x=>x.r))]:ctx.group(r)
    const firsts=members.filter(k=>k!==r).map(x=>item(x))
    const variants=unique([...firsts,...members.flatMap(allPics)])
    const pool=unique([...requested,...variants.filter(x=>x.p),...variants.filter(x=>!x.p)])
    const paired=manual||(!hash.startsWith('one-')&&(r.series||r.comparePics))
    return {hash,r,manual,pool,shown:manual?requested:pool.slice(0,paired&&(!t.p||pool[1]?.p)?2:1),focus:0,tab:'style'}
  }
  function siblings(){
    const list=ctx.deck()
    return state&&!state.manual&&list.length>1&&list.some(r=>r.cardId===state.r.cardId)?list:[]
  }
  function open(hash,replace=false){
    const url=location.pathname+location.search+'#'+hash
    if(replace||dialog.open)history.replaceState(history.state,'',url)
    else history.pushState({fromAtlas:true},'',url)
    route()
  }
  function route(){
    if(zoom.open&&!history.state?.zoom){zoom.close();zoomState=null;$('#zoomPic').replaceChildren()}
    const code=location.hash.slice(1)
    if(state?.hash===code&&dialog.open)return
    state=init(code)
    if(!state){
      if(dialog.open)dialog.close()
      detach(root);root.replaceChildren()
      copies=[]
      return
    }
    render(true)
  }
  function closeReader(){
    if(history.state?.fromAtlas)history.back()
    else{
      history.replaceState(null,'',location.pathname+location.search)
      route()
    }
  }
  function advance(d){
    const list=siblings()
    if(!list.length)return
    const i=list.findIndex(r=>r.cardId===state.r.cardId)
    open(list[(i+d+list.length)%list.length].id,true)
  }
  function record(title,text,negative=false){
    if(!text)return ''
    const id=copies.push(String(text))-1
    return `<section class="record${negative?' negative':''}"><div class="recordHead"><h4>${esc(title)}</h4>${press('copy',icon('copy')+'复制',id,'miniCopy')}</div><pre>${esc(text)}</pre></section>`
  }
  function notes(a){
    const urls=[
      tagLink(a.sampleSource,'本图出处'),tagLink(a.source,a.section==='类脑'?'原消息':'原文'),
      a.more!==a.source?tagLink(a.more,'相关原文'):'',tagLink(a.imageURL,'图源'),
      tagLink(a.paramsLink,'作者参数'),tagLink(a.policyLink,'使用说明'),tagLink(a.ucLink,'负面出处'),
      ...(a.imageLinks||[]).map(p=>tagLink(p.url,p.label))]
    return paragraph('作者说明',a.authorNotes)+paragraph('观察',a.observation)+paragraph('补记',a.extraNotes)+
      paragraph('图文关系',a.imageNote)+paragraph('摘录方法',a.styleNote)+paragraph('使用范围',a.rights)+
      `<div class="sources">${urls.join('')}</div>`
  }
  function parameters(a) {
    const chars=(items,title,neg=false)=>(items||[]).map((x,i)=>record(title+' '+(i+1)+(x.centers?.length?'　'+x.centers.map(p=>'('+p.x+', '+p.y+')').join(' '):''),x.text,neg)).join('')
    let res=paragraph('生成设置',a.settingsNote)+paragraph('原帖设置',a.postSettings)+
      (a.screen?`<button class="screen" data-action="screen">${pic(a.screen,'作者的参数截图')}<span>放大参数截图 ${icon('expand')}</span></button>`:'')
    if(a.base)res+=record('完整底词',a.base)
    res+=chars(a.chars,'角色')+chars(a.negchars,'角色负面',true)
    if(a.settings)res+=fold('逐项参数',record('图内记录',JSON.stringify(a.settings,null,2)))
    return res
  }
  function negatives(a) {
    return paragraph('配套负面',a.ucName)+record(a.base?'图内负面 UC':'作者负面 UC',a.uc,true)+record('追加负面',a.extraUC,true)+
      (a.negativeOptions||[]).map(n=>paragraph(n.name,n.note)+record(n.name,n.uc,true)+tagLink(n.source,'该版原文')).join('')+
      record('原帖负面',a.publishedUC,true)+tagLink(a.ucLink,'负面出处')
  }
  function styles(a) {
    const combinedBtn=a.style&&a.tail?press('copy',icon('copy')+'连同尾段复制',copies.push(combined(a))-1,'copyBoth'):''
    return combinedBtn+record('画风 Tag',a.style)+record('画法与质量尾段',a.tail)+
      record('已知片段 · 顺序未确认',a.fragments)+record(a.extraStyleName||'补充写法',a.extraStyle)+
      fold('分别复制画师与画法',record('画师段',a.actors)+record('画法段',a.paint))+
      fold('原帖写法',record('原帖画风',a.publishedStyle))
  }
  function drawInfo(){
    const {shown,focus}=state,t=shown[focus],a=material(t)
    copies=[]
    const hasStyle=a.style||a.tail||a.fragments||a.actors||a.paint||a.extraStyle||a.publishedStyle
    const hasNeg=a.ucName||a.uc||a.extraUC||a.negativeOptions?.length||a.publishedUC||a.ucLink
    const hasParams=a.base||a.settings||a.settingsNote||a.postSettings||a.screen||a.chars?.length
    const tabs=[
      ...(hasStyle?[['style','画风串',()=>styles(a)]]:[]),
      ...(hasNeg?[['neg','负面',()=>negatives(a)]]:[]),
      ...(hasParams?[['params','参数',()=>parameters(a)]]:[]),
      ...(shown.length>1?[['diff','差异',()=>paragraph('对照提示',state.manual?'':state.r.seriesNote)+
        shown.slice(1).map(other=>differences(shown[0],other)).join('')+'<p class="mini">按逗号和换行分段。顺序变化也会标出，权重范围请看原串。</p>']]:[]),
      ['notes','说明',()=>notes(a)]
    ]
    const current=tabs.find(([k])=>k===state.tab)||tabs[0]
    state.tab=current[0]
    const box=$('#info')
    detach(box)
    const hint=a.observation||a.authorNotes||a.imageNote
    box.innerHTML=`<div class="infoHead">
      <div class="row"><div class="byline grow"><b>${esc(short(t))}</b><span>${esc(a.model)}</span><span>${esc(a.evidence)}</span></div><div class="row extras"></div></div>
      <h3>${esc(a.title)}</h3><p class="credit">${esc(a.author)} · ${esc(a.section)}</p>
      ${state.tab==='style'&&hint?'<p class="summary">'+esc(hint)+'</p>':''}</div>
      <nav class="tabs" aria-label="图文详情">${tabs.map(([k,title])=>press('tab',title,k,'',state.tab===k)).join('')}</nav>
      <div class="payload">${current[2]()}</div>
      <div class="detailFoot"><span>${esc(a.author)}</span>${tagLink(a.source,a.section==='类脑'?'原消息':'来源')}</div>`
    sync()
    hydrate(box)
  }
  function sync(){
    if(!state||!$('#info .extras'))return
    const r=state.shown[state.focus].r
    $('#info .extras').innerHTML=ctx.starButton(r)+ctx.comparisonButton(r)
      +(ctx.selected().length>=2?press('compare','比较 '+ctx.selected().length,'','miniCopy'):'')
  }
  function frame(t,i) {
    const active=i===state.focus,hidden=ctx.masked(t.r,t.p)
    const content=!t.p?'':hidden?
      press('reveal',icon('hide')+'显示这张例图',t.r.id,'frameArt veiled'):
      `<button class="frameArt" data-action="${active?'big':'focus'}" data-value="${i}" aria-label="${active?'放大':'选中'} ${esc(short(t))}">${pic(t.p.key,label(t),true)}</button>${iconBtn('big','expand','放大 '+short(t),i,'round expand')}`
    const title=state.shown.length>1?`<span>${i===0?'基准':'对照'}</span> `:''
    return `<div class="frame${active?' on':''}"><div class="artWrap">${content}</div>
      ${press('focus',title+'<b>'+esc(short(t))+'</b>',i,'frameLabel',active)}</div>`
  }
  function railItem(t,i) {
    const active=state.shown[state.focus].code===t.code
    const visible=state.shown.some(x=>x.code===t.code)
    const image=t.p?ctx.masked(t.r,t.p)?icon('hide'):pic(t.p.key,label(t)):''
    return `<button class="railItem${visible?' displayed':''}" data-action="sample" data-value="${i}" aria-label="查看 ${esc(short(t)+' '+label(t))}" aria-pressed="${active}">
    ${image?'<span class="little">'+image+'</span>':''}<span>${esc(short(t))}</span></button>`
  }
  function render(initial=false){
    const {r,manual,pool,shown,focus}=state
    const t=shown[focus], count=shown.length, prior=dialog.scrollTop
    const railPos=$('#rail')?.scrollLeft||0
    const title=manual?'自选对比':ctx.mainTitle(r)
    $('#readerTitle').textContent=title
    $('#steps').hidden=!siblings().length
    const subtitle=manual?'':r.seriesNote||''
    const tools=(focus>0?press('pin','设为基准','','small'):'')+
      (pool.length>1?press('one',count===1?'并排看':'看单图','','small'):'')+
      (count>1&&pool.length>=3?press('columns',count===3?'两列':'三列','','small'):'')
    detach(root)
    root.innerHTML=`<div class="readingLayout${!t.p&&count===1?' textOnly':''}">
      <section class="stage" aria-label="样图与版本">
        <div class="frames cols${count}">${shown.map(frame).join('')}</div>
        <div class="photoMeta">
          <span class="photoLabel">${esc(label(t))}</span>
          <div class="row">${tools}</div>
        </div>
        ${pool.length>count||pool.length>2?'<div class="hscroll" id="rail">'+pool.map(railItem).join('')+'</div>':''}
        ${subtitle&&count>1?'<p class="compareHint">'+esc(subtitle)+'</p>':''}
        ${pool.length>count&&count>1?'<p class="mini">点缩略图换最后一栏，基准保持不动。</p>':''}
      </section>
      <section id="info"></section></div>`
    if(!dialog.open)dialog.showModal()
    hydrate($('.frames'),true)
    hydrate($('.stage'))
    drawInfo()
    dialog.scrollTop=initial?0:prior
    const rail=$('#rail')
    if(rail){
      rail.scrollLeft=initial?0:railPos
      const active=$('[aria-pressed=true]',rail)
      if(active) {
        const m=active.getBoundingClientRect(),q=rail.getBoundingClientRect()
        if(m.left<q.left||m.right>q.right)rail.scrollLeft+=m.left-q.left-((q.width-m.width)/2)
      }
    }
  }
  function sample(n){
    const {pool,shown}=state,t=pool[n]
    if(!t)return
    const i=shown.findIndex(x=>x.code===t.code)
    if(i<0)shown[shown.length-1]=t
    state.focus=i<0?shown.length-1:i
    render()
  }
  function changeLayout(count){
    const {pool,shown,focus}=state,t=shown[focus]
    state.shown=count===1?[t]:unique([shown[0],t,...shown,...pool]).slice(0,count)
    state.focus=state.shown.indexOf(t)
    render()
  }
  function showZoom(t,screen=false){
    const list=screen?[{title:t.r.id+' · 参数截图',key:material(t).screen}]:
      state.pool.filter(x=>x.p&&!ctx.masked(x.r,x.p)).map(x=>({title:short(x)+'　'+label(x),key:x.p.key}))
    if(!list.length)return
    zoomState={list,index:screen?0:Math.max(0,list.findIndex(x=>x.key===t.p.key))}
    history.pushState({...history.state,zoom:true},'',location.href)
    zoom.showModal()
    paintZoom()
  }
  function paintZoom(){
    const {list,index}=zoomState,{title,key}=list[index]
    const el=$('#zoomPic')
    el.classList.remove('actual')
    el.innerHTML=`<button class="bigPicture" aria-label="切换原尺寸" data-action="zoomSize">${pic(key,title,true)}</button>`
    $('#zoomTitle').textContent=title
    $('#zoomNav').hidden=list.length<2
    $('#zoomCount').textContent=(index+1)+' / '+list.length
    el.scrollTo(0,0)
    hydrate(el,true)
  }
  function moveZoom(d){
    if(!zoomState||zoomState.list.length<2)return
    zoomState.index=(zoomState.index+d+zoomState.list.length)%zoomState.list.length
    paintZoom()
  }
  function zoomSize(){
    const box=$('#zoomPic')
    if(box.classList.toggle('actual'))box.scrollTo((box.scrollWidth-box.clientWidth)/2,(box.scrollHeight-box.clientHeight)/3)
    else box.scrollTo(0,0)
  }
  function closeZoom(){
    if(history.state?.zoom)history.back()
    else {zoom.close();zoomState=null;$('#zoomPic').replaceChildren()}
  }
  function act(action,value,button){
    if(!state)return
    const {shown,pool,focus}=state
    switch(action){
      case 'closeReader':closeReader();break
      case 'older':advance(-1);break
      case 'newer':advance(1);break
      case 'reveal':ctx.reveal(value);render();break
      case 'focus':state.focus=Number(value);render();break
      case 'big':showZoom(shown[Number(value)]);break
      case 'pin':{
        const old=shown[0];shown[0]=shown[focus];shown[focus]=old;state.focus=0;render();break
      }
      case 'one':changeLayout(shown.length===1?2:1);break
      case 'columns':changeLayout(shown.length===3?2:3);break
      case 'sample':sample(+value);break
      case 'tab':{
        const before=button.getBoundingClientRect().top
        state.tab=value;drawInfo()
        const after=$('#info .tabs [aria-pressed=true]')
        if(after)dialog.scrollTop+=after.getBoundingClientRect().top-before
        break
      }
      case 'copy':copy(copies[Number(value)]);break
      case 'screen':showZoom(shown[focus],true);break
      case 'lastImage':moveZoom(-1);break
      case 'nextImage':moveZoom(1);break
      case 'zoomSize':zoomSize();break
      case 'closeZoom':closeZoom();break
    }
  }
  window.addEventListener('popstate',route)
  window.addEventListener('hashchange',route)
  dialog.addEventListener('cancel',e=>{e.preventDefault();closeReader()})
  zoom.addEventListener('cancel',e=>{e.preventDefault();closeZoom()})
  document.addEventListener('keydown',e=>{
    if(!dialog.open||$('#manual').open||e.altKey||e.ctrlKey||e.metaKey)return
    const dir=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0
    if(dir){e.preventDefault();if(zoom.open)moveZoom(dir);else advance(dir)}
  })
  swipe($('#zoomPic'),moveZoom,()=>!$('#zoomPic').classList.contains('actual'))
  swipe(root,d=>{
    const {pool,shown}=state
    if(pool.length===1){advance(d);return}
    if(pool.length===shown.length){
      state.focus=(state.focus+d+shown.length)%shown.length;render();return
    }
    let p=pool.indexOf(shown.at(-1))
    do {p=(p+d+pool.length)%pool.length}while(shown.slice(0,-1).includes(pool[p]))
    sample(p)
  },e=>!!e.target.closest('.frames'))
  return {open,route,act,sync}
}
