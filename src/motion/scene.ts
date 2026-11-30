import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { lastOutline } from '../domain/geometry'
import type { PainMark, Side, ZoneId } from '../domain/types'
import { ZONES } from '../domain/zones'
import { BODY, DEFAULT_GEO, type Geo, type Pose, type Vec3 } from './kinematics'
import type { ZoneLoad } from './load'

export interface SceneColors {
  bg: string
  floor: string
  grid: string
  lane: string
  body: string
  carbon: string
  frame: string
  wheel: string
  hub: string
  heat: [string, string, string]
  cobalt: string
}

export type ViewPreset = 'three-quarter' | 'side' | 'front' | 'rear' | 'top' | 'skates'

export interface Anchor {
  id: string
  x: number
  y: number
  visible: boolean
}

/** Boot dimensions (m), and where the boot sits on the frame. */
const FOOT_L = 0.265
const FOOT_W = 0.1
const BOOT_CENTRE = 0.455 // fraction of length above the frame centre
const SPEED = 4 // m/s, visual
/** Urban cuffs rise about 5 cm higher than a low speed cuff. */
const URBAN_CUFF_RISE = 0.055

/** Spot positions on the boot: [u fraction of length, h metres above insole, v fraction of width (+ lateral)]. */
const ZONE3D: Record<ZoneId, [number, number, number]> = {
  'toe-tips': [0.99, 0.016, -0.1],
  'toe-tops': [0.88, 0.034, 0],
  met1: [0.73, 0.02, -0.53],
  met5: [0.64, 0.018, 0.53],
  ball: [0.7, -0.004, -0.05],
  'met5-base': [0.45, 0.018, 0.47],
  navicular: [0.37, 0.036, -0.45],
  arch: [0.45, 0.004, -0.25],
  instep: [0.45, 0.07, 0],
  'med-malleolus': [0.19, 0.074, -0.43],
  'lat-malleolus': [0.15, 0.062, 0.43],
  'heel-back': [-0.035, 0.045, 0],
  'heel-sides': [0.08, 0.028, -0.37],
  'heel-bottom': [0.12, -0.004, 0],
  achilles: [-0.02, 0.1, 0],
  'cuff-front': [0.31, 0.1, 0],
  'cuff-inner': [0.13, 0.118, -0.43],
  'cuff-outer': [0.13, 0.118, 0.43],
}

/** Shell top height along the boot (fraction of length → metres above insole), from the 2D side profile. */
const TOP: [number, number][] = [
  [-0.05, 0.123],
  [0.11, 0.117],
  [0.19, 0.11],
  [0.27, 0.104],
  [0.325, 0.099],
  [0.345, 0.092],
  [0.38, 0.081],
  [0.43, 0.071],
  [0.5, 0.062],
  [0.6, 0.053],
  [0.7, 0.046],
  [0.82, 0.04],
  [0.92, 0.035],
  [0.975, 0.03],
  [1.05, 0.02],
]

/** Urban shells are taller at the cuff and a little fuller over the toes. */
const TOP_URBAN: [number, number][] = [
  [-0.05, 0.178],
  [0.12, 0.178],
  [0.26, 0.172],
  [0.33, 0.15],
  [0.37, 0.115],
  [0.43, 0.085],
  [0.5, 0.072],
  [0.6, 0.062],
  [0.7, 0.055],
  [0.82, 0.049],
  [0.92, 0.043],
  [0.975, 0.036],
  [1.05, 0.024],
]

function topAt(u: number, urban = false) {
  const table = urban ? TOP_URBAN : TOP
  for (let i = 0; i < table.length - 1; i++) {
    const [u0, h0] = table[i]
    const [u1, h1] = table[i + 1]
    if (u >= u0 && u <= u1) return h0 + ((h1 - h0) * (u - u0)) / (u1 - u0)
  }
  return u < table[0][0] ? table[0][1] : table[table.length - 1][1]
}

