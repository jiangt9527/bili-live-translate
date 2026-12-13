let output, capture, original, voice, packetizer, stream, socket, timer, token, cursor = 0
const playing = new Set()
const notify = data => chrome.runtime.sendMessage({to:'worker',token,...data}).catch(() => {})
function prefs(p) {
  original.gain.value = p.original / 100
  voice.gain.value = p.voice / 100
}
function reset() {
  clearTimeout(timer)
  packetizer?.port.postMessage(false)
  const old = socket
  socket = null
  old?.close()
  for (const node of playing) node.stop()
  playing.clear()
  cursor = 0
}
function fail(error) {
  reset()
  if (original) original.gain.value = 1
  notify({type:'failed',error})
}
function play(buffer) {
  if (!buffer.byteLength || buffer.byteLength % 2) return
  const samples = new Int16Array(buffer)
  const clip = output.createBuffer(1,samples.length,24000)
  const data = clip.getChannelData(0)
  for (let i = 0; i < samples.length; i++) data[i] = samples[i] / 32768
  const source = output.createBufferSource()
  source.buffer = clip
  source.connect(voice)
  source.onended = () => playing.delete(source)
  playing.add(source)
  const now = output.currentTime
  cursor = Math.max(cursor, now + 0.025)
  if (cursor - now > 12) return fail('译音积压过多，请降低视频倍速后重新开始')
  const rate = cursor - now > 2 ? 1.06 : 1
  source.playbackRate.value = rate
  source.start(cursor)
  cursor += clip.duration / rate
}
function connect() {
  const ws = socket = new WebSocket('ws://127.0.0.1:17652/translate')
  ws.binaryType = 'arraybuffer'
  ws.onclose = e => {
    if (ws === socket) fail(e.reason || '连接失败，请检查本机服务是否已启动')
  }
  ws.onmessage = ({data}) => {
    if (ws !== socket) return
    if (typeof data !== 'string') return play(data)
    const message = JSON.parse(data)
    if (message.type === 'ready') packetizer.port.postMessage(true)
    notify(message)
  }
}
async function start(m) {
  token = m.token
  stream = await navigator.mediaDevices.getUserMedia({
    audio:{mandatory:{chromeMediaSource:'tab',chromeMediaSourceId:m.streamId}},video:false
  })
  stream.getAudioTracks()[0].onended = () => fail('标签页音频捕获已结束')
  output = new AudioContext()
  original = output.createGain()
  voice = output.createGain()
  prefs(m.prefs)
  output.createMediaStreamSource(stream).connect(original).connect(output.destination)
  voice.connect(output.destination)
  capture = new AudioContext({sampleRate:16000})
  await capture.audioWorklet.addModule('pcm.js')
  packetizer = new AudioWorkletNode(capture,'packetizer',{channelCount:1,channelCountMode:'explicit'})
  capture.createMediaStreamSource(stream).connect(packetizer).connect(capture.destination)
  packetizer.port.onmessage = ({data}) => {
    if (socket?.readyState !== WebSocket.OPEN) return
    if (socket.bufferedAmount > 32000) return fail('音频发送积压')
    socket.send(data)
  }
  await Promise.all([capture.resume(),output.resume()])
  if (!m.paused) connect()
}
chrome.runtime.onMessage.addListener((m, _, reply) => {
  if (m.to !== 'audio') return
  if (m.type === 'start') {
    start(m).then(() => reply({ok:true}), err => reply({error:err.message}))
    return true
  }
  if (m.type === 'prefs') prefs(m.prefs)
  if (m.type === 'playback') {
    reset()
    if (!m.paused) timer = setTimeout(connect, 280)
  }
  reply({ok:true})
})
window.addEventListener('pagehide', () => {
  reset()
  stream?.getTracks().forEach(track => track.stop())
  output?.close()
  capture?.close()
})
