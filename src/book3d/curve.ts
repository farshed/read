export const COLUMNS = 40
export const ROWS = 10
export const POINTS = (COLUMNS + 1) * (ROWS + 1)

const LAG = 0.35
const LIFT = 0.003

const clamp01 = (value: number) => Math.max(0, Math.min(1, value))
const smooth = (value: number) => value * value * (3 - 2 * value)
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount

export function restHeight(distance: number, stack: number): number {
  return stack * (1 - (1 - distance) ** 9) + 0.5 * distance * (1 - distance) ** 4
}

export function paperWave(distance: number, v: number): number {
  return 0.0035 * distance ** 2 * Math.sin(Math.PI * v) * Math.sin(v * 8 + distance * 3.5)
}

export function spineShade(distance: number): number {
  return 1 - 0.62 * Math.exp(-distance / 0.022) - 0.16 * Math.exp(-distance / 0.11)
}

export function turnAngle(distance: number, progress: number): number {
  return Math.PI * smooth(clamp01(progress * (1 + LAG) - LAG * (1 - distance)))
}

export interface SheetShape {
  width: number
  height: number
  base: number
  leftStack: number
  rightStack: number
  progress: number
  grip: number
}

export function writeSheet(positions: Float32Array, shape: SheetShape) {
  const { width, height, base, leftStack, rightStack, progress, grip } = shape
  const step = width / COLUMNS
  for (let row = 0; row <= ROWS; row++) {
    const v = row / ROWS
    const lifted = Math.sin(Math.PI * progress)
    const rowProgress = clamp01(progress + 0.07 * lifted * (v - 0.5) * grip)
    let x = 0
    let z = 0
    for (let column = 0; column <= COLUMNS; column++) {
      const distance = column / COLUMNS
      if (column > 0) {
        const middle = distance - 0.5 / COLUMNS
        const curl = 0.16 * lifted * (v - 0.5) * grip * middle ** 2
        const billow = 0.14 * lifted * Math.sin(Math.PI * 2 * middle) * (1 - 2 * progress)
        const angle = turnAngle(middle, clamp01(rowProgress + curl)) + billow
        x += Math.cos(angle) * step
        z += Math.sin(angle) * step
      }
      const index = (row * (COLUMNS + 1) + column) * 3
      const rest = mix(restHeight(distance, rightStack), restHeight(distance, leftStack), rowProgress)
      positions[index] = x
      positions[index + 1] = (v - 0.5) * height
      positions[index + 2] = base + Math.max(0, z) + rest + paperWave(distance, v) + LIFT
    }
  }
}

export function writeRestingPage(positions: Float32Array, side: 'left' | 'right', width: number, height: number, base: number, stack: number) {
  for (let row = 0; row <= ROWS; row++) {
    for (let column = 0; column <= COLUMNS; column++) {
      const u = column / COLUMNS
      const distance = side === 'right' ? u : 1 - u
      const index = (row * (COLUMNS + 1) + column) * 3
      positions[index] = (side === 'right' ? distance : -distance) * width
      positions[index + 1] = (row / ROWS - 0.5) * height
      positions[index + 2] = base + restHeight(distance, stack) + paperWave(distance, row / ROWS)
    }
  }
}

export function progressFromPointer(x: number, width: number): number {
  return Math.acos(Math.max(-1, Math.min(1, x / width))) / Math.PI
}
