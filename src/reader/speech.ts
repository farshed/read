import type { ReaderEngine } from '../engine/engine'
import type { TextSpan } from '../epub/text'

export type SpeechStatus = 'stopped' | 'playing' | 'paused'

export function voicesFor(language: string | undefined): SpeechSynthesisVoice[] {
  const voices = window.speechSynthesis?.getVoices() ?? []
  const prefix = (language ?? navigator.language).slice(0, 2).toLowerCase()
  const matching = voices.filter((voice) => voice.lang.toLowerCase().startsWith(prefix))
  return matching.length ? matching : voices
}

export class SpeechPlayer {
  private run = 0
  private section = 0
  private index = 0
  private sentences: TextSpan[] = []
  private text = ''
  private active = false

  constructor(
    private readonly engine: ReaderEngine,
    private readonly options: () => { rate: number; voice: string | null },
    private readonly onStatus: (status: SpeechStatus) => void,
  ) {}

  async start(section: number, offset: number) {
    const run = this.begin()
    await this.loadSection(section)
    if (run !== this.run) return
    const found = this.sentences.findIndex((sentence) => sentence.end > offset)
    this.index = found < 0 ? this.sentences.length : found
    await this.speak(run)
  }

  pause() {
    if (!this.active) return
    this.run++
    window.speechSynthesis.cancel()
    this.onStatus('paused')
  }

  async resume() {
    if (this.active) await this.speak(this.begin())
  }

  async skip(step: 1 | -1) {
    if (!this.active) return
    const run = this.begin()
    this.index = Math.max(0, this.index + step)
    await this.speak(run)
  }

  stop() {
    this.run++
    this.active = false
    window.speechSynthesis?.cancel()
    this.engine.setMark('speech', null)
    this.onStatus('stopped')
  }

  private begin() {
    window.speechSynthesis.cancel()
    this.active = true
    this.onStatus('playing')
    return ++this.run
  }

  private async loadSection(section: number) {
    const [{ text }, sentences] = await Promise.all([
      this.engine.book.sectionText(section),
      this.engine.book.sentences(section),
    ])
    this.section = section
    this.text = text
    this.sentences = sentences
  }

  private async speak(run: number) {
    while (this.index >= this.sentences.length) {
      if (this.section + 1 >= this.engine.book.sectionCount) return this.stop()
      await this.loadSection(this.section + 1)
      if (run !== this.run) return
      this.index = 0
    }
    const sentence = this.sentences[this.index]
    this.engine.setMark('speech', { section: this.section, ...sentence })
    const { location } = this.engine
    const visible = location?.section === this.section && sentence.start >= location.start && sentence.start < location.end
    if (!visible) await this.engine.goTo({ section: this.section, offset: sentence.start })
    if (run !== this.run) return

    const { rate, voice } = this.options()
    const utterance = new SpeechSynthesisUtterance(this.text.slice(sentence.start, sentence.end).replace(/\s+/g, ' '))
    utterance.rate = rate
    utterance.lang = this.engine.book.info.language ?? ''
    const chosen = window.speechSynthesis.getVoices().find((item) => item.voiceURI === voice)
    if (chosen) utterance.voice = chosen
    utterance.onend = () => {
      if (run !== this.run) return
      this.index++
      void this.speak(run)
    }
    utterance.onerror = () => {
      if (run === this.run) this.stop()
    }
    window.speechSynthesis.speak(utterance)
  }
}
