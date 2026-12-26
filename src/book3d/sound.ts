const ADDRESSES = [
  new URL('./sounds/flip1.mp3', import.meta.url),
  new URL('./sounds/flip2.mp3', import.meta.url),
  new URL('./sounds/flip3.mp3', import.meta.url),
]
const VOLUME = 0.1

let audio: AudioContext | null = null
let recordings: Promise<AudioBuffer[]> | null = null
let lastPlayed = -1

async function loadRecording(address: URL) {
  const response = await fetch(address)
  if (!response.ok) throw new Error(`Page sound failed to load: ${response.status}`)
  return new OfflineAudioContext(1, 1, 44100).decodeAudioData(await response.arrayBuffer())
}

function loadRecordings() {
  if (!recordings) {
    recordings = Promise.all(ADDRESSES.map(loadRecording))
    recordings.catch(() => (recordings = null))
  }
  return recordings
}

export function preparePageSound() {
  loadRecordings().catch(() => undefined)
}

export async function playPageSound() {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
    const buffers = await loadRecordings()
    const others = buffers.map((_, index) => index).filter((index) => index !== lastPlayed)
    lastPlayed = others[Math.floor(Math.random() * others.length)]
    const source = audio.createBufferSource()
    source.buffer = buffers[lastPlayed]
    source.playbackRate.value = 0.94 + Math.random() * 0.12
    const gain = audio.createGain()
    gain.gain.value = VOLUME * (0.85 + Math.random() * 0.3)
    source.connect(gain).connect(audio.destination)
    source.start()
  } catch {
    return
  }
}
