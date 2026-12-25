import { Pause, Play, SkipBack, SkipForward, X } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { useSettings } from '../store/settings'
import { voicesFor, type SpeechPlayer, type SpeechStatus } from './speech'

const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2]

function subscribeVoices(listener: () => void) {
  window.speechSynthesis?.addEventListener('voiceschanged', listener)
  return () => window.speechSynthesis?.removeEventListener('voiceschanged', listener)
}

export function SpeechBar({ player, status, language }: { player: SpeechPlayer; status: SpeechStatus; language?: string }) {
  const { speechRate, speechVoice, update } = useSettings()
  useSyncExternalStore(subscribeVoices, () => window.speechSynthesis?.getVoices().length ?? 0)
  const voices = voicesFor(language)

  const change = (changes: { speechRate?: number; speechVoice?: string | null }) => {
    update(changes)
    if (status === 'playing') void player.resume()
  }

  return (
    <div className="speech-bar" role="toolbar" aria-label="Read aloud" data-floating>
      <button className="icon-button" aria-label="Previous sentence" onClick={() => void player.skip(-1)}>
        <SkipBack />
      </button>
      <button
        className="icon-button"
        aria-label={status === 'playing' ? 'Pause' : 'Play'}
        onClick={() => (status === 'playing' ? player.pause() : void player.resume())}
      >
        {status === 'playing' ? <Pause /> : <Play />}
      </button>
      <button className="icon-button" aria-label="Next sentence" onClick={() => void player.skip(1)}>
        <SkipForward />
      </button>
      <select aria-label="Speed" value={speechRate} onChange={(event) => change({ speechRate: Number(event.target.value) })}>
        {RATES.map((rate) => (
          <option key={rate} value={rate}>
            {rate}×
          </option>
        ))}
      </select>
      <select aria-label="Voice" value={speechVoice ?? ''} onChange={(event) => change({ speechVoice: event.target.value || null })}>
        <option value="">Default voice</option>
        {voices.map((voice) => (
          <option key={voice.voiceURI} value={voice.voiceURI}>
            {voice.name}
          </option>
        ))}
      </select>
      <button className="icon-button" aria-label="Stop reading aloud" onClick={() => player.stop()}>
        <X />
      </button>
    </div>
  )
}
