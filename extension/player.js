(() => {
  if (globalThis.biliInterpreterInstalled) return
  globalThis.biliInterpreterInstalled = true
  let video, host, text, timer, poll, controller
  const player = () => document.querySelector('.bpx-player-video-wrap video, #bilibili-player video, video.bpx-player-video') ||
    [...document.querySelectorAll('video')].sort((a,b) => b.clientWidth - a.clientWidth)[0]
  function clear() {
    controller?.abort()
    clearInterval(poll)
    clearTimeout(timer)
    host?.remove()
    host = text = video = null
  }
  function send(type, extra = {}) {
    chrome.runtime.sendMessage({to:'worker',type,...extra}).catch(clear)
  }
  function mount() {
    const parent = document.fullscreenElement || video.closest('.bpx-player-container, .bpx-player-video-area, #bilibili-player') || video.parentElement
    if (parent && host.parentNode !== parent) parent.append(host)
  }
  function watch(v) {
    clear()
    video = v
    controller = new AbortController()
    const opts = {signal:controller.signal}
    const path = location.pathname
    host = document.createElement('div')
    host.style.cssText = 'position:absolute;bottom:12%;left:6%;width:88%;pointer-events:none;z-index:2147483646;text-align:center;line-height:1.6'
    text = document.createElement('span')
    text.style.cssText = 'font:600 clamp(17px,1.65vw,33px)/1.6 system-ui,sans-serif;color:white;background:#0a101ed9;border-radius:5px;padding:3px 10px;box-decoration-break:clone;-webkit-box-decoration-break:clone;white-space:pre-wrap;overflow-wrap:anywhere'
    host.attachShadow({mode:'closed'}).append(text)
    host.hidden = true
    mount()
    const leave = () => { clear(); send('leave') }
    window.addEventListener('pagehide', leave, opts)
    document.addEventListener('fullscreenchange', mount, opts)
    for (const kind of ['pause','play','seeking','seeked','ended']) {
      video.addEventListener(kind, () => send('playback', {
        paused:video.paused || video.seeking || video.ended, reset:kind === 'seeking'
      }), opts)
    }
    poll = setInterval(() => {
      if (!video.isConnected || path !== location.pathname) leave()
    }, 500)
  }
  chrome.runtime.onMessage.addListener((m, _, reply) => {
    if (m.type === 'probe' || m.type === 'watch') {
      const v = player()
      if (!v) return reply(null)
      if (m.type === 'watch') watch(v)
      return reply({paused:v.paused || v.ended, muted:v.muted || !v.volume})
    }
    if (m.type === 'clear') clear()
    if (m.type === 'caption' && host) {
      clearTimeout(timer)
      text.textContent = m.text.slice(-52)
      host.hidden = !m.text
      timer = setTimeout(() => { host.hidden = true }, 5500)
    }
    reply(true)
  })
})()
