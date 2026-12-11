import test from 'node:test'
import assert from 'node:assert/strict'
import { voiceEncoder, voiceDecoder, samplesPerFrame, sampleRate } from '../../src/web/voice-codec.ts'

test('speech frames fit the wire budget, decode and skip silent input', async () => {
  const encoder = await voiceEncoder(), decoder = await voiceDecoder()
  try {
    assert.equal(encoder.encode(new Float32Array(samplesPerFrame)), null)
    const input = Float32Array.from({ length: samplesPerFrame }, (_, i) =>
      0.5 * Math.sin(2 * Math.PI * 440 * i / sampleRate))
    for (let i = 0; i < 10; i++) {
      const packet = encoder.encode(input)
      assert.ok(packet)
      // Allow 100 bytes for the masked WebSocket frame, TLS, TCP and IP.
      assert.ok((packet.length + 100) * 8 * sampleRate / samplesPerFrame <= 32000)
      const sound = decoder.decodeFloat(packet)
      assert.equal(sound.length, samplesPerFrame)
      assert.ok(sound.some((v) => Math.abs(v) > 0.1))
    }
    assert.equal(encoder.encode(input.map((v) => v * 0.0001)), null)
  } finally {
    encoder.free()
    decoder.free()
  }
})
