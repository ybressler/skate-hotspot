import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { WheelSetup } from '../domain/equipment'
import type { SkateModel } from '../domain/model'
import type { PainMark, ZoneId } from '../domain/types'
import { ZONES, ZONE_BY_ID, type ViewId } from '../domain/zones'
import { DEFAULT_GEO, geoFor, type Geo } from '../motion/kinematics'
import { precompile, studioEnvironment } from '../motion/lighting'
import { buildSkate, makeSkateMaterials, setSkateColors, zoneLocal } from '../motion/skateMesh'
import { lowPower } from '../motion/lowPower'
import './skate3d.css'

interface Props {
  /** False while the drawing is shown instead: the view stays built but hidden and draws nothing. */
  active?: boolean
  model: SkateModel
  wheels: WheelSetup
  marks: PainMark[]
  selected?: ZoneId
  view: ViewId
  onZone: (z: ZoneId) => void
  onDeselect: () => void
}

/** Where the camera looks for the default 4×110 skate; it follows the boot up or down for other setups. */
const TARGET = new THREE.Vector3(0, 0.11, 0)
const targetY = (geo: Geo) => TARGET.y + geo.insoleY - DEFAULT_GEO.insoleY
const DIST = 0.82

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

/** Width of a name label, for flipping it to the left near the right edge. */
const LABEL_ROOM = 150

interface Spot {
  b: HTMLButtonElement
  zone: (typeof ZONES)[number]
  local: THREE.Vector3
  x: number
  y: number
  /** Last transform written, so a still camera writes nothing. */
  transform: string
}

interface Engine {
  setSkate: (geo: Geo, s: 1 | -1) => void
  setView: (v: ViewId) => void
  setActive: (on: boolean) => void
  refresh: () => void
}