export function zoneLocal(zone: ZoneId, s: 1 | -1, geo: Geo = DEFAULT_GEO): THREE.Vector3 {
  const [u, h, v] = ZONE3D[zone]
  const rise = geo.kind === 'urban' && zone.startsWith('cuff') ? URBAN_CUFF_RISE : 0
  return new THREE.Vector3(u * FOOT_L - BOOT_CENTRE * FOOT_L, geo.insoleY + h + rise, s * v * FOOT_W)
}

const v3 = (p: Vec3) => new THREE.Vector3(p[0], p[1], p[2])
const UP = new THREE.Vector3(0, 1, 0)

interface SkateRig {
  group: THREE.Group
  wheels: THREE.Group[]
  heat: Map<ZoneId, THREE.Mesh>
  pins: Map<ZoneId, THREE.Mesh>
}

export class SkaterScene {
  readonly renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private controls: OrbitControls
  private container: HTMLElement
  private raf = 0
  private last = performance.now()
  private disposables: { dispose(): void }[] = []
  private resizeObs: ResizeObserver

  private mats!: Record<'body' | 'carbon' | 'plastic' | 'frame' | 'wheel' | 'hub' | 'joint', THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>
  private floorTex!: THREE.CanvasTexture
  private floorMat!: THREE.MeshStandardMaterial
  private hemi!: THREE.HemisphereLight
  private segs: Record<string, THREE.Mesh> = {}
  private skates!: Record<Side, SkateRig>
  private heatColors: THREE.Color[] = []
  private camTween?: { from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; k: number }

  private pose?: Pose
  private loads?: Record<Side, ZoneLoad>
  private playing = true
  /** While paused, only draw when something changed (camera, pose, colours). Saves battery. */
  private dirty = true
  private wheelAngle = 0
  private elapsed = 0

  /** Called every frame with projected anchor positions (CSS pixels within the container). */
  onFrame?: (anchors: Anchor[], pose: Pose) => void
  /** Called every frame to advance time and supply the pose for that time. */
  tick?: (dt: number) => { pose: Pose; loads: Record<Side, ZoneLoad> } | undefined

  private marks: Record<Side, PainMark[]> = { L: [], R: [] }
  private geo: Geo

  constructor(container: HTMLElement, colors: SceneColors, geo: Geo = DEFAULT_GEO) {
    this.container = container
    this.geo = geo
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.renderer.domElement.className = 'm3-canvas'
    container.appendChild(this.renderer.domElement)

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.05, 60)
    this.camera.position.set(1.95, 1.05, 2.3)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.target.set(-0.05, 0.56, 0)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.minDistance = 0.6
    this.controls.maxDistance = 7
    this.controls.maxPolarAngle = Math.PI * 0.495
    this.controls.enablePan = false
    this.controls.addEventListener('change', () => (this.dirty = true))

