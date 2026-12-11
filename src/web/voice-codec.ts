import { Application, createDecoder, createEncoder } from 'libopus-wasm'

export const sampleRate = 16000
export const samplesPerFrame = 960 // 60 milliseconds
export async function voiceEncoder() {
  const encoder = await createEncoder({
    sampleRate, channels: 1, application: Application.Voip,
    frameSize: samplesPerFrame, bitrate: 16000, vbr: false,
  })
  return {
    encode(frame: Float32Array) {
      let power = 0
      for (const sample of frame) power += sample * sample
      if (power < frame.length * 0.003 ** 2) return null
      return encoder.encodeFloat(frame)
    },
    free: () => encoder.free(),
  }
}
export const voiceDecoder = () => createDecoder({ sampleRate, channels: 1, maxFrameSize: samplesPerFrame })
