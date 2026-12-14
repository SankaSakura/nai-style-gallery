// 先取出私人入口携带的片段，再启动图鉴。任何外部链接都不附带它。
(() => {
  let code = null
  if (location.hash.startsWith('#k=')) {
    code = new URLSearchParams(location.hash.slice(1)).get('k')
    history.replaceState(null, '', location.pathname)
  }
  window.takeEntry = () => {
    const value = code
    code = null
    delete window.takeEntry
    return value
  }
})()
