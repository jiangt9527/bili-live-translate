import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
test('packetizer buffers 100 ms, clips, ignores idle, discards partial frame on seek', () => {
  let node
  const frames = []
  vm.runInNewContext(readFileSync('extension/pcm.js','utf8'),{
    AudioWorkletProcessor:class { port = {postMessage:b => frames.push(new Int16Array(b))} },
    registerProcessor(name,C) { node = new C() }
  })
  const write = (n, v) => node.process([[new Float32Array(n).fill(v)]])
  write(3200,1)
  node.port.onmessage({data:true})
  write(500,.5)
  node.port.onmessage({data:false})
  node.port.onmessage({data:true})
  write(1599,-2)
  assert.equal(frames.length,0)
  write(128,2)
  assert.equal(frames[0].byteLength,3200)
  assert.equal(frames[0][0],-32768)
  assert.equal(frames[0][1599],32767)
  write(1473,0)
  assert.equal(frames[1][127],0)
})
