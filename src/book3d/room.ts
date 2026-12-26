import { BackSide, BoxGeometry, Color, FrontSide, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, SphereGeometry, type BufferGeometry, type Side } from 'three'
import type { LightStyle } from './looks'

function glowing(geometry: BufferGeometry, [color, power]: [string, number], side: Side = FrontSide) {
  return new Mesh(geometry, new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side }))
}

export function buildRoom({ walls, ceiling, window, bulb, position }: LightStyle): Scene {
  const room = new Scene()
  const shell = glowing(new BoxGeometry(12, 12, 8), walls, BackSide)
  shell.position.z = 2

  const roof = glowing(new PlaneGeometry(12, 12), ceiling)
  roof.position.z = 5.9
  roof.rotation.x = Math.PI

  const lamp = glowing(new SphereGeometry(0.55, 24, 16), bulb)
  lamp.position.set(...position)

  room.add(shell, roof, lamp)
  for (const y of [-1.7, 1.7]) {
    for (const z of [1.6, 4]) {
      const pane = glowing(new PlaneGeometry(2.1, 3.1), window)
      pane.rotation.y = Math.PI / 2
      pane.position.set(-5.9, y + 1.5, z)
      room.add(pane)
    }
  }
  return room
}

export function clearRoom(room: Scene) {
  room.traverse((object) => {
    if (!(object instanceof Mesh)) return
    object.geometry.dispose()
    object.material.dispose()
  })
}
