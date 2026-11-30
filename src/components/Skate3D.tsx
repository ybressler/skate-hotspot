import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { WheelSetup } from '../domain/equipment'
import type { SkateModel } from '../domain/model'
import { MAX_PINS, markName, spotMark } from '../domain/pins'
import type { PainMark, PinPoint, ZoneId } from '../domain/types'
import { ZONES, ZONE_BY_ID, type ViewId } from '../domain/zones'
import { geoFor, type Geo } from '../motion/kinematics'
import { precompile, studioEnvironment } from '../motion/lighting'
import { nearestZone, pickBoot, pinFacing, pinFromLocal, pinLocal, snapToBoot, zonePoints, type BootHit } from '../motion/pins'
import { buildSkate, makeSkateMaterials, setSkateColors, zoneLocal } from '../motion/skateMesh'
import { lowPower } from '../motion/lowPower'
import './skate3d.css'

interface Props {
  /** False while the drawing is shown instead: the view stays built but hidden and draws nothing. */
  active?: boolean
  model: SkateModel
  wheels: WheelSetup
  marks: PainMark[]
  /** Id of the selected mark. */
  selected?: string
  view: ViewId
  onZone: (z: ZoneId) => void
  /** A pin was tapped. */
  onMark: (id: string) => void
  /** A pin was dropped: where, and the spot nearest to it. */
  onPin: (pin: PinPoint, zone: ZoneId) => void
  onDeselect: () => void
}

/** Where the camera looks before the first skate is built. */
const TARGET = new THREE.Vector3(0, 0.11, 0)
const UP = new THREE.Vector3(0, 1, 0)
/** Fraction of the view the skate may fill when framed. */
const FILL = 0.86

/** Camera direction (from the target) for each preset, in skate-local terms; s flips medial/lateral. */
function presetDir(view: ViewId | 'free', s: 1 | -1, out = new THREE.Vector3()): THREE.Vector3 {
  switch (view) {
    case 'plan':
      // From above with the toe pointing right, like the drawing's plan view.
      return out.set(-0.12, 0.88, 0.46).normalize()
    case 'medial':
      return out.set(0.15, 0.28, -s * 0.95).normalize()
    case 'lateral':
      return out.set(0.15, 0.28, s * 0.95).normalize()
    case 'rear':
      return out.set(-0.95, 0.35, s * 0.18).normalize()
    default:
      return out.set(0.5, 0.6, -s * 0.6).normalize()
  }
}

/**
 * A spot is offered when the camera looks from one of the directions its 2D views use:
 * from nearly overhead for plan spots, squarely from the inside for medial ones, and so on.
 * Marked spots use a looser test, so the skater's own marks don't vanish while turning.
 */
function visibleFrom(zone: (typeof ZONES)[number], dir: THREE.Vector3, s: 1 | -1, marked: boolean): boolean {
  const at = zone.at
  const [plan, side, rear] = marked ? [0.55, 0.32, 0.32] : [0.72, 0.55, 0.6]
  if (at.plan && dir.y > plan) return true
  if (at.medial && -s * dir.z > side) return true
  if (at.lateral && s * dir.z > side) return true
  if (at.rear && -dir.x > rear) return true
  return false
}

/**
 * A pin is shown while its surface faces the camera at all. Unlike a spot it is always the
 * skater's own mark, so it stays until the surface turns edge-on.
 */
const PIN_FACING = 0.08

/** Width of a name label, for flipping it to the left near the right edge. */
const LABEL_ROOM = 150

/** A tap, as opposed to a drag that turns the skate: moves less than this many pixels… */
const TAP_SLOP = 6
/** …and lifts within this many milliseconds. */
const TAP_MS = 500
/** How far one press of an arrow key moves the pin aim, in CSS pixels (Shift moves four times as far). */
const AIM_STEP = 8

interface Spot {
  b: HTMLButtonElement
  zone: (typeof ZONES)[number]
  local: THREE.Vector3
  x: number
  y: number
  /** Last transform written, so a still camera writes nothing. */
  transform: string
}