export default function Skate3D({ active = true, model, wheels, marks, selected, view, onZone, onDeselect }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const layerRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<Engine | null>(null)
  const [failed, setFailed] = useState(false)
  const s: 1 | -1 = model.side === 'R' ? 1 : -1
  const onDeselectRef = useRef(onDeselect)
  const viewRef = useRef(view)
  useEffect(() => {
    onDeselectRef.current = onDeselect
    viewRef.current = view
  }, [onDeselect, view])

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
    let spots: Spot[] = []
    // Nothing is drawn until the shaders are compiled, so the first frame doesn't stall the page.
    let ready = false
    // While hidden behind the drawing nothing is drawn; the next frame waits until it's shown.
    let shown = true
    let raf = 0
    let tween: { from: THREE.Vector3; to: THREE.Vector3; k: number } | undefined
    const coarse = window.matchMedia('(pointer: coarse)')
    const dir = new THREE.Vector3()
    const p = new THREE.Vector3()
    // Canvas size in CSS pixels, kept by resize() so drawing a frame never reads layout.
    let width = 0
    let height = 0

    const collectSpots = (geo: Geo) => {
      spots = Array.from(layer.querySelectorAll<HTMLButtonElement>('button[data-zone]')).map((b) => {
        const zone = ZONE_BY_ID[b.dataset.zone as ZoneId]
        return { b, zone, local: zoneLocal(zone.id, side, geo), x: 0, y: 0, transform: '' }
      })
    }

    const place = () => {
      const w = width
      const h = height
      dir.copy(camera.position).sub(controls.target).normalize()
      const shown: Spot[] = []
      for (const sp of spots) {
        p.copy(sp.local).project(camera)
        sp.x = ((p.x + 1) / 2) * w
        sp.y = ((1 - p.y) / 2) * h
        const show = visibleFrom(sp.zone, dir, side, sp.b.classList.contains('is-marked')) && sp.x > 0 && sp.x < w && sp.y > 0 && sp.y < h
        if (sp.b.hidden === show) sp.b.hidden = !show
        if (show) shown.push(sp)
      }
      // Only dots that would touch are nudged apart, each by the least that keeps both tappable.
      const min = coarse.matches ? 24 : 20
      for (let pass = 0; pass < 4; pass++) {
        let moved = false
        for (let i = 0; i < shown.length; i++) {
          for (let j = i + 1; j < shown.length; j++) {
            const a = shown[i]
            const c = shown[j]
            const dx = c.x - a.x
            const dy = c.y - a.y
            const d = Math.hypot(dx, dy)
            if (d >= min) continue
            const ux = d > 0.01 ? dx / d : 1
            const uy = d > 0.01 ? dy / d : 0
            const push = (min - d) / 2
            a.x -= ux * push
            a.y -= uy * push
            c.x += ux * push
            c.y += uy * push
            moved = true
          }
        }
        if (!moved) break
      }
      for (const sp of shown) {
        const t = `translate(${sp.x.toFixed(1)}px, ${sp.y.toFixed(1)}px) translate(-50%, -50%)`
        if (t !== sp.transform) {
          sp.b.style.transform = t
          sp.transform = t
        }
        const flip = sp.x > w - LABEL_ROOM
        if (sp.b.hasAttribute('data-flip') !== flip) sp.b.toggleAttribute('data-flip', flip)
      }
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
        const dist = camera.position.distanceTo(controls.target)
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
      kick()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(host)
    resize()

    // A click on the skate or background (not a drag) clears the selection.
    let down: { x: number; y: number } | undefined
    const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY })
    const onUp = (e: PointerEvent) => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) onDeselectRef.current()
      down = undefined
    }
    renderer.domElement.addEventListener('pointerdown', onDown)
    renderer.domElement.addEventListener('pointerup', onUp)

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
      setSkate: (geo, s) => {
        if (skate) {
          scene.remove(skate.group)
          for (const g of skate.geoms) g.dispose()
        }
        const geoms: { dispose(): void }[] = []
        const { group } = buildSkate(geo, s, sm.mats, (...d) => geoms.push(...d), lite)
        const first = !skate
        scene.add(group)
        skate = { group, geoms }
        const flipped = s !== side
        side = s
        collectSpots(geo)
        if (first) {
          controls.target.set(0, targetY(geo), 0)
          camera.position.copy(controls.target).addScaledVector(presetDir(viewRef.current, s, dir), DIST)
        } else {
          // Other equipment: keep the skater's orbit and zoom. Follow the boot up or down so it
          // stays put on screen, and land any view swing that was under way.
          if (tween) {
            // Measure before moving: copy() would put the camera on the target first.
            const dist = camera.position.distanceTo(controls.target)
            camera.position.copy(controls.target).addScaledVector(tween.to, dist)
            tween = undefined
          }
          const dy = targetY(geo) - controls.target.y
          controls.target.y += dy
          camera.position.y += dy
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
        if (shown) {
          tween = { from: camera.position.clone().sub(controls.target).normalize(), to: presetDir(v, side), k: 0 }
          kick()
          return
        }
        // Hidden: no one would see the swing, so be at the new preset when shown.
        tween = undefined
        const dist = camera.position.distanceTo(controls.target)
        camera.position.copy(controls.target).addScaledVector(presetDir(v, side, dir), dist)
        controls.update()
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
        // Class names and labels change with marks; zone order never does.
        for (const sp of spots) sp.transform = ''
        kick()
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
  useEffect(() => engineRef.current?.setSkate(geoFor(wheels, model.kind), s), [s, wheels, model.kind])
  useEffect(() => engineRef.current?.setView(view), [view])
  // Marks change the buttons; reposition them on the next frame.
  useEffect(() => engineRef.current?.refresh(), [marks, selected])

  const byZone = new Map(marks.map((m) => [m.zone, m]))

  return (
    <div className="s3d" ref={hostRef} hidden={!active}>
      {failed && <p className="s3d-fallback">3D needs WebGL, which is turned off here. Switch to the drawing.</p>}
      <div className="s3d-layer" ref={layerRef}>
        {ZONES.map((z) => {
          const m = byZone.get(z.id)
          const sel = selected === z.id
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
              aria-label={`${z.name}${m ? `, marked ${m.severity} of 3` : ''}`}
              aria-expanded={sel}
              aria-controls={sel ? 'mark-editor' : undefined}
              title={`${z.name} · ${z.anatomy}`}
              onClick={() => onZone(z.id)}
            />
          )
        })}
      </div>
      <p className="s3d-hint">Drag to turn the skate</p>
    </div>
  )
}

function readColors() {
  const cs = getComputedStyle(document.documentElement)
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback
  return {
    carbon: v('--m3-carbon', '#2a333c'),
    frame: v('--m3-frame', '#3556d6'),
    wheel: v('--m3-wheel', '#e9eef2'),
    hub: v('--m3-hub', '#1b2129'),
    upper: v('--m3-upper', '#e9ecf0'),
    fabric: v('--m3-fabric', '#15181c'),
  }
}
