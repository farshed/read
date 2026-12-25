import { useLayoutEffect, useRef, type ReactNode } from 'react'

const GAP = 10
const EDGE = 8

export function FloatingCard({ rect, className = '', label, children }: {
  rect: DOMRect
  className?: string
  label: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const card = ref.current!
    const place = () => {
      const { offsetWidth, offsetHeight } = card
      const left = rect.left + rect.width / 2 - offsetWidth / 2
      const above = rect.top - offsetHeight - GAP
      const below = rect.bottom + GAP
      const fitsAbove = above >= EDGE
      const top = fitsAbove ? above : Math.min(below, window.innerHeight - offsetHeight - EDGE)
      card.style.left = `${Math.max(EDGE, Math.min(left, window.innerWidth - offsetWidth - EDGE))}px`
      card.style.top = `${Math.max(EDGE, top)}px`
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(card)
    return () => observer.disconnect()
  }, [rect])

  return (
    <div ref={ref} className={`floating ${className}`} role="dialog" aria-label={label} data-floating>
      {children}
    </div>
  )
}
