import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import WebSocket, {WebSocketServer} from 'ws'
import {config, origin, makeRelay} from '../relay.js'

test('validates workspace and regional endpoint', () => {
  const env = {DASHSCOPE_API_KEY:'fake-key', DASHSCOPE_WORKSPACE_ID:'ws-test'}
  assert.match(config(env).url, /^wss:\/\/ws-test\.cn-beijing\.maas\.aliyuncs\.com\/api-ws\/v1\/realtime\?model=qwen3\.8-livetranslate-flash-realtime$/)
  assert.throws(() => config({...env,DASHSCOPE_WORKSPACE_ID:'evil.example/a'}))
  assert.throws(() => config({...env,DASHSCOPE_REGION:'invalid'}))
  assert.throws(() => config({...env,DASHSCOPE_API_KEY:''}))
})
async function setup(t) {
  const cloud = new WebSocketServer({port:0,host:'127.0.0.1'})
  await once(cloud,'listening')
  const relay = makeRelay({url:'ws://127.0.0.1:' + cloud.address().port,key:'test-only'})
  relay.listen(0,'127.0.0.1')
  await once(relay,'listening')
  const connect = (source = origin) => new WebSocket('ws://127.0.0.1:' + relay.address().port + '/translate', {origin:source})
  t.after(() => {
    for (const c of cloud.clients) c.terminate()
    cloud.close()
    relay.close()
  })
  return {cloud, connect}
}
test('blocks web pages and concurrent clients', {timeout:3000}, async t => {
  const {cloud,connect} = await setup(t)
  const refused = async source => {
    const [e] = await once(connect(source),'error')
    assert.match(e.message,/403/)
  }
  await refused('https://www.bilibili.com')
  assert.equal(cloud.clients.size,0)
  const client = connect()
  await once(client,'open')
  await refused(origin)
  client.close()
})
test('streams PCM and captions in both directions, cancels on stop', {timeout:3000},async t => {
  const {cloud,connect} = await setup(t)
  const client = connect()
  const [up,req] = await once(cloud,'connection')
  assert.equal(req.headers.authorization,'Bearer test-only')
  const emit = event => up.send(JSON.stringify(event))
  const read = async socket => JSON.parse((await once(socket,'message'))[0])
  emit({type:'session.created'})
  assert.deepEqual(await read(up), {type:'session.update',session:{translation:{language:'zh'},output_modalities:['text','audio']}})
  emit({type:'session.updated'})
  assert.deepEqual(await read(client),{type:'ready'})
  const pcm = Buffer.alloc(3200,12)
  client.send(pcm)
  assert.deepEqual(await read(up),{type:'input_audio_buffer.append',audio:pcm.toString('base64')})
  for (const [delta, text] of [['你','你'],['好','你好']]) {
    emit({type:'response.audio_transcript.delta',delta})
    assert.deepEqual(await read(client),{type:'caption',text})
  }
  emit({type:'response.audio.delta',delta:pcm.toString('base64')})
  const [audio,binary] = await once(client,'message')
  assert.ok(binary)
  assert.deepEqual(audio,pcm)
  client.close()
  await once(up,'close')
})
test('does not forward provider error details', {timeout:3000}, async t => {
  const {cloud,connect} = await setup(t)
  const client = connect()
  const [up] = await once(cloud,'connection')
  up.send(JSON.stringify({type:'error',error:{message:'sensitive'}}))
  const [code,reason] = await once(client,'close')
  assert.equal(code,4001)
  assert.doesNotMatch(reason.toString(),/sensitive/)
})
