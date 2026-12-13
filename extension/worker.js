const hasAudioPage = async () => (await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']})).length > 0
const audio = data => chrome.runtime.sendMessage({to:'audio', ...data})
const page = (tabId, data) => chrome.tabs.sendMessage(tabId, data).catch(() => null)
const state = async () => (await chrome.storage.session.get('state')).state || {}
const settings = async () => chrome.storage.local.get({original:18, voice:95, subtitles:true})
async function setState(next) {
  await chrome.storage.session.set({state:next})
  await chrome.action.setBadgeText({text:next.tabId ? (next.paused ? 'Ⅱ' : '译') : ''})
}
async function stop(error = '') {
  const old = await state()
  await setState({error})
  if (old.tabId) await page(old.tabId, {type:'clear'})
  if (await hasAudioPage()) await chrome.offscreen.closeDocument()
}
async function start() {
  const [tab] = await chrome.tabs.query({active:true, currentWindow:true})
  if (!/^https:\/\/www\.bilibili\.com\/(video|bangumi\/play)\//.test(tab?.url || ''))
    throw Error('请打开 B 站视频播放页')
  if ((await state()).tabId) throw Error('请先停止当前同传')
  const tabId = tab.id
  try {
    await chrome.scripting.executeScript({target:{tabId}, files:['player.js']})
    const video = await page(tabId, {type:'probe'})
    if (!video) throw Error('未找到视频，请先播放视频')
    if (video.muted) throw Error('请取消播放器静音，再用插件调低原声')
    if (await hasAudioPage()) await chrome.offscreen.closeDocument()
    await chrome.offscreen.createDocument({
      url:'audio.html', reasons:['USER_MEDIA'],
      justification:'捕获指定视频标签页音频，混合播放原声和中文译音'
    })
    const streamId = await chrome.tabCapture.getMediaStreamId({targetTabId:tabId})
    const token = crypto.randomUUID()
    await setState({tabId, token, paused:video.paused, ready:false})
    const result = await audio({type:'start', streamId, token, paused:video.paused, prefs:await settings()})
    if (!result?.ok) throw Error(result?.error || '音频捕获失败')
    const status = await page(tabId, {type:'watch'})
    if (!status) throw Error('播放页已离开')
    if (status.paused !== video.paused) await playback(status.paused, false)
  } catch (err) {
    await stop(err.message)
    throw err
  }
}
async function playback(paused, reset) {
  const s = await state()
  if (!s.tabId || (!reset && s.paused === paused)) return
  await page(s.tabId, {type:'caption',text:''})
  await setState({...s,paused,ready:false})
  await audio({type:'playback',paused})
}
async function handle(m, sender) {
  const s = await state()
  if (sender.tab && !sender.url?.startsWith(chrome.runtime.getURL(''))) {
    if (sender.tab.id !== s.tabId || sender.frameId !== 0) return
    if (m.type === 'leave') return stop()
    if (m.type === 'playback') return playback(m.paused, m.reset)
    return
  }
  if (sender.url === chrome.runtime.getURL('audio.html')) {
    if (!s.tabId || m.token !== s.token) return
    if (m.type === 'failed') return stop(m.error)
    if (m.type === 'ready' && !s.paused) return setState({...s, ready:true})
    if (m.type === 'caption' && !s.paused && (await settings()).subtitles)
      await page(s.tabId, {type:'caption',text:m.text})
    return
  }
  if (sender.url !== chrome.runtime.getURL('popup.html')) return
  if (m.type === 'start') return start()
  if (m.type === 'stop') return stop()
  if (m.type === 'prefs') {
    await chrome.storage.local.set(m.prefs)
    if (s.tabId) {
      await audio(m)
      if (!m.prefs.subtitles) await page(s.tabId, {type:'caption',text:''})
    }
  }
}
// Serialize control messages, including rapid pause, seek and tab changes.
let chain = Promise.resolve()
function enqueue(fn) {
  const next = chain.then(fn)
  chain = next.catch(() => {})
  return next
}
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m.to !== 'worker') return
  enqueue(() => handle(m,sender)).then(() => reply({ok:true}), e => reply({error:e.message}))
  return true
})
function leave(tabId) {
  enqueue(async () => { if ((await state()).tabId === tabId) await stop() })
}
chrome.tabs.onRemoved.addListener(leave)
chrome.tabs.onUpdated.addListener((id,change) => {
  if (change.status === 'loading' || (change.url && !change.url.startsWith('https://www.bilibili.com/'))) leave(id)
})
