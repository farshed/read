const WHEEL_THRESHOLD = 30
const WHEEL_IDLE = 120
const SWIPE_DISTANCE = 50

export class PageTurnInput {
  private distance = 0
  private locked = false
  private idleTimer = 0
  private lastSize = 0
  private turnedAt = 0
  private touch: { x: number; y: number } | null = null

  constructor(
    private readonly rtl: boolean,
    private readonly turn: (direction: 1 | -1) => void,
    private readonly enabled: () => boolean = () => true,
  ) {}

  attach(target: Document | HTMLElement) {
    this.attachWheel(target)
    const source = target as HTMLElement
    source.addEventListener('touchstart', (event) => this.onTouchStart(event), { passive: true })
    source.addEventListener('touchend', (event) => this.onTouchEnd(event), { passive: true })
  }

  attachWheel(target: Document | HTMLElement) {
    const source = target as HTMLElement
    source.addEventListener('wheel', (event) => this.onWheel(event), { passive: false })
  }

  private onWheel(event: WheelEvent) {
    if (event.ctrlKey || !this.enabled()) return
    event.preventDefault()
    const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY)
    const delta = horizontal ? event.deltaX * (this.rtl ? -1 : 1) : event.deltaY
    const size = Math.abs(delta)

    window.clearTimeout(this.idleTimer)
    this.idleTimer = window.setTimeout(() => {
      this.locked = false
      this.distance = 0
      this.lastSize = 0
    }, WHEEL_IDLE)

    const newPush = this.locked && size > this.lastSize * 1.8 && size > 12 && event.timeStamp - this.turnedAt > 350
    if (newPush) {
      this.locked = false
      this.distance = 0
    }
    this.lastSize = size
    if (this.locked) return
    this.distance += delta
    if (Math.abs(this.distance) < WHEEL_THRESHOLD) return
    this.locked = true
    this.turnedAt = event.timeStamp
    this.turn(this.distance > 0 ? 1 : -1)
    this.distance = 0
  }

  private onTouchStart(event: TouchEvent) {
    const touch = event.touches.length === 1 ? event.touches[0] : null
    this.touch = touch && { x: touch.clientX, y: touch.clientY }
  }

  private onTouchEnd(event: TouchEvent) {
    const start = this.touch
    this.touch = null
    if (!this.enabled()) return
    const end = event.changedTouches[0]
    if (!start || !end) return
    const doc = (event.target as Node).ownerDocument ?? document
    if (doc.getSelection()?.isCollapsed === false) return
    const x = end.clientX - start.x
    const y = end.clientY - start.y
    if (Math.abs(x) < SWIPE_DISTANCE || Math.abs(x) < Math.abs(y) * 1.5) return
    this.turn(x < 0 !== this.rtl ? 1 : -1)
  }
}
