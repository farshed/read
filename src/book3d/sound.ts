let audio: AudioContext | null = null

export function playPageSound() {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
    const length = 0.42
    const buffer = audio.createBuffer(1, Math.round(audio.sampleRate * length), audio.sampleRate)
    const samples = buffer.getChannelData(0)
    for (let index = 0; index < samples.length; index++) {
      const time = index / samples.length
      const swell = Math.sin(Math.PI * Math.min(1, time * 1.15)) ** 2
      samples[index] = (Math.random() * 2 - 1) * swell
    }
    const source = audio.createBufferSource()
    source.buffer = buffer
    const filter = audio.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 0.7
    filter.frequency.setValueAtTime(1400, audio.currentTime)
    filter.frequency.linearRampToValueAtTime(3600, audio.currentTime + length)
    const gain = audio.createGain()
    gain.gain.value = 0.09
    source.connect(filter).connect(gain).connect(audio.destination)
    source.start()
  } catch {
    audio = null
  }
}