interface Pin {
  b: HTMLButtonElement
  /** On the surface, skate space. */
  local: THREE.Vector3
  normal: THREE.Vector3
  x: number
  y: number
  transform: string
  /** How the point's glow lies on the surface, as last written. */
  lie: string
}

interface Engine {
  setSkate: (geo: Geo, s: 1 | -1) => void
  setView: (v: ViewId) => void
  setActive: (on: boolean) => void
  refresh: () => void
  /** Pin mode: a tap on the boot drops a pin, and the aim can be moved with the keys. */
  setPinning: (on: boolean) => void
  /** Moves the aim by this many CSS pixels. */
  moveAim: (dx: number, dy: number) => void
  /** Drops a pin where the aim is. False when the aim is off the boot. */
  dropAtAim: () => boolean
}

export default function Skate3D({ active = true, model, wheels, marks, selected, view, onZone, onMark, onPin, onDeselect }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const layerRef = useRef<HTMLDivElement>(null)
  const aimRef = useRef<HTMLButtonElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const engineRef = useRef<Engine | null>(null)
  const [failed, setFailed] = useState(false)
  const [pinning, setPinning] = useState(false)
  /** The spot nearest the aim; null while the aim is off the boot. */
  const [aimZone, setAimZone] = useState<ZoneId | null>(null)
  /** What the live region last said about the aim (keyboard moves only, so pointer hovering stays quiet). */
  const [said, setSaid] = useState('')
  const [fullNote, setFullNote] = useState(false)
  const hintId = useId()
  const s: 1 | -1 = model.side === 'R' ? 1 : -1
  const onDeselectRef = useRef(onDeselect)
  const onPinRef = useRef<(pin: PinPoint, zone: ZoneId) => void>(() => {})
  const onAimRef = useRef<(zone: ZoneId | null, byKey: boolean) => void>(() => {})
  const viewRef = useRef(view)
  useEffect(() => {
    onDeselectRef.current = onDeselect
    viewRef.current = view
    onPinRef.current = (pin, zone) => {
      setPinning(false)
      onPin(pin, zone)
    }
    onAimRef.current = (zone, byKey) => {
      setAimZone(zone)
      if (byKey) setSaid(zone ? `Near ${ZONE_BY_ID[zone].name}` : 'Off the boot')
    }
  }, [onDeselect, view, onPin])

  // Renderer, lights and camera live as long as the view is open. Switching feet or
  // equipment swaps the skate only, so shaders and the environment are built once.
  useEffect(() => {
    const host = hostRef.current
    const layer = layerRef.current
    if (!host || !layer) return
    let renderer: THREE.WebGLRenderer
    const lite = lowPower()
    try {
      renderer = new THREE.WebGLRenderer({ antialias: !lite, alpha: true })
    } catch {
      const id = requestAnimationFrame(() => setFailed(true))
      return () => cancelAnimationFrame(id)
    }
    const disposables: { dispose(): void }[] = []
    const track = (...d: { dispose(): void }[]) => disposables.push(...d)
    renderer.setPixelRatio(lite ? 1 : Math.min(window.devicePixelRatio, 2))
    renderer.shadowMap.enabled = !lite
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.toneMapping = THREE.NeutralToneMapping
    renderer.setClearColor(0x000000, 0)
    renderer.domElement.className = 's3d-canvas'
    host.prepend(renderer.domElement)

    const scene = new THREE.Scene()
    const env = studioEnvironment(renderer)
    scene.environment = env.texture
    scene.environmentIntensity = 0.6
    track(env)
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a99a8, 0.8))
    const key = new THREE.DirectionalLight(0xffffff, 2)
    key.position.set(0.6, 1.4, 0.8)
    key.castShadow = !lite
    key.shadow.mapSize.set(1024, 1024)
    Object.assign(key.shadow.camera, { left: -0.4, right: 0.4, top: 0.4, bottom: -0.4, near: 0.1, far: 4 })
    scene.add(key)
    const shadowMat = new THREE.ShadowMaterial({ opacity: 0.16 })
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shadowMat)
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    floor.visible = !lite
    scene.add(floor)
    track(floor.geometry, shadowMat)

    const sm = makeSkateMaterials(readColors(), lite)
    track({ dispose: sm.dispose })

    const camera = new THREE.PerspectiveCamera(30, 1, 0.02, 10)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.target.copy(TARGET)
    controls.enableDamping = true
    controls.enablePan = false
    controls.minDistance = 0.45
    controls.maxDistance = 1.6

    // The current skate: rebuilt by setSkate, disposed when replaced.
    let skate: { group: THREE.Group; geoms: { dispose(): void }[] } | undefined
    let side: 1 | -1 = 1
    let geo: Geo | undefined
    let spots: Spot[] = []
    let pins: Pin[] = []
    /** Every spot's position, for naming a pin after the nearest one. */
    let zonePts: ReturnType<typeof zonePoints> = []
    const raycaster = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    let pinning = false
    /** The keyboard aim in pin mode: a point on screen, and what is under it. */
    const aim = { x: 0, y: 0, zone: undefined as ZoneId | null | undefined, byKey: false, at: '' }
    // Nothing is drawn until the shaders are compiled, so the first frame doesn't stall the page.
    let ready = false
    // While hidden behind the drawing nothing is drawn; the next frame waits until it's shown.
    let shown = true
    let raf = 0
    /** A swing to a preset: direction, and the target and distance that frame the skate from there. */
    let tween: { from: THREE.Vector3; to: THREE.Vector3; k: number; t0: THREE.Vector3; t1: THREE.Vector3; d0: number; d1: number } | undefined
    // Until the skater drags or zooms, the camera is ours to frame; after that it's theirs to keep.
    let userMoved = false
    controls.addEventListener('start', () => {
      userMoved = true
      tween = undefined
    })
    // The skate's bounds, for framing. Fitting the box (not a fixed distance) keeps a tall urban
    // boot as much in view as a low speed boot, on a wide desktop stage or a narrow phone.
    const box = new THREE.Box3()
    const corner = new THREE.Vector3()
    const right = new THREE.Vector3()
    const upv = new THREE.Vector3()
    let insole = 0
    /** Sets `target` to the box centre and returns the distance that fits the box when looking from `d`. */
    const fit = (d: THREE.Vector3, target: THREE.Vector3) => {
      box.getCenter(target)
      const tanV = (Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / camera.zoom) * FILL
      const tanH = tanV * camera.aspect
      right.crossVectors(UP, d).normalize()
      upv.crossVectors(d, right).normalize()
      let dist = 0
      for (let i = 0; i < 8; i++) {
        corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(target)
        const z = corner.dot(d)
        dist = Math.max(dist, z + Math.abs(corner.dot(right)) / tanH, z + Math.abs(corner.dot(upv)) / tanV)
      }
      return dist
    }
    /** Puts the camera at a preset, framing the skate. */
    const frameAt = (v: ViewId, s: 1 | -1) => {
      presetDir(v, s, dir)
      const dist = fit(dir, controls.target)
      controls.maxDistance = Math.max(1.6, dist * 1.8)
      camera.position.copy(controls.target).addScaledVector(dir, dist)
      controls.update()
    }
    const coarse = window.matchMedia('(pointer: coarse)')
    const dir = new THREE.Vector3()
    const p = new THREE.Vector3()
    // Canvas size in CSS pixels, kept by resize() so drawing a frame never reads layout.
    let width = 0
    let height = 0

    const collectSpots = (g: Geo) => {
      spots = Array.from(layer.querySelectorAll<HTMLButtonElement>('button[data-zone]')).map((b) => {
        const zone = ZONE_BY_ID[b.dataset.zone as ZoneId]
        return { b, zone, local: zoneLocal(zone.id, side, g), x: 0, y: 0, transform: '' }
      })
    }
    // Pins carry their coordinates on the button; each settles onto this skate's surface.
    const collectPins = () => {
      if (!skate || !geo) return
      const g = geo
      const group = skate.group
      pins = Array.from(layer.querySelectorAll<HTMLButtonElement>('button[data-pin]')).map((b) => {
        const d = b.dataset
        const pin: PinPoint = { u: Number(d.u), v: Number(d.v), h: Number(d.h), view: d.view as ViewId }
        const at = snapToBoot(raycaster, group, pinLocal(pin, side, g), pinFacing(pin, side))
        return { b, local: at.point, normal: at.normal, x: 0, y: 0, transform: '', lie: '' }
      })
    }

    /** What is on the boot under a point on the canvas (CSS pixels), if anything. */
    const pick = (x: number, y: number, withNormal: boolean): BootHit | undefined => {
      if (!skate || !width || !height) return undefined
      ndc.set((x / width) * 2 - 1, 1 - (y / height) * 2)
      raycaster.setFromCamera(ndc, camera)
      return pickBoot(raycaster, skate.group, withNormal)
    }
    const drop = (hit: BootHit) => {
      if (!geo) return
      const pin = pinFromLocal(hit.point, hit.normal, side, geo)
      // Named from the stored (rounded) point, so it's the same spot after a reload.
      onPinRef.current(pin, nearestZone(pinLocal(pin, side, geo), zonePts))
    }
    /** Re-reads what is under the aim (the camera may have moved) and moves the aim marker there. */
    const placeAim = () => {
      const el = aimRef.current
      if (!pinning || !el) return
      const hit = pick(aim.x, aim.y, false)
      const zone = hit ? nearestZone(hit.point, zonePts) : null
      if (zone !== aim.zone) {
        onAimRef.current(zone, aim.byKey)
        aim.zone = zone
      }
      aim.byKey = false
      const at = `${aim.x.toFixed(1)}px ${aim.y.toFixed(1)}px`
      if (at !== aim.at) {
        el.style.left = `${aim.x.toFixed(1)}px`
        el.style.top = `${aim.y.toFixed(1)}px`
        aim.at = at
      }
      if (el.hasAttribute('data-off') === !!hit) el.toggleAttribute('data-off', !hit)
      const flip = aim.x > width - LABEL_ROOM
      if (el.hasAttribute('data-flip') !== flip) el.toggleAttribute('data-flip', flip)
    }

    const toCamera = new THREE.Vector3()
    const place = () => {
      const w = width
      const h = height
      dir.copy(camera.position).sub(controls.target).normalize()
      const shown: (Spot | Pin)[] = []
      for (const sp of spots) {
        p.copy(sp.local).project(camera)
        sp.x = ((p.x + 1) / 2) * w
        sp.y = ((1 - p.y) / 2) * h
        const show = visibleFrom(sp.zone, dir, side, sp.b.classList.contains('is-marked')) && sp.x > 0 && sp.x < w && sp.y > 0 && sp.y < h
        if (sp.b.hidden === show) sp.b.hidden = !show
        if (show) shown.push(sp)
      }
      const fixed = new Set<Spot | Pin>()
      for (const pn of pins) {
        p.copy(pn.local).project(camera)
        pn.x = ((p.x + 1) / 2) * w
        pn.y = ((1 - p.y) / 2) * h
        const facing = toCamera.copy(camera.position).sub(pn.local).normalize().dot(pn.normal) > PIN_FACING
        const show = facing && pn.x > 0 && pn.x < w && pn.y > 0 && pn.y < h
        if (pn.b.hidden === show) pn.b.hidden = !show
        if (show) {
          shown.push(pn)
          fixed.add(pn)
          // The glow at the point is a disc on the surface: seen at an angle it flattens along the
          // surface normal's direction on screen.
          const squash = Math.max(0.3, toCamera.dot(pn.normal))
          p.copy(pn.local).addScaledVector(pn.normal, 0.01).project(camera)
          const angle = Math.atan2(((1 - p.y) / 2) * h - pn.y, ((p.x + 1) / 2) * w - pn.x)
          const lie = `rotate(${((angle * 180) / Math.PI - 90).toFixed(0)}deg) scaleY(${squash.toFixed(2)})`
          if (lie !== pn.lie) {
            pn.b.style.setProperty('--lie', lie)
            pn.lie = lie
          }
        }
      }
      // Only dots that would touch are nudged apart, each by the least that keeps both tappable.
      // A pin's point is where the skater put it, so spots make way for pins rather than the reverse.
      const min = coarse.matches ? 24 : 20
      for (let pass = 0; pass < 4; pass++) {
        let moved = false
        for (let i = 0; i < shown.length; i++) {
          for (let j = i + 1; j < shown.length; j++) {
            const a = shown[i]
            const c = shown[j]
            const fa = fixed.has(a)
            const fc = fixed.has(c)
            if (fa && fc) continue
            const dx = c.x - a.x
            const dy = c.y - a.y
            const d = Math.hypot(dx, dy)
            if (d >= min) continue
            const ux = d > 0.01 ? dx / d : 1
            const uy = d > 0.01 ? dy / d : 0
            const push = (min - d) / (fa || fc ? 1 : 2)
            if (!fa) {
              a.x -= ux * push
              a.y -= uy * push
            }
            if (!fc) {
              c.x += ux * push
              c.y += uy * push
            }
            moved = true
          }
        }
        if (!moved) break
      }
      for (const sp of shown) {
        // A pin's needle ends on its point; a spot is centred on it.
        const t = fixed.has(sp)
          ? `translate(${sp.x.toFixed(1)}px, ${sp.y.toFixed(1)}px) translate(-50%, calc(-100% - var(--needle)))`
          : `translate(${sp.x.toFixed(1)}px, ${sp.y.toFixed(1)}px) translate(-50%, -50%)`
        if (t !== sp.transform) {
          sp.b.style.transform = t
          sp.transform = t
        }
        const flip = sp.x > w - LABEL_ROOM
        if (sp.b.hasAttribute('data-flip') !== flip) sp.b.toggleAttribute('data-flip', flip)
      }
      placeAim()
    }
    const render = () => {
      if (!ready || !skate) return
      renderer.render(scene, camera)
      place()
    }
    const frame = () => {
      raf = 0
      if (tween) {
        tween.k = Math.min(1, tween.k + 1 / 30)
        const e = tween.k < 0.5 ? 2 * tween.k * tween.k : 1 - (-2 * tween.k + 2) ** 2 / 2
        // Swing the direction so the camera moves around the skate instead of through it.
        controls.target.lerpVectors(tween.t0, tween.t1, e)
        const dist = tween.d0 + (tween.d1 - tween.d0) * e
        dir.copy(tween.from).lerp(tween.to, e).normalize()
        camera.position.copy(controls.target).addScaledVector(dir, dist)
        if (tween.k >= 1) tween = undefined
      }
      const moving = controls.update()
      render()
      if (tween || moving) raf = requestAnimationFrame(frame)
    }
    const kick = () => {
      if (!raf && shown) raf = requestAnimationFrame(frame)
    }
    controls.addEventListener('change', kick)

    const resize = () => {
      const w = host.clientWidth
      const h = host.clientHeight
      if (!w || !h) return
      width = w
      height = h
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.zoom = Math.min(1, camera.aspect / 1.1)
      camera.updateProjectionMatrix()
      // A new stage shape changes the fit; refit unless the skater has placed the camera.
      if (skate && !userMoved && !tween) frameAt(viewRef.current, side)
      kick()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(host)
    resize()

    // A click on the skate or background (not a drag) clears the selection; in pin mode, a tap on
    // the boot drops a pin there instead. Dragging always turns the skate.
    let down: { x: number; y: number; t: number } | undefined
    /** Where a tap in pin mode landed, until its click arrives. */
    let tapAt: readonly [number, number] | undefined
    const local = (e: PointerEvent | MouseEvent) => {
      const r = renderer.domElement.getBoundingClientRect()
      return [e.clientX - r.left, e.clientY - r.top] as const
    }
    const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY, t: e.timeStamp })
    const onUp = (e: PointerEvent) => {
      const tap = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < TAP_SLOP && e.timeStamp - down.t < TAP_MS
      down = undefined
      tapAt = tap && pinning ? local(e) : undefined
      if (tap && !pinning) onDeselectRef.current()
    }
    // The pin drops on the click that follows the tap, not on the tap itself: dropping ends pin mode,
    // and the spots under the finger would otherwise take that click.
    const onClick = () => {
      const at = tapAt
      tapAt = undefined
      if (!pinning || !at) return
      const hit = pick(at[0], at[1], true)
      if (hit) drop(hit)
    }
    // With a mouse, the aim follows the pointer, so the spot a click would pin is named before it.
    const onMove = (e: PointerEvent) => {
      if (!pinning || e.pointerType !== 'mouse' || e.buttons) return
      ;[aim.x, aim.y] = local(e)
      kick()
    }
    renderer.domElement.addEventListener('pointerdown', onDown)
    renderer.domElement.addEventListener('pointerup', onUp)
    renderer.domElement.addEventListener('pointermove', onMove)
    renderer.domElement.addEventListener('click', onClick)

    const recolor = () => {
      setSkateColors(sm.mats, readColors())
      kick()
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', recolor)
    const mo = new MutationObserver(recolor)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

    let alive = true
    engineRef.current = {
      setSkate: (next, s) => {
        geo = next
        if (skate) {
          scene.remove(skate.group)
          for (const g of skate.geoms) g.dispose()
        }
        const geoms: { dispose(): void }[] = []
        const { group } = buildSkate(next, s, sm.mats, (...d) => geoms.push(...d), lite)
        const first = !skate
        scene.add(group)
        skate = { group, geoms }
        const flipped = s !== side
        side = s
        group.updateMatrixWorld(true)
        collectSpots(next)
        zonePts = zonePoints(s, next)
        collectPins()
        box.setFromObject(group)
        const dInsole = next.insoleY - insole
        insole = next.insoleY
        if (first || !userMoved) {
          // Nobody has moved the camera: frame the new skate from the current view.
          tween = undefined
          frameAt(viewRef.current, s)
        } else {
          // Other equipment: keep the skater's orbit and zoom. Follow the boot up or down so it
          // stays put on screen, and land any view swing that was under way.
          if (tween) {
            // Measure before moving: copy() would put the camera on the target first.
            const dist = camera.position.distanceTo(controls.target)
            camera.position.copy(controls.target).addScaledVector(tween.to, dist)
            tween = undefined
          }
          controls.target.y += dInsole
          camera.position.y += dInsole
          // The other foot is a mirror image, so mirror the camera: "Inside" stays the inside.
          if (flipped) camera.position.z = 2 * controls.target.z - camera.position.z
        }
        controls.update()
        if (ready) kick()
        else
          void precompile(renderer, scene, camera).then(() => {
            if (!alive) return
            ready = true
            kick()
          })
      },
      setView: (v) => {
        // Choosing a view hands the camera back to us: swing to it and frame the skate.
        userMoved = false
        if (!skate) return
        if (shown) {
          const to = presetDir(v, side)
          const t1 = new THREE.Vector3()
          const d1 = fit(to, t1)
          controls.maxDistance = Math.max(1.6, d1 * 1.8)
          tween = {
            from: camera.position.clone().sub(controls.target).normalize(),
            to,
            k: 0,
            t0: controls.target.clone(),
            t1,
            d0: camera.position.distanceTo(controls.target),
            d1,
          }
          kick()
          return
        }
        // Hidden: no one would see the swing, so be at the new preset when shown.
        tween = undefined
        frameAt(v, side)
      },
      setActive: (on) => {
        shown = on
        if (on) resize()
        else {
          cancelAnimationFrame(raf)
          raf = 0
        }
      },
      refresh: () => {
        // Class names and labels change with marks; zone order never does. Pins come and go.
        for (const sp of spots) sp.transform = ''
        collectPins()
        kick()
      },
      setPinning: (on) => {
        pinning = on
        aim.zone = undefined
        aim.at = ''
        if (on) {
          // Start at the centre of the view, or the nearest point above or below it on the boot.
          aim.x = width / 2
          aim.y = height / 2
          search: for (let k = 0; k <= 14; k++) {
            for (const sign of k ? [-1, 1] : [1]) {
              const y = height / 2 + sign * k * height * 0.035
              if (pick(aim.x, y, false)) {
                aim.y = y
                break search
              }
            }
          }
          aim.byKey = true
          placeAim()
        }
        kick()
      },
      moveAim: (dx, dy) => {
        aim.x = Math.min(width - 2, Math.max(2, aim.x + dx))
        aim.y = Math.min(height - 2, Math.max(2, aim.y + dy))
        aim.byKey = true
        placeAim()
      },
      dropAtAim: () => {
        const hit = pick(aim.x, aim.y, true)
        if (hit) drop(hit)
        return !!hit
      },
    }

    return () => {
      alive = false
      cancelAnimationFrame(raf)
      ro.disconnect()
      mq.removeEventListener('change', recolor)
      mo.disconnect()
      controls.dispose()
      renderer.domElement.removeEventListener('pointerdown', onDown)
      renderer.domElement.removeEventListener('pointerup', onUp)
      renderer.domElement.removeEventListener('pointermove', onMove)
      renderer.domElement.removeEventListener('click', onClick)
      if (skate) for (const g of skate.geoms) g.dispose()
      for (const d of disposables) d.dispose()
      renderer.dispose()
      // Hand the GPU context back now; browsers cap live contexts and drop the oldest.
      renderer.forceContextLoss()
      renderer.domElement.remove()
      engineRef.current = null
    }
  }, [])

  useEffect(() => engineRef.current?.setActive(active), [active])
  useEffect(() => engineRef.current?.setSkate(geoFor(wheels, model.kind, model.boot), s), [s, wheels, model.kind, model.boot])
  useEffect(() => engineRef.current?.setView(view), [view])
  // Marks change the buttons; reposition them on the next frame.
  useEffect(() => engineRef.current?.refresh(), [marks, selected])

  // Pin mode ends when the view is hidden or the other skate is shown.
  const [pinScope, setPinScope] = useState({ active, s })
  if (pinScope.active !== active || pinScope.s !== s) {
    setPinScope({ active, s })
    setPinning(false)
  }
  useEffect(() => {
    engineRef.current?.setPinning(pinning)
    if (!pinning) return
    // Focus goes to the aim, so the arrow keys work straight away (and a screen reader hears how).
    aimRef.current?.focus({ preventScroll: true })
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const inside = !!hostRef.current?.contains(document.activeElement)
      setPinning(false)
      if (inside) toggleRef.current?.focus({ preventScroll: true })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pinning])
  useEffect(() => {
    if (!fullNote) return
    const t = setTimeout(() => setFullNote(false), 5000)
    return () => clearTimeout(t)
  }, [fullNote])

  const pins = marks.filter((m) => m.pin)
  const full = pins.length >= MAX_PINS
  const coarse = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches

  const togglePin = () => {
    if (pinning) return setPinning(false)
    if (full) return setFullNote(true)
    setSaid('')
    onDeselect()
    setPinning(true)
  }
  const onAimKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const step = e.shiftKey ? AIM_STEP * 4 : AIM_STEP
    const move: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    const d = move[e.key]
    if (!d) return
    e.preventDefault()
    engineRef.current?.moveAim(d[0], d[1])
  }

  return (
    <div className="s3d" ref={hostRef} hidden={!active}>
      {failed && <p className="s3d-fallback">3D needs WebGL, which is turned off here. Switch to the drawing.</p>}
      {!failed && (
        <button
          ref={toggleRef}
          type="button"
          className="s3d-pinbtn"
          aria-pressed={pinning}
          aria-disabled={full && !pinning ? true : undefined}
          aria-describedby={hintId}
          onClick={togglePin}
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M8 9.2v5.3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="8" cy="5.4" r="3.9" fill="currentColor" />
          </svg>
          Drop a pin
        </button>
      )}
      <p className="s3d-pinhint" id={hintId} hidden={!pinning && !fullNote}>
        {full && !pinning
          ? `Up to ${MAX_PINS} pins per skate. Remove one to add another.`
          : coarse
            ? 'Tap the boot where it hurts.'
            : 'Click the boot where it hurts, or aim with the arrow keys and press Enter. Esc cancels.'}
      </p>
      <div className="s3d-layer" ref={layerRef} data-pinning={pinning || undefined}>
        {ZONES.map((z) => {
          const m = spotMark(marks, z.id)
          const sel = !!m && selected === m.id
          return (
            <button
              key={z.id}
              type="button"
              data-zone={z.id}
              data-name={z.name}
              hidden
              className={`s3d-spot${m ? ' is-marked' : ''}${sel ? ' is-selected' : ''}`}
              data-sev={m?.severity}
              data-feel={m?.sensation}
              data-mark-id={m?.id}
              aria-label={`${z.name}${m ? `, marked ${m.severity} of 3` : ''}`}
              aria-expanded={sel}
              aria-controls={sel ? 'mark-editor' : undefined}
              title={`${z.name} · ${z.anatomy}`}
              onClick={() => onZone(z.id)}
            />
          )
        })}
        {pins.map((m) => {
          const name = markName(m)
          const sel = selected === m.id
          return (
            <button
              key={m.id}
              type="button"
              data-pin=""
              data-u={m.pin!.u}
              data-v={m.pin!.v}
              data-h={m.pin!.h}
              data-view={m.pin!.view}
              data-name={name}
              data-mark-id={m.id}
              hidden
              className={`s3d-pin${sel ? ' is-selected' : ''}`}
              data-sev={m.severity}
              data-feel={m.sensation}
              aria-label={`${name}, marked ${m.severity} of 3`}
              aria-expanded={sel}
              aria-controls={sel ? 'mark-editor' : undefined}
              title={`${name} · ${ZONE_BY_ID[m.zone].anatomy}`}
              onClick={() => onMark(m.id)}
            >
              <span className="s3d-pin-needle" aria-hidden="true" />
              <span className="s3d-pin-tip" aria-hidden="true" />
            </button>
          )
        })}
        {pinning && (
          <button
            ref={aimRef}
            type="button"
            className="s3d-aim"
            data-off={aimZone ? undefined : ''}
            data-name={aimZone ? `Near ${ZONE_BY_ID[aimZone].name}` : 'Off the boot'}
            aria-label={aimZone ? `Drop the pin here, near ${ZONE_BY_ID[aimZone].name}` : 'Pin aim, off the boot'}
            aria-describedby={hintId}
            onKeyDown={onAimKey}
            onClick={() => engineRef.current?.dropAtAim()}
          >
            <svg viewBox="-16 -16 32 32" aria-hidden="true">
              <g fill="none" strokeLinecap="round">
                <g className="s3d-aim-halo" strokeWidth="4.5">
                  <circle r="10" />
                  <path d="M0-15.5v4M0 15.5v-4M-15.5 0h4M15.5 0h-4" />
                </g>
                <g stroke="currentColor" strokeWidth="2">
                  <circle className="s3d-aim-ring" r="10" />
                  <path d="M0-15.5v4M0 15.5v-4M-15.5 0h4M15.5 0h-4" />
                </g>
              </g>
              <circle r="2" fill="currentColor" />
            </svg>
          </button>
        )}
      </div>
      <p className="s3d-live" role="status">
        {pinning ? said : ''}
      </p>
      <p className="s3d-hint">{pinning ? 'Drag to turn · tap to pin' : 'Drag to turn the skate'}</p>
    </div>
  )
}

function readColors() {
  const cs = getComputedStyle(document.documentElement)
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback
  return {
    frame: v('--m3-frame', '#3556d6'),
    wheel: v('--m3-wheel', '#e9eef2'),
    hub: v('--m3-hub', '#1b2129'),
  }
}
