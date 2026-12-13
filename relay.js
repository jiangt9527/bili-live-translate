import http from 'node:http'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import WebSocket, { WebSocketServer } from 'ws'

const manifest = JSON.parse(readFileSync(new URL('./extension/manifest.json', import.meta.url)))
const id = createHash('sha256').update(Buffer.from(manifest.key, 'base64'))
  .digest('hex').slice(0, 32).replace(/./g, n => String.fromCharCode(97 + parseInt(n, 16)))
export const origin = 'chrome-extension://' + id
const model = 'qwen3.8-livetranslate-flash-realtime'
export function config(env) {
  const workspace = env.DASHSCOPE_WORKSPACE_ID?.trim()
  const region = env.DASHSCOPE_REGION || 'cn-beijing'
  const key = env.DASHSCOPE_API_KEY?.trim()
  if (!key || !/^[!-~]+$/.test(key)) throw Error('请配置 DASHSCOPE_API_KEY')
  if (!workspace || !/^[a-z0-9][a-z0-9-]{0,62}$/i.test(workspace))
    throw Error('请检查 DASHSCOPE_WORKSPACE_ID')
  if (!['cn-beijing','ap-southeast-1'].includes(region)) throw Error('不支持该地域')
  return { url: 'wss://' + workspace + '.' + region +
    '.maas.aliyuncs.com/api-ws/v1/realtime?model=' + model, key }
}

export function makeRelay({url, key}) {
  const server = http.createServer((_, res) => res.writeHead(404).end())
  const clients = new WebSocketServer({ noServer: true, maxPayload: 3200, perMessageDeflate: false })
  server.on('upgrade', (req, socket, head) => {
    if (req.headers.host !== '127.0.0.1:' + server.address().port ||
        req.headers.origin !== origin || req.url !== '/translate' || clients.clients.size) {
      return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    }
    clients.handleUpgrade(req, socket, head, client => session(client, url, key))
  })
  return server
}

function session(client, url, key) {
  const cloud = new WebSocket(url, {
    headers: { Authorization: 'Bearer ' + key }, handshakeTimeout: 10000,
    perMessageDeflate: false, maxPayload: 4 * 1024 * 1024
  })
  let ready = false, ended = false, subtitle = ''
  const timer = setTimeout(() => end('百炼连接超时，请检查网络'), 15000)
  function end(reason) {
    if (ended) return
    ended = true
    clearTimeout(timer)
    if (client.readyState === WebSocket.OPEN) client.close(4001, reason)
    cloud.terminate()
  }
  client.on('close', () => end('已结束'))
  client.on('error', () => end('本地连接出错'))
  cloud.on('error', () => end('无法连接百炼，请检查网络及业务空间'))
  cloud.on('unexpected-response', (_, res) => {
    res.destroy()
    end('百炼拒绝连接 HTTP ' + res.statusCode + '，请核对密钥、地域和模型权限')
  })
  cloud.on('close', () => end('百炼会话已结束，请重新开始'))
  client.on('message', (pcm, binary) => {
    if (!binary || pcm.length !== 3200 || !ready) return end('无效的音频帧')
    if (cloud.bufferedAmount > 64000) return end('网络积压，请重新开始')
    cloud.send(JSON.stringify({type:'input_audio_buffer.append', audio:pcm.toString('base64')}))
  })
  cloud.on('message', data => {
    if (ended || client.readyState !== WebSocket.OPEN) return
    if (client.bufferedAmount > 512000) return end('本地播放积压')
    let e
    try { e = JSON.parse(data) } catch { return end('百炼返回格式错误') }
    const send = obj => client.send(JSON.stringify(obj))
    switch (e?.type) {
      case 'session.created':
        cloud.send(JSON.stringify({type:'session.update', session:{
          output_modalities:['text','audio'], translation:{language:'zh'}
        }}))
        break
      case 'session.updated':
        clearTimeout(timer)
        ready = true
        send({type:'ready'})
        break
      case 'response.audio.delta':
        if (typeof e.delta === 'string') client.send(Buffer.from(e.delta, 'base64'))
        break
      case 'response.audio_transcript.delta':
        subtitle = (subtitle + (e.delta || '')).slice(-120)
        send({type:'caption', text:subtitle})
        break
      case 'response.audio_transcript.done':
        if (e.transcript) send({type:'caption', text:e.transcript.slice(-120)})
        subtitle = ''
        break
      case 'response.done':
        subtitle = ''
        if (e.response?.status === 'failed') end('翻译失败，请检查模型权限及额度')
        break
      case 'session.finished': end('会话已结束'); break
      case 'error': end('百炼返回错误，请核对模型权限、密钥及额度'); break
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const server = makeRelay(config(process.env))
    server.on('error', e => { console.error('启动失败', e.code); process.exitCode = 1 })
    server.listen(17652, '127.0.0.1', () => console.log('听译已就绪 · 127.0.0.1:17652 · Ctrl+C 退出'))
  } catch (e) { console.error(e.message); process.exitCode = 1 }
}