    this.build(colors)
    this.resizeObs = new ResizeObserver(() => this.resize())
    this.resizeObs.observe(container)
    this.resize()
    this.loop()
  }

  /* ---------------------------- building ---------------------------- */

  private build(colors: SceneColors) {
    const scene = this.scene
    scene.background = new THREE.Color(colors.bg)
    scene.fog = new THREE.Fog(colors.bg, 7, 20)
    // A soft studio environment gives the carbon clearcoat and aluminium something to reflect.
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    const room = new RoomEnvironment()
    const env = pmrem.fromScene(room, 0.04).texture
    scene.environment = env
    scene.environmentIntensity = 0.55
    room.dispose()
    pmrem.dispose()
    this.track(env)

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8a99a8, 0.75)
    scene.add(this.hemi)
    const key = new THREE.DirectionalLight(0xffffff, 2.2)
    key.position.set(2.5, 4.5, 3)
    key.castShadow = true
    key.shadow.mapSize.set(1024, 1024)
    key.shadow.camera.left = -1.6
    key.shadow.camera.right = 1.6
    key.shadow.camera.top = 1.6
    key.shadow.camera.bottom = -1.6
    key.shadow.camera.near = 1
    key.shadow.camera.far = 12
    key.shadow.bias = -0.0004
    key.shadow.radius = 4
    scene.add(key)
    const rim = new THREE.DirectionalLight(0xbfd0ff, 1.1)
    rim.position.set(-3, 2, -2.5)
    scene.add(rim)

    // Floor: rink ice with faint grid and lane lines, scrolled to show travel.
    this.floorTex = makeFloorTexture(colors)
    this.floorTex.wrapS = this.floorTex.wrapT = THREE.RepeatWrapping
    this.floorTex.repeat.set(12, 12)
    this.floorTex.anisotropy = 4
    this.floorMat = new THREE.MeshStandardMaterial({ map: this.floorTex, roughness: 0.55, metalness: 0 })
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), this.floorMat)
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    scene.add(floor)
    this.track(floor.geometry, this.floorMat, this.floorTex)

    const twill = makeTwillTexture()
    twill.wrapS = twill.wrapT = THREE.RepeatWrapping
    twill.repeat.set(140, 140)
    this.track(twill)

    this.mats = {
      body: new THREE.MeshStandardMaterial({ color: colors.body, roughness: 0.78, metalness: 0 }),
      joint: new THREE.MeshStandardMaterial({ color: colors.body, roughness: 0.78, metalness: 0 }),
      carbon: new THREE.MeshPhysicalMaterial({
        color: colors.carbon,
        roughness: 0.45,
        metalness: 0.1,
        clearcoat: 1,
        clearcoatRoughness: 0.2,
        map: twill,
      }),
      plastic: new THREE.MeshStandardMaterial({ color: colors.carbon, roughness: 0.55, metalness: 0 }),
      frame: new THREE.MeshStandardMaterial({ color: colors.frame, roughness: 0.3, metalness: 0.7 }),
      wheel: new THREE.MeshStandardMaterial({ color: colors.wheel, roughness: 0.6, metalness: 0 }),
      hub: new THREE.MeshStandardMaterial({ color: colors.hub, roughness: 0.35, metalness: 0.6 }),
    }
    Object.values(this.mats).forEach((m) => this.track(m))
    this.heatColors = colors.heat.map((c) => new THREE.Color(c))

    // Mannequin segments (lengths are fixed, so each capsule is built once).
    const cap = (name: string, r: number, length: number, mat = this.mats.body) => {
      const g = new THREE.CapsuleGeometry(r, Math.max(0.01, length - r), 6, 16)
      const m = new THREE.Mesh(g, mat)
      m.castShadow = true
      scene.add(m)
      this.segs[name] = m
      this.track(g)
    }
    const ball = (name: string, r: number, sx = 1, sy = 1, sz = 1) => {
      const g = new THREE.SphereGeometry(r, 24, 16)
      const m = new THREE.Mesh(g, this.mats.body)
      m.scale.set(sx, sy, sz)
      m.castShadow = true
      scene.add(m)
      this.segs[name] = m
      this.track(g)
    }
    for (const s of ['L', 'R']) {
      cap(`thigh${s}`, 0.072, BODY.thigh)
      cap(`shank${s}`, 0.05, BODY.shank)
      ball(`knee${s}`, 0.058)
      cap(`upper${s}`, 0.043, BODY.upperArm)
      cap(`fore${s}`, 0.036, BODY.forearm)
      ball(`hand${s}`, 0.042)
      ball(`elbow${s}`, 0.04)
      ball(`shoulder${s}`, 0.052)
    }
    cap('torso', 0.125, BODY.torso * 0.72)
    ball('pelvis', 0.15, 1.05, 0.72, 1.12)
    ball('chest', 0.14, 0.95, 0.85, 1.42)
    cap('neck', 0.042, 0.14)
    ball('head', 0.098)
    // Aero helmet: an elongated shell over the head, tail pointing back.
    const helmetG = new THREE.SphereGeometry(0.106, 28, 18)
    const helmet = new THREE.Mesh(helmetG, this.mats.carbon)
    helmet.scale.set(1.28, 0.9, 0.98)
    helmet.castShadow = true
    scene.add(helmet)
    this.segs.helmet = helmet
    this.track(helmetG)

    this.skates = { L: this.buildSkate(-1), R: this.buildSkate(1) }
  }

  private buildSkate(s: 1 | -1): SkateRig {
    const geo = this.geo
    const urban = geo.kind === 'urban'
    const shellMat = urban ? this.mats.plastic : this.mats.carbon
    const INSOLE_Y = geo.insoleY
    const WHEEL_R = geo.wheelR
    const WHEEL_X = geo.wheelX
    const group = new THREE.Group()
    group.matrixAutoUpdate = false
    this.scene.add(group)

    // Boot: plan outline extruded upward, top following the side profile.
    const outline = lastOutline(FOOT_L, FOOT_W)
    const pts = new THREE.SplineCurve(outline.map(([u, v]) => new THREE.Vector2(u - BOOT_CENTRE * FOOT_L, -s * v))).getPoints(90)
    const shape = new THREE.Shape(pts)
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: 1,
      steps: 8,
      curveSegments: 4,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.005,
      bevelSegments: 3,
    })
    g.rotateX(-Math.PI / 2)
    const pos = g.attributes.position
    const SOLE = 0.007
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const y = pos.getY(i)
      const z = pos.getZ(i)
      const u = (x + BOOT_CENTRE * FOOT_L) / FOOT_L
      const k = Math.min(1, Math.max(0, y)) // 0 at sole, 1 at top
      const top = topAt(u, urban)
      const ny = -SOLE + k * (top + SOLE) + (y > 1 ? (y - 1) * 0.6 : y < 0 ? y * 0.6 : 0)
      // Taper the upper toward the leg and over the toes.
      const taper = 1 - k * (u < 0.35 ? 0.08 : u > 0.7 ? 0.18 : 0.1)
      pos.setXYZ(i, x, INSOLE_Y + ny, z * taper)
    }
    g.computeVertexNormals()
    const boot = new THREE.Mesh(g, shellMat)
    boot.castShadow = true
    group.add(boot)
    this.track(g)

    if (urban) {
      // Cuff hinge rivets and a buckle strap across the cuff.
      const rivetG = new THREE.CylinderGeometry(0.009, 0.009, 0.004, 16)
      rivetG.rotateX(Math.PI / 2)
      this.track(rivetG)
      for (const side of [-1, 1]) {
        const rivet = new THREE.Mesh(rivetG, this.mats.hub)
        rivet.position.set(0.17 * FOOT_L - BOOT_CENTRE * FOOT_L, INSOLE_Y + 0.072, side * FOOT_W * 0.45)
        group.add(rivet)
      }
      const strapG = new THREE.BoxGeometry(0.03, 0.012, FOOT_W * 0.95)
      this.track(strapG)
      const strap = new THREE.Mesh(strapG, this.mats.hub)
      strap.position.set(0.22 * FOOT_L - BOOT_CENTRE * FOOT_L, INSOLE_Y + 0.15, 0)
      strap.rotation.z = -0.5
      group.add(strap)
    }

    // Cuff roll and lace cover, for a recognisable speed boot.
    const rollCurve = new THREE.CatmullRomCurve3(
      [0.33, 0.25, 0.15, 0.05, -0.04, 0.05, 0.15, 0.25, 0.33].map((u, i) => {
        const side = i < 4 ? 1 : i > 4 ? -1 : 0
        return new THREE.Vector3(
          u * FOOT_L - BOOT_CENTRE * FOOT_L,
          INSOLE_Y + topAt(u, urban) + 0.002,
          side * s * FOOT_W * (0.36 + (u > 0.25 ? -0.06 : 0)),
        )
      }),
    )
    const rollG = new THREE.TubeGeometry(rollCurve, 40, 0.007, 8, false)
    const roll = new THREE.Mesh(rollG, shellMat)
    group.add(roll)
    this.track(rollG)
    const laceG = new THREE.BoxGeometry(FOOT_L * 0.36, 0.006, FOOT_W * 0.28)
    const lace = new THREE.Mesh(laceG, this.mats.hub)
    lace.position.set(0.56 * FOOT_L - BOOT_CENTRE * FOOT_L, INSOLE_Y + topAt(0.56, urban) + 0.004, 0)
    lace.rotation.z = -0.32
    group.add(lace)
    this.track(laceG)

    // Frame: two rails with windows between the axles, a bridge and mount blocks.
    const rail = new THREE.Shape()
    const x0 = WHEEL_X[0] - 0.03
    const x1 = WHEEL_X[WHEEL_X.length - 1] + 0.03
    const top = geo.frameTop
    const bottom = WHEEL_R - 0.013
    roundedRect(rail, x0, bottom, x1 - x0, top - bottom, 0.012)
    for (let i = 0; i < WHEEL_X.length - 1; i++) {
      const hole = new THREE.Path()
      const a = WHEEL_X[i] + 0.016
      const b = WHEEL_X[i + 1] - 0.016
      roundedRect(hole, a, bottom + 0.012, b - a, top - bottom - 0.028, 0.008)
      rail.holes.push(hole)
    }
    const railG = new THREE.ExtrudeGeometry(rail, { depth: 0.003, bevelEnabled: false })
    this.track(railG)
    for (const side of [-1, 1]) {
      const r = new THREE.Mesh(railG, this.mats.frame)
      r.position.z = side * 0.0145 - (side < 0 ? 0.003 : 0)
      r.castShadow = true
      group.add(r)
    }
    const bridgeG = new THREE.BoxGeometry(x1 - x0 - 0.04, 0.007, 0.032)
    const bridge = new THREE.Mesh(bridgeG, this.mats.frame)
    bridge.position.set((x0 + x1) / 2, top + 0.0035, 0)
    group.add(bridge)
    this.track(bridgeG)
    const blockG = new THREE.BoxGeometry(0.03, 0.007, 0.03)
    this.track(blockG)
    const halfMount = urban ? 0.0835 : 0.0975
    for (const bx of [-halfMount, halfMount]) {
      const block = new THREE.Mesh(blockG, this.mats.hub)
      block.position.set(bx, top + 0.009, 0)
      group.add(block)
    }

    // Wheels: lathed tyre with rounded shoulders, plus a hub.
    const prof: THREE.Vector2[] = []
    const hw = 0.012
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * Math.PI
      prof.push(new THREE.Vector2(WHEEL_R - 0.006 + Math.sin(a) * 0.006, -hw + (i / 12) * hw * 2))
    }
    prof.unshift(new THREE.Vector2(0.024, -hw))
    prof.push(new THREE.Vector2(0.024, hw))
    const tyreG = new THREE.LatheGeometry(prof, 40)
    tyreG.rotateX(Math.PI / 2)
    const hubG = new THREE.CylinderGeometry(0.025, 0.025, 0.026, 24)
    hubG.rotateX(Math.PI / 2)
    const spokeG = new THREE.BoxGeometry(0.044, 0.006, 0.027)
    this.track(tyreG, hubG, spokeG)
    const wheels: THREE.Group[] = []
    for (const wx of WHEEL_X) {
      const w = new THREE.Group()
      w.position.set(wx, WHEEL_R, 0)
      const tyre = new THREE.Mesh(tyreG, this.mats.wheel)
      tyre.castShadow = true
      w.add(tyre)
      w.add(new THREE.Mesh(hubG, this.mats.hub))
      for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
        const sp = new THREE.Mesh(spokeG, this.mats.frame)
        sp.rotation.z = a
        w.add(sp)
      }
      group.add(w)
      wheels.push(w)
    }

    // Live load glows and the skater's own marks.
    const heat = new Map<ZoneId, THREE.Mesh>()
    const pins = new Map<ZoneId, THREE.Mesh>()
    const glowG = new THREE.SphereGeometry(0.011, 16, 12)
    const pinG = new THREE.RingGeometry(0.014, 0.019, 32)
    this.track(glowG, pinG)
    for (const z of ZONES) {
      const p = zoneLocal(z.id, s, geo)
      const mat = new THREE.MeshBasicMaterial({
        color: this.heatColors[1],
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      this.track(mat)
      const glow = new THREE.Mesh(glowG, mat)
      glow.position.copy(p)
      glow.renderOrder = 10
      group.add(glow)
      heat.set(z.id, glow)

      const pmat = new THREE.MeshBasicMaterial({ color: this.heatColors[2], transparent: true, opacity: 0, depthTest: false, side: THREE.DoubleSide })
      this.track(pmat)
      const pin = new THREE.Mesh(pinG, pmat)
      pin.position.copy(p)
      pin.renderOrder = 11
      pin.visible = false
      group.add(pin)
      pins.set(z.id, pin)
    }
    return { group, wheels, heat, pins }
  }

  /* ---------------------------- public API ---------------------------- */

  setPlaying(on: boolean) {
    this.playing = on
    this.dirty = true
  }

  /** Ask for one fresh frame while paused (e.g. after scrubbing or changing form). */
  invalidate() {
    this.dirty = true
  }

  setMarks(marks: Record<Side, PainMark[]>) {
    this.marks = marks
    this.dirty = true
    for (const side of ['L', 'R'] as Side[]) {
      const rig = this.skates[side]
      for (const [zone, pin] of rig.pins) {
        const m = marks[side].find((k) => k.zone === zone)
        pin.visible = !!m
        if (m) (pin.material as THREE.MeshBasicMaterial).color.copy(this.heatColors[m.severity - 1])
      }
    }
  }

  setColors(c: SceneColors) {
    this.scene.background = new THREE.Color(c.bg)
    ;(this.scene.fog as THREE.Fog).color.set(c.bg)
    this.mats.body.color.set(c.body)
    this.mats.joint.color.set(c.body)
    this.mats.carbon.color.set(c.carbon)
    this.mats.plastic.color.set(c.carbon)
    this.mats.frame.color.set(c.frame)
    this.mats.wheel.color.set(c.wheel)
    this.mats.hub.color.set(c.hub)
    this.heatColors = c.heat.map((h) => new THREE.Color(h))
    const old = this.floorTex
    this.floorTex = makeFloorTexture(c)
    this.floorTex.wrapS = this.floorTex.wrapT = THREE.RepeatWrapping
    this.floorTex.repeat.copy(old.repeat)
    this.floorTex.offset.copy(old.offset)
    this.floorMat.map = this.floorTex
    this.floorMat.needsUpdate = true
    old.dispose()
    this.setMarks(this.marks)
    this.dirty = true
  }

  setView(preset: ViewPreset) {
    const views: Record<ViewPreset, [Vec3, Vec3]> = {
      'three-quarter': [
        [1.95, 1.05, 2.3],
        [-0.05, 0.56, 0],
      ],
      side: [
        [0.0, 0.75, 3.3],
        [-0.05, 0.55, 0],
      ],
      front: [
        [3.3, 0.8, 0.15],
        [0, 0.5, 0],
      ],
      rear: [
        [-3.1, 0.85, 0.15],
        [0, 0.5, 0],
      ],
      top: [
        [0.01, 4.2, 0.01],
        [-0.05, 0.3, 0],
      ],
      skates: [
        [0.75, 0.42, 1.05],
        [-0.05, 0.14, 0],
      ],
    }
    const [p, t] = views[preset]
    this.camTween = { from: this.camera.position.clone(), to: v3(p), tFrom: this.controls.target.clone(), tTo: v3(t), k: 0 }
    this.dirty = true
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.resizeObs.disconnect()
    this.controls.dispose()
    for (const d of this.disposables) d.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  /* ---------------------------- frame loop ---------------------------- */

  private track(...items: { dispose(): void }[]) {
    this.disposables.push(...items)
  }

  private resize() {
    const w = this.container.clientWidth
    const h = this.container.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    // On tall phone screens, widen the view so the whole skater fits across.
    this.camera.zoom = Math.min(1, this.camera.aspect / 1.25)
    this.camera.updateProjectionMatrix()
    this.dirty = true
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop)
    const now = performance.now()
    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    this.elapsed += dt
    const frame = this.tick?.(dt)
    if (frame && frame.pose !== this.pose) {
      this.pose = frame.pose
      this.loads = frame.loads
      this.dirty = true
    }
    if (this.playing) {
      this.wheelAngle -= (SPEED * dt) / this.geo.wheelR
      this.floorTex.offset.x += (SPEED * dt) / 3
    }
    if (this.camTween) {
      const tw = this.camTween
      tw.k = Math.min(1, tw.k + dt / 0.7)
      const e = tw.k < 0.5 ? 2 * tw.k * tw.k : 1 - Math.pow(-2 * tw.k + 2, 2) / 2
      this.camera.position.lerpVectors(tw.from, tw.to, e)
      this.controls.target.lerpVectors(tw.tFrom, tw.tTo, e)
      if (tw.k >= 1) this.camTween = undefined
    }
    this.controls.update()
    // Mark pins pulse, so a scene with marks keeps drawing; an idle, unmarked, paused scene does not.
    const pulsing = this.marks.L.length + this.marks.R.length > 0
    if (!this.playing && !this.dirty && !this.camTween && !pulsing) return
    this.dirty = false
    if (this.pose) this.applyPose(this.pose)
    this.renderer.render(this.scene, this.camera)
    if (this.pose && this.onFrame) this.onFrame(this.anchors(this.pose), this.pose)
  }

  private place(name: string, a: Vec3, b: Vec3) {
    const m = this.segs[name]
    const A = v3(a)
    const B = v3(b)
    m.position.copy(A).add(B).multiplyScalar(0.5)
    m.quaternion.setFromUnitVectors(UP, B.sub(A).normalize())
  }

  private applyPose(p: Pose) {
    for (const side of ['L', 'R'] as const) {
      const leg = p.legs[side]
      this.place(`thigh${side}`, leg.hip, leg.knee)
      this.place(`shank${side}`, leg.knee, leg.ankle)
      this.segs[`knee${side}`].position.copy(v3(leg.knee))
      const i = side === 'L' ? 0 : 1
      this.place(`upper${side}`, p.shoulders[i], p.elbows[i])
      this.place(`fore${side}`, p.elbows[i], p.hands[i])
      this.segs[`hand${side}`].position.copy(v3(p.hands[i]))
      this.segs[`elbow${side}`].position.copy(v3(p.elbows[i]))
      this.segs[`shoulder${side}`].position.copy(v3(p.shoulders[i]))

      // Skate: rotation rows from the pose, origin at the wheel contact.
      const sk = leg.skate
      const r = sk.rot
      const rig = this.skates[side]
      rig.group.matrix.set(r[0], r[1], r[2], sk.contact[0], r[3], r[4], r[5], sk.contact[1], r[6], r[7], r[8], sk.contact[2], 0, 0, 0, 1)
      rig.group.matrixWorldNeedsUpdate = true
      const spin = sk.onGround || this.playing ? this.wheelAngle : 0
      for (const w of rig.wheels) w.rotation.z = spin

      const loads = this.loads?.[side]
      const pulse = 0.55 + 0.45 * Math.sin(this.elapsed * 4)
      for (const [zone, glow] of rig.heat) {
        const v = loads ? loads[zone] : 0
        const mat = glow.material as THREE.MeshBasicMaterial
        mat.opacity = Math.min(0.95, v * 1.1)
        mat.color.copy(v > 0.66 ? this.heatColors[2] : v > 0.33 ? this.heatColors[1] : this.heatColors[0])
        glow.scale.setScalar(0.5 + v * 1.9)
        glow.visible = v > 0.03
      }
      for (const pin of rig.pins.values()) {
        if (!pin.visible) continue
        ;(pin.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.6 * pulse
        pin.scale.setScalar(0.9 + 0.35 * pulse)
        pin.quaternion.copy(this.camera.quaternion)
        // Keep the ring facing the camera in world space despite the skate's rotation.
        pin.quaternion.premultiply(rig.group.quaternion.clone().setFromRotationMatrix(rig.group.matrix).invert())
      }
    }
    this.place('torso', p.pelvis, p.chest)
    const trunkDir = v3(p.chest).sub(v3(p.pelvis)).normalize()
    const pel = this.segs.pelvis
    pel.position.copy(v3(p.pelvis))
    pel.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), trunkDir)
    const chest = this.segs.chest
    chest.position.copy(v3(p.chest)).addScaledVector(trunkDir, -0.04)
    chest.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), trunkDir)
    this.place('neck', p.chest, p.head)
    this.segs.head.position.copy(v3(p.head))
    const helmet = this.segs.helmet
    helmet.position.copy(v3(p.head)).addScaledVector(trunkDir, -0.025).add(new THREE.Vector3(0, 0.012, 0))
    helmet.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(trunkDir.x, trunkDir.y * 0.35, trunkDir.z).normalize())
  }

  private anchors(p: Pose): Anchor[] {
    const w = this.container.clientWidth
    const h = this.container.clientHeight
    const out: Anchor[] = []
    const proj = (id: string, world: THREE.Vector3) => {
      const v = world.clone().project(this.camera)
      out.push({ id, x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, visible: v.z < 1 && v.z > -1 })
    }
    for (const side of ['L', 'R'] as const) {
      const leg = p.legs[side]
      proj(`knee-${side}`, v3(leg.knee))
      const rig = this.skates[side]
      proj(`skate-${side}`, new THREE.Vector3(0.12, this.geo.insoleY + 0.07, 0).applyMatrix4(rig.group.matrix))
      for (const m of this.marks[side]) proj(`mark-${side}-${m.zone}`, zoneLocal(m.zone, side === 'R' ? 1 : -1, this.geo).applyMatrix4(rig.group.matrix))
    }
    proj('trunk', v3(p.chest).add(new THREE.Vector3(0, 0.16, 0)))
    return out
  }
}

