import { useEffect } from 'react'
import { useLibrary } from '../store/library'

const IDLE_LIMIT = 180_000
const SAVE_EVERY = 20

let lastActivity = 0

export function noteReadingActivity() {
  lastActivity = Date.now()
}

export function useReadingTimer() {
  useEffect(() => {
    noteReadingActivity()
    let seconds = 0
    const save = () => {
      if (!seconds) return
      void useLibrary.getState().addReadingTime(seconds)
      seconds = 0
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - lastActivity < IDLE_LIMIT) seconds++
      if (seconds >= SAVE_EVERY) save()
    }, 1000)
    document.addEventListener('visibilitychange', save)
    window.addEventListener('pagehide', save)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', save)
      window.removeEventListener('pagehide', save)
      save()
    }
  }, [])
}
