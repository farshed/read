import {
  AmbientLight, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, FrontSide, Group, Mesh,
  MeshStandardMaterial, MirroredRepeatWrapping, PerspectiveCamera, PlaneGeometry, Raycaster, RepeatWrapping, SRGBColorSpace, Scene,
  SpotLight, Vector2, Vector3, WebGLRenderer, type Side,
} from 'three'
import { COLUMNS, POINTS, ROWS, progressFromPointer, restHeight, writeRestingPage, writeSheet } from './curve'
import { DESKS, LIGHTS, type Book3dLook, type DeskId } from './looks'
import { Unsupported3dError } from './raster'
import { deskTexture, endpaperTexture, pageEdgeTexture } from './textures'

const PAGE_HEIGHT = 1.4
const BOARD = 0.022
const BOARD_EDGE = 0.035
const FIELD_OF_VIEW = 30
const TURN_TIME = 0.72
const OPEN_TIME = 1.1
const MIN_STACK = 0.006

export interface PagePair {
  left: HTMLCanvasElement | null
  right: HTMLCanvasElement | null
  progress: number
}

export interface PageHit {
  side: 'left' | 'right'
  u: number
  v: number
}

type PageMesh = Mesh<BufferGeometry, MeshStandardMaterial>

interface Turn {
  toLeft: boolean
  next: PagePair
  progress: number
  from: number
  to: number
  elapsed: number
  duration: number
  dragging: boolean
  grip: number
  onEnd: (completed: boolean) => void
}

const ease = (value: number) => (value < 0.5 ? 4 * value ** 3 : 1 - (-2 * value + 2) ** 3 / 2)
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount

function pageGeometry(mirrored = false) {
  const geometry = new BufferGeometry()
  const uv = new Float32Array(POINTS * 2)
  const index: number[] = []
  for (let row = 0; row <= ROWS; row++) {
    for (let column = 0; column <= COLUMNS; column++) {
      const point = row * (COLUMNS + 1) + column
      uv[point * 2] = mirrored ? 1 - column / COLUMNS : column / COLUMNS
      uv[point * 2 + 1] = row / ROWS
      if (row === ROWS || column === COLUMNS) continue
      const above = point + COLUMNS + 1
      index.push(point, point + 1, above + 1, point, above + 1, above)
    }
  }
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(POINTS * 3), 3))
  geometry.setAttribute('uv', new BufferAttribute(uv, 2))
  geometry.setIndex(index)
  return geometry
}

const WALL_POINTS = (COLUMNS + 1) * 4 + 4

function wallGeometry() {
  const geometry = new BufferGeometry()
  const index: number[] = []
  for (let strip = 0; strip < 2; strip++) {
    for (let column = 0; column < COLUMNS; column++) {
      const point = strip * (COLUMNS + 1) * 2 + column * 2
      index.push(point, point + 2, point + 3, point, point + 3, point + 1)
    }
  }
  const outer = (COLUMNS + 1) * 4
  index.push(outer, outer + 2, outer + 3, outer, outer + 3, outer + 1)
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(WALL_POINTS * 3), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(WALL_POINTS * 2), 2))
  geometry.setIndex(index)
  return geometry
}