/* ---------------------------- textures & shapes ---------------------------- */

function roundedRect(path: THREE.Shape | THREE.Path, x: number, y: number, w: number, h: number, r: number) {
  path.moveTo(x + r, y)
  path.lineTo(x + w - r, y)
  path.quadraticCurveTo(x + w, y, x + w, y + r)
  path.lineTo(x + w, y + h - r)
  path.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  path.lineTo(x + r, y + h)
  path.quadraticCurveTo(x, y + h, x, y + h - r)
  path.lineTo(x, y + r)
  path.quadraticCurveTo(x, y, x + r, y)
}

function makeFloorTexture(c: SceneColors): THREE.CanvasTexture {
  const size = 512
  const cv = document.createElement('canvas')
  cv.width = cv.height = size
  const g = cv.getContext('2d')!
  g.fillStyle = c.floor
  g.fillRect(0, 0, size, size)
  // 1 tile = 3 m: faint 0.5 m grid, one lane line along the direction of travel.
  g.strokeStyle = c.grid
  g.lineWidth = 2
  for (let i = 0; i <= 6; i++) {
    const p = (i / 6) * size
    g.beginPath()
    g.moveTo(p, 0)
    g.lineTo(p, size)
    g.moveTo(0, p)
    g.lineTo(size, p)
    g.stroke()
  }
  g.strokeStyle = c.lane
  g.lineWidth = 5
  g.setLineDash([46, 34])
  g.beginPath()
  g.moveTo(0, size * 0.5 + size / 6)
  g.lineTo(size, size * 0.5 + size / 6)
  g.stroke()
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function makeTwillTexture(): THREE.CanvasTexture {
  const n = 64
  const cv = document.createElement('canvas')
  cv.width = cv.height = n
  const g = cv.getContext('2d')!
  const cell = n / 8
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      // 2×2 twill: diagonal runs of light and dark tows.
      const on = ((x + y) >> 1) % 2 === 0
      const grad = g.createLinearGradient(x * cell, y * cell, (x + (on ? 1 : 0)) * cell, (y + (on ? 0 : 1)) * cell)
      grad.addColorStop(0, on ? '#ffffff' : '#c8c8c8')
      grad.addColorStop(1, on ? '#d9d9d9' : '#a8a8a8')
      g.fillStyle = grad
      g.fillRect(x * cell, y * cell, cell, cell)
    }
  }
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
