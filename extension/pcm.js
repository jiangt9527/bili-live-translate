// The capture context resamples to 16 kHz and downmixes to mono.
class Packetizer extends AudioWorkletProcessor {
  constructor() {
    super()
    this.count = 0
    this.frame = new Int16Array(1600)
    this.enabled = false
    this.port.onmessage = ({data}) => { this.enabled = data; this.count = 0 }
  }
  process(inputs) {
    const input = inputs[0][0]
    if (!this.enabled || !input) return true
    for (let i = 0; i < input.length; i++) {
      const sample = Math.max(-1, Math.min(1,input[i]))
      this.frame[this.count++] = Math.round(sample * (sample < 0 ? 32768 : 32767))
      if (this.count === this.frame.length) {
        this.port.postMessage(this.frame.buffer, [this.frame.buffer])
        this.frame = new Int16Array(1600)
        this.count = 0
      }
    }
    return true
  }
}
registerProcessor('packetizer',Packetizer)