export class BookScene {
  readonly canvas: HTMLCanvasElement
  single = false
  focus: 'left' | 'right' = 'right'
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.05, 40)
  private readonly raycaster = new Raycaster()
  private readonly ambient = new AmbientLight()
  private readonly lamp = new SpotLight()
  private readonly desk: Mesh<PlaneGeometry, MeshStandardMaterial>
  private readonly leftHalf = new Group()
  private readonly leftPage: PageMesh
  private readonly rightPage: PageMesh
  private readonly leftWalls: PageMesh
  private readonly rightWalls: PageMesh
  private readonly sheet = new Group()
  private readonly sheetFront: PageMesh
  private readonly sheetBack: PageMesh
  private readonly ribbon: PageMesh
  private readonly frontCover: Mesh<PlaneGeometry, MeshStandardMaterial>
  private readonly endpaper: CanvasTexture
  private readonly textures = new Map<HTMLCanvasElement, CanvasTexture>()
  private readonly pageWidth: number
  private readonly bulk: number
  private readonly pivotHeight: number
  private deskId: DeskId | null = null
  private tilt = 18
  private shown: PagePair = { left: null, right: null, progress: 0 }
  private turn: Turn | null = null
  private opening = -1
  private frame = 0
  private lastTime = 0
  private zoomLevel = 1
  private readonly pan = new Vector2()
  private readonly focusPoint = new Vector2()

  constructor(
    private readonly host: HTMLElement,
    aspect: number,
    bulk: number,
    tint: string,
  ) {
    try {
      this.renderer = new WebGLRenderer({ antialias: true })
    } catch {
      throw new Unsupported3dError()
    }
    this.canvas = this.renderer.domElement
    this.canvas.className = 'book-canvas'
    this.renderer.shadowMap.enabled = true
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
    this.pageWidth = PAGE_HEIGHT * aspect
    this.bulk = 0.035 + 0.125 * bulk
    this.pivotHeight = BOARD + this.bulk / 2

    this.desk = new Mesh(new PlaneGeometry(14, 14), new MeshStandardMaterial({ roughness: 0.75 }))
    this.desk.receiveShadow = true

    this.endpaper = this.makeTexture(endpaperTexture(tint, 600, 600 / aspect))
    const edges = this.makeTexture(pageEdgeTexture())
    edges.wrapS = edges.wrapT = RepeatWrapping
    const wallMaterial = new MeshStandardMaterial({ map: edges, roughness: 0.95, side: DoubleSide })
    this.leftWalls = new Mesh(wallGeometry(), wallMaterial)
    this.rightWalls = new Mesh(wallGeometry(), wallMaterial)
    this.leftPage = new Mesh(pageGeometry(), this.paper())
    this.rightPage = new Mesh(pageGeometry(), this.paper())
    this.sheetFront = new Mesh(pageGeometry(), this.paper())
    this.sheetBack = new Mesh(pageGeometry(true), this.paper(BackSide))
    this.sheetBack.geometry.setAttribute('position', this.sheetFront.geometry.getAttribute('position'))
    this.sheet.add(this.sheetFront, this.sheetBack)
    this.sheet.visible = false

    const cloth = new MeshStandardMaterial({ color: new Color(tint), roughness: 0.85 })
    const boardWidth = this.pageWidth + BOARD_EDGE
    const boardShape = new BoxGeometry(boardWidth, PAGE_HEIGHT + BOARD_EDGE * 2, BOARD)
    const leftBoard = new Mesh(boardShape, cloth)
    leftBoard.position.set(-boardWidth / 2, 0, BOARD / 2)
    const rightBoard = new Mesh(boardShape, cloth)
    rightBoard.position.set(boardWidth / 2, 0, BOARD / 2)
    this.frontCover = new Mesh(new PlaneGeometry(boardWidth, PAGE_HEIGHT + BOARD_EDGE * 2), new MeshStandardMaterial({ roughness: 0.6 }))
    this.frontCover.rotation.y = Math.PI
    this.frontCover.position.set(-boardWidth / 2, 0, -0.001)
    this.frontCover.visible = false

    this.ribbon = new Mesh(this.ribbonGeometry(), new MeshStandardMaterial({ color: '#a8202b', roughness: 0.5, side: DoubleSide }))
    this.ribbon.visible = false

    for (const mesh of [leftBoard, rightBoard, this.leftWalls, this.rightWalls, this.sheetFront, this.ribbon]) mesh.castShadow = true
    for (const mesh of [leftBoard, rightBoard, this.leftWalls, this.rightWalls, this.leftPage, this.rightPage, this.sheetFront, this.sheetBack, this.ribbon]) {
      mesh.receiveShadow = true
      mesh.frustumCulled = false
    }

    const leftContents = new Group()
    leftContents.position.z = -this.pivotHeight
    leftContents.add(leftBoard, this.frontCover, this.leftWalls, this.leftPage)
    this.leftHalf.position.z = this.pivotHeight
    this.leftHalf.add(leftContents)

    this.lamp.castShadow = true
    this.lamp.decay = 0
    this.lamp.penumbra = 1
    this.lamp.shadow.mapSize.set(2048, 2048)
    this.lamp.shadow.camera.near = 0.5
    this.lamp.shadow.camera.far = 9
    this.lamp.shadow.normalBias = 0.012
    this.lamp.shadow.bias = -0.0004
    this.lamp.shadow.radius = 5
    this.scene.add(this.desk, this.leftHalf, rightBoard, this.rightWalls, this.rightPage, this.sheet, this.ribbon, this.ambient, this.lamp, this.lamp.target)

    host.append(this.canvas)
    this.resize()
  }

  private paper(side: Side = FrontSide) {
    return new MeshStandardMaterial({ map: this.endpaper, roughness: 0.92, side })
  }

  private makeTexture(canvas: HTMLCanvasElement) {
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
    return texture
  }

  private textureOf(canvas: HTMLCanvasElement | null) {
    if (!canvas) return this.endpaper
    let texture = this.textures.get(canvas)
    if (!texture) {
      texture = this.makeTexture(canvas)
      this.textures.set(canvas, texture)
    }
    return texture
  }

  private ribbonGeometry() {
    const geometry = new PlaneGeometry(0.035, PAGE_HEIGHT + 0.24, 1, 30)
    geometry.translate(0, -0.12, 0)
    return geometry
  }

  private placeRibbon(stack: number) {
    const positions = this.ribbon.geometry.getAttribute('position')
    const center = 0.05
    const top = BOARD + restHeight(center / this.pageWidth, stack) + 0.006
    for (let index = 0; index < positions.count; index++) {
      const y = positions.getY(index)
      const past = Math.max(0, -PAGE_HEIGHT / 2 - y)
      const across = index % 2 ? 0.0175 : -0.0175
      positions.setX(index, center + across + past * past * 1.6)
      positions.setZ(index, mix(top, 0.006, Math.min(1, past / 0.13) ** 2))
    }
    positions.needsUpdate = true
    this.ribbon.geometry.computeVertexNormals()
  }

  setCover(canvas: HTMLCanvasElement) {
    this.frontCover.material.map = this.textureOf(canvas)
    this.frontCover.material.needsUpdate = true
    this.frontCover.visible = true
    this.invalidate()
  }

  setLook({ desk, light, tilt }: Book3dLook) {
    if (desk !== this.deskId) {
      this.deskId = desk
      this.desk.material.map?.dispose()
      const texture = this.makeTexture(deskTexture(desk))
      texture.wrapS = texture.wrapT = MirroredRepeatWrapping
      texture.repeat.setScalar(desk === 'walnut' || desk === 'oak' ? 4 : 9)
      this.desk.material.map = texture
      this.desk.material.needsUpdate = true
      this.scene.background = new Color(DESKS[desk].backdrop)
    }
    const { ambient, ambientPower, key, keyPower, position, angle } = LIGHTS[light]
    this.ambient.color.set(ambient)
    this.ambient.intensity = ambientPower
    this.lamp.color.set(key)
    this.lamp.intensity = keyPower
    this.lamp.position.set(...position)
    this.lamp.angle = angle
    this.tilt = tilt
    this.invalidate()
  }

  setBookmarked(bookmarked: boolean) {
    this.ribbon.visible = bookmarked
    this.invalidate()
  }

  show(pages: PagePair) {
    this.finishTurn()
    this.shown = pages
    this.leftPage.material.map = this.textureOf(pages.left)
    this.rightPage.material.map = this.textureOf(pages.right)
    this.writeStacks(pages.progress)
    this.invalidate()
  }

  playOpening() {
    this.opening = 0
    this.leftHalf.rotation.y = Math.PI
    this.invalidate()
  }

  private finishOpening() {
    if (this.opening < 0) return
    this.opening = -1
    this.leftHalf.rotation.y = 0
  }

  private stacks(progress: number) {
    const left = Math.max(MIN_STACK, this.bulk * progress)
    return { left, right: Math.max(MIN_STACK, this.bulk - left) }
  }

  private writeStacks(progress: number) {
    const { left, right } = this.stacks(progress)
    this.writeHalf('left', this.leftPage, this.leftWalls, left)
    this.writeHalf('right', this.rightPage, this.rightWalls, right)
    this.placeRibbon(right)
  }

  private writeHalf(side: 'left' | 'right', page: PageMesh, walls: PageMesh, stack: number) {
    const surface = page.geometry.getAttribute('position')
    writeRestingPage(surface.array as Float32Array, side, this.pageWidth, PAGE_HEIGHT, BOARD, stack)
    surface.needsUpdate = true
    page.geometry.computeVertexNormals()
    page.geometry.computeBoundingSphere()

    const direction = side === 'left' ? -1 : 1
    const positions = walls.geometry.getAttribute('position')
    const uv = walls.geometry.getAttribute('uv')
    let point = 0
    const put = (x: number, y: number, height: number, along: number) => {
      for (const z of [0, height]) {
        positions.setXYZ(point, x, y, BOARD + z)
        uv.setXY(point, along, z * 7)
        point++
      }
    }
    for (const y of [-PAGE_HEIGHT / 2, PAGE_HEIGHT / 2]) {
      for (let column = 0; column <= COLUMNS; column++) {
        const distance = column / COLUMNS
        put(direction * distance * this.pageWidth, y, restHeight(distance, stack) - 0.0005, distance * 6)
      }
    }
    for (const y of [-PAGE_HEIGHT / 2, PAGE_HEIGHT / 2]) put(direction * this.pageWidth, y, stack - 0.0005, y * 6)
    positions.needsUpdate = true
    uv.needsUpdate = true
    walls.geometry.computeVertexNormals()
  }

  get turning() {
    return this.turn !== null
  }

  startTurn(toLeft: boolean, next: PagePair, options: { drag?: { grip: number }; onEnd: (completed: boolean) => void }) {
    this.finishTurn()
    this.finishOpening()
    const start = toLeft ? 0 : 1
    this.turn = {
      toLeft,
      next,
      progress: start,
      from: start,
      to: 1 - start,
      elapsed: 0,
      duration: TURN_TIME,
      dragging: options.drag !== undefined,
      grip: options.drag?.grip ?? -0.6,
      onEnd: options.onEnd,
    }
    this.sheetFront.material.map = this.textureOf(toLeft ? this.shown.right : next.right)
    this.sheetBack.material.map = this.textureOf(toLeft ? next.left : this.shown.left)
    if (toLeft) this.rightPage.material.map = this.textureOf(next.right)
    else this.leftPage.material.map = this.textureOf(next.left)
    this.sheet.visible = true
    this.writeTurn()
    this.invalidate()
  }

  dragTurn(clientX: number, clientY: number) {
    if (!this.turn?.dragging) return
    const point = this.pointAbove(clientX, clientY)
    if (point) this.turn.progress = progressFromPointer(point.x, this.pageWidth)
    this.writeTurn()
    this.invalidate()
  }

  releaseTurn(speed: number) {
    const { turn } = this
    if (!turn?.dragging) return
    const moved = turn.toLeft ? turn.progress : 1 - turn.progress
    const push = turn.toLeft ? -speed : speed
    const complete = push > 0.4 || (push > -0.4 && moved > 0.4)
    turn.dragging = false
    turn.from = turn.progress
    turn.to = complete === turn.toLeft ? 1 : 0
    turn.elapsed = 0
    turn.duration = Math.max(0.18, TURN_TIME * Math.abs(turn.to - turn.from))
    this.invalidate()
  }

  finishTurn() {
    const { turn } = this
    if (!turn) return
    if (turn.dragging) turn.to = turn.toLeft ? 0 : 1
    const completed = turn.to === (turn.toLeft ? 1 : 0)
    this.turn = null
    this.sheet.visible = false
    if (completed) this.shown = turn.next
    this.leftPage.material.map = this.textureOf(this.shown.left)
    this.rightPage.material.map = this.textureOf(this.shown.right)
    this.writeStacks(this.shown.progress)
    turn.onEnd(completed)
  }

  private writeTurn() {
    const { turn } = this
    if (!turn) return
    const done = turn.toLeft ? turn.progress : 1 - turn.progress
    const progress = mix(this.shown.progress, turn.next.progress, done)
    this.writeStacks(progress)
    const { left, right } = this.stacks(progress)
    const positions = this.sheetFront.geometry.getAttribute('position')
    writeSheet(positions.array as Float32Array, {
      width: this.pageWidth,
      height: PAGE_HEIGHT,
      base: BOARD,
      leftStack: left,
      rightStack: right,
      progress: turn.progress,
      grip: turn.grip,
    })
    positions.needsUpdate = true
    this.sheetFront.geometry.computeVertexNormals()
    this.sheetBack.geometry.setAttribute('normal', this.sheetFront.geometry.getAttribute('normal'))
  }

  refresh(canvas: HTMLCanvasElement) {
    const texture = this.textures.get(canvas)
    if (texture) texture.needsUpdate = true
    this.invalidate()
  }

  release(canvas: HTMLCanvasElement) {
    this.textures.get(canvas)?.dispose()
    this.textures.delete(canvas)
  }

  get zoomed() {
    return this.zoomLevel > 1
  }

  zoomTo(level: number, client?: { x: number; y: number }) {
    const before = client && this.pointAbove(client.x, client.y)
    this.zoomLevel = Math.max(1, Math.min(4, level))
    if (this.zoomLevel === 1) this.pan.set(0, 0)
    this.placeCamera()
    const after = client && this.zoomLevel > 1 ? this.pointAbove(client.x, client.y) : null
    if (before && after) this.panBy(before.x - after.x, before.y - after.y)
    this.invalidate()
  }

  zoomBy(factor: number, client?: { x: number; y: number }) {
    this.zoomTo(this.zoomLevel * factor, client)
  }

  private panBy(x: number, y: number) {
    this.pan.x = Math.max(-this.pageWidth, Math.min(this.pageWidth, this.pan.x + x))
    this.pan.y = Math.max(-PAGE_HEIGHT / 2, Math.min(PAGE_HEIGHT / 2, this.pan.y + y))
    this.invalidate()
  }

  panByPixels(x: number, y: number) {
    const perPixel = (2 * this.camera.position.distanceTo(this.lookAt()) * Math.tan((FIELD_OF_VIEW * Math.PI) / 360)) / this.host.clientHeight
    this.panBy(x * perPixel, -y * perPixel)
  }

  setFocus(focus: 'left' | 'right') {
    this.focus = focus
    this.invalidate()
  }

  private lookAt() {
    return new Vector3(this.focusPoint.x + this.pan.x, this.focusPoint.y + this.pan.y, 0.08)
  }

  private placeCamera() {
    const tangent = Math.tan((FIELD_OF_VIEW * Math.PI) / 360)
    const halfHeight = PAGE_HEIGHT / 2 + 0.13
    const halfWidth = this.single ? this.pageWidth / 2 + 0.06 : this.pageWidth + 0.1
    const distance = (Math.max(halfHeight / tangent, halfWidth / (tangent * this.camera.aspect)) * 1.06) / this.zoomLevel
    const angle = (this.tilt * Math.PI) / 180
    const target = this.lookAt()
    this.camera.position.set(target.x, target.y - Math.sin(angle) * distance, target.z + Math.cos(angle) * distance)
    this.camera.up.set(0, 1, 0)
    this.camera.lookAt(target)
    this.camera.updateMatrixWorld()
  }

  private toNdc(clientX: number, clientY: number) {
    const bounds = this.canvas.getBoundingClientRect()
    return new Vector2(((clientX - bounds.left) / bounds.width) * 2 - 1, 1 - ((clientY - bounds.top) / bounds.height) * 2)
  }

  private pointAbove(clientX: number, clientY: number): Vector3 | null {
    this.raycaster.setFromCamera(this.toNdc(clientX, clientY), this.camera)
    const { origin, direction } = this.raycaster.ray
    if (direction.z >= 0) return null
    return origin.clone().addScaledVector(direction, (BOARD + this.bulk / 2 - origin.z) / direction.z)
  }

  pick(clientX: number, clientY: number): PageHit | null {
    this.scene.updateMatrixWorld()
    this.raycaster.setFromCamera(this.toNdc(clientX, clientY), this.camera)
    const [hit] = this.raycaster.intersectObjects([this.leftPage, this.rightPage], false)
    if (!hit?.uv) return null
    return { side: hit.object === this.leftPage ? 'left' : 'right', u: hit.uv.x, v: 1 - hit.uv.y }
  }

  project({ side, u, v }: PageHit): { x: number; y: number } {
    const { left, right } = this.stacks(this.shown.progress)
    const distance = side === 'right' ? u : 1 - u
    const height = BOARD + restHeight(distance, side === 'right' ? right : left)
    const point = new Vector3((side === 'right' ? distance : -distance) * this.pageWidth, (0.5 - v) * PAGE_HEIGHT, height)
    point.project(this.camera)
    const bounds = this.canvas.getBoundingClientRect()
    return { x: bounds.left + ((point.x + 1) / 2) * bounds.width, y: bounds.top + ((1 - point.y) / 2) * bounds.height }
  }

  resize() {
    const width = Math.max(1, this.host.clientWidth)
    const height = Math.max(1, this.host.clientHeight)
    this.renderer.setSize(width, height)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.single = width / height < this.pageWidth / PAGE_HEIGHT + 0.15
    this.focusPoint.x = this.focusTarget()
    this.invalidate()
  }

  private focusTarget() {
    if (!this.single) return 0
    return ((this.focus === 'left' ? -1 : 1) * this.pageWidth) / 2
  }

  private invalidate() {
    if (this.frame) return
    this.lastTime = performance.now()
    this.frame = requestAnimationFrame((time) => this.render(time))
  }

  private render(time: number) {
    this.frame = 0
    const elapsed = Math.min(0.05, Math.max(0, time - this.lastTime) / 1000)
    this.lastTime = time
    const active = this.advance(elapsed)
    this.placeCamera()
    this.renderer.render(this.scene, this.camera)
    if (active && !this.frame) this.frame = requestAnimationFrame((next) => this.render(next))
  }

  private advance(elapsed: number): boolean {
    let active = false
    if (this.opening >= 0) {
      this.opening += elapsed
      this.leftHalf.rotation.y = Math.PI * (1 - ease(Math.min(1, this.opening / OPEN_TIME)))
      if (this.opening >= OPEN_TIME) this.finishOpening()
      else active = true
    }
    if (this.turn && !this.turn.dragging) {
      const { turn } = this
      turn.elapsed += elapsed
      const amount = Math.min(1, turn.elapsed / turn.duration)
      turn.progress = mix(turn.from, turn.to, ease(amount))
      this.writeTurn()
      if (amount >= 1) this.finishTurn()
      active = true
    }
    const gap = this.focusTarget() - this.focusPoint.x
    if (Math.abs(gap) > 0.001) {
      this.focusPoint.x += gap * Math.min(1, elapsed * 9)
      active = true
    } else {
      this.focusPoint.x += gap
    }
    return active
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    this.frame = -1
    this.scene.traverse((object) => {
      if (!(object instanceof Mesh)) return
      object.geometry.dispose()
      const material = object.material as MeshStandardMaterial
      material.map?.dispose()
      material.dispose()
    })
    for (const texture of this.textures.values()) texture.dispose()
    this.endpaper.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.canvas.remove()
  }
}
