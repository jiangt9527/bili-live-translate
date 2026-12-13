const $ = id => document.getElementById(id)
const send = data => chrome.runtime.sendMessage({to:'worker', ...data})
let active = false
function render(s = {}) {
  active = !!s.tabId
  $('status').textContent = !active ? '未启动' : s.paused ? '已暂停' : s.ready ? '同传中' : '连接中'
  $('toggle').textContent = active ? '停止同传' : '开始同传'
  $('toggle').classList.toggle('running',active)
  $('error').textContent = s.error || ''
}
function numbers() {
  $('orig').textContent = $('original').value + '%'
  $('dub').textContent = $('voice').value + '%'
}
const p = await chrome.storage.local.get({original:18,voice:95,subtitles:true})
$('original').value = p.original
$('voice').value = p.voice
$('subtitles').checked = p.subtitles
numbers()
render((await chrome.storage.session.get('state')).state)
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && changes.state) render(changes.state.newValue)
})
for (const input of document.querySelectorAll('input')) {
  input.oninput = () => {
    numbers()
    send({type:'prefs',prefs:{original:+$('original').value,voice:+$('voice').value,subtitles:$('subtitles').checked}})
  }
}
$('toggle').disabled = false
$('toggle').onclick = async () => {
  $('toggle').disabled = true
  $('error').textContent = ''
  try {
    const result = await send({type:active ? 'stop' : 'start'})
    if (result?.error) $('error').textContent = result.error
  } catch (err) { $('error').textContent = err.message }
  finally { $('toggle').disabled = false }
}
