export type DeskId = 'walnut' | 'oak' | 'felt' | 'leather'
export type LightId = 'day' | 'lamp' | 'night'

export interface Book3dLook {
  desk: DeskId
  light: LightId
  tilt: number
  sound: boolean
}

export interface DeskStyle {
  name: string
  backdrop: string
  ink: string
  color: string
  tile: number
  turned: boolean
  bumps: number
  roughness: number
}

export const DESKS: Record<DeskId, DeskStyle> = {
  walnut: { name: 'Walnut', backdrop: '#1c120c', ink: '#eadfd2', color: '#563829', tile: 2.7, turned: true, bumps: 1, roughness: 1.05 },
  oak: { name: 'Oak', backdrop: '#33230f', ink: '#f3e8d6', color: '#a17e58', tile: 2.7, turned: true, bumps: 1, roughness: 0.95 },
  felt: { name: 'Green Felt', backdrop: '#0e2018', ink: '#dfeae3', color: '#205039', tile: 1.8, turned: false, bumps: 1.6, roughness: 1.15 },
  leather: { name: 'Leather', backdrop: '#200d0b', ink: '#f0dfdb', color: '#4f241a', tile: 2, turned: false, bumps: 0.8, roughness: 0.85 },
}

type Glow = [color: string, power: number]

export interface LightStyle {
  name: string
  key: string
  keyPower: number
  position: [number, number, number]
  angle: number
  softness: number
  walls: Glow
  ceiling: Glow
  window: Glow
  bulb: Glow
}

export const LIGHTS: Record<LightId, LightStyle> = {
  day: {
    name: 'Day',
    key: '#fff4e2',
    keyPower: 1.7,
    position: [-2.4, 1.8, 3.6],
    angle: 1.05,
    softness: 7,
    walls: ['#d6d3cd', 0.45],
    ceiling: ['#f5f3ee', 0.6],
    window: ['#f0f4ff', 7],
    bulb: ['#000000', 0],
  },
  lamp: {
    name: 'Lamp',
    key: '#ffeddb',
    keyPower: 2.5,
    position: [-1.5, 1.4, 2.8],
    angle: 0.8,
    softness: 6,
    walls: ['#8f857b', 0.4],
    ceiling: ['#cfc4b8', 0.5],
    window: ['#8fa4c8', 0.8],
    bulb: ['#ffe6cb', 14],
  },
  night: {
    name: 'Night',
    key: '#ffdcb8',
    keyPower: 2,
    position: [1.5, 1.2, 2.5],
    angle: 0.75,
    softness: 6,
    walls: ['#3a4357', 0.3],
    ceiling: ['#4d5a78', 0.35],
    window: ['#7f9bd6', 1.2],
    bulb: ['#ffd9b0', 8],
  },
}
