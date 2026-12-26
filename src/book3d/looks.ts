export type DeskId = 'walnut' | 'oak' | 'felt' | 'leather'
export type LightId = 'day' | 'lamp' | 'night'

export interface Book3dLook {
  desk: DeskId
  light: LightId
  tilt: number
  sound: boolean
}

export const DESKS: Record<DeskId, { name: string; backdrop: string; ink: string }> = {
  walnut: { name: 'Walnut', backdrop: '#1c120c', ink: '#eadfd2' },
  oak: { name: 'Oak', backdrop: '#33230f', ink: '#f3e8d6' },
  felt: { name: 'Green Felt', backdrop: '#0e2018', ink: '#dfeae3' },
  leather: { name: 'Leather', backdrop: '#200d0b', ink: '#f0dfdb' },
}

export const LIGHTS: Record<LightId, {
  name: string
  ambient: string
  ambientPower: number
  key: string
  keyPower: number
  position: [number, number, number]
  angle: number
}> = {
  day: { name: 'Day', ambient: '#e9eefb', ambientPower: 1.75, key: '#fff8ec', keyPower: 1.55, position: [-2.2, 1.6, 3.6], angle: 1.05 },
  lamp: { name: 'Lamp', ambient: '#cfc6bc', ambientPower: 1.15, key: '#ffe3ba', keyPower: 2.35, position: [-1.5, 1.4, 2.8], angle: 0.8 },
  night: { name: 'Night', ambient: '#93a3c6', ambientPower: 0.75, key: '#ffcf96', keyPower: 1.6, position: [1.5, 1.2, 2.5], angle: 0.75 },
}
