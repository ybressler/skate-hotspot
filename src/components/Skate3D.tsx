import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import type { WheelSetup } from '../domain/equipment'
import type { SkateModel } from '../domain/model'
import type { PainMark, ZoneId } from '../domain/types'
import { ZONES, type ViewId } from '../domain/zones'
import { geoFor } from '../motion/kinematics'
import { buildSkate, makeSkateMaterials, setSkateColors, zoneLocal } from '../motion/skateMesh'
import { lowPower } from '../motion/lowPower'
import './skate3d.css'

interface Props {
  model: SkateModel
  wheels: WheelSetup
  marks: PainMark[]
  selected?: ZoneId
  view: ViewId
  onZone: (z: ZoneId) => void
  onDeselect: () => void
}

const TARGET = new THREE.Vector3(0, 0.11, 0)

/** Camera direction (from the target) for each preset, in skate-local terms; s flips medial/lateral. */
function presetDir(view: ViewId | 'free', s: 1 | -1): THREE.Vector3 {
  switch (view) {
    case 'plan':
      // From above with the toe pointing right, like the drawing's plan view.
      return new THREE.Vector3(-0.12, 0.88, 0.46).normalize()
    case 'medial':
      return new THREE.Vector3(0.15, 0.28, -s * 0.95).normalize()
    case 'lateral':
      return new THREE.Vector3(0.15, 0.28, s * 0.95).normalize()
    case 'rear':
      return new THREE.Vector3(-0.95, 0.35, s * 0.18).normalize()
    default:
      return new THREE.Vector3(0.5, 0.6, -s * 0.6).normalize()
  }
}

/**
 * A spot is shown when the camera looks from one of the directions its 2D views use:
 * from above for plan spots, from the inside for medial ones, and so on.
 */
function visibleFrom(zone: (typeof ZONES)[number], dir: THREE.Vector3, s: 1 | -1): boolean {
  const at = zone.at
  if (at.plan && dir.y > 0.55) return true
  if (at.medial && -s * dir.z > 0.32) return true
  if (at.lateral && s * dir.z > 0.32) return true
  if (at.rear && -dir.x > 0.32) return true
  return false
}

export default function Skate3D({ model, wheels, marks, selected, view, onZone, onDeselect }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const layerRef = useRef<HTMLDivElement>(null)
  const apiRef = useRef<{ setView: (v: ViewId) => void; refresh: () => void } | null>(null)
  const [failed, setFailed] = useState(false)
  const s: 1 | -1 = model.side === 'R' ? 1 : -1
  const onDeselectRef = useRef(onDeselect)
  const viewRef = useRef(view)
  useEffect(() => {
    onDeselectRef.current = onDeselect
    viewRef.current = view
  }, [onDeselect, view])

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
    const pmrem = new THREE.PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    scene.environment = pmrem.fromScene(room, 0.04).texture
    scene.environmentIntensity = 0.6
    room.dispose()
    pmrem.dispose()
    track(scene.environment)
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a99a8, 0.8))
    const key = new THREE.DirectionalLight(0xffffff, 2)
    key.position.set(0.6, 1.4, 0.8)
    key.castShadow = true
    key.shadow.mapSize.set(1024, 1024)
    Object.assign(key.shadow.camera, { left: -0.4, right: 0.4, top: 0.4, bottom: -0.4, near: 0.1, far: 4 })
    scene.add(key)
    const shadowMat = new THREE.ShadowMaterial({ opacity: 0.16 })
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shadowMat)
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    scene.add(floor)
    track(floor.geometry, shadowMat)

    const geo = geoFor(wheels, model.kind)
    const sm = makeSkateMaterials(readColors())
    track({ dispose: sm.dispose })
    const { group } = buildSkate(geo, s, sm.mats, track)
    scene.add(group)

    const camera = new THREE.PerspectiveCamera(30, 1, 0.02, 10)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.target.copy(TARGET)
    controls.enableDamping = true
    controls.enablePan = false
    controls.minDistance = 0.45
    controls.maxDistance = 1.6
    const DIST = 0.82
    camera.position.copy(TARGET).addScaledVector(presetDir(viewRef.current, s), DIST)

    const buttons = () => Array.from(layer.querySelectorAll<HTMLButtonElement>('button[data-zone]'))
    let raf = 0
    let tween: { from: THREE.Vector3; to: THREE.Vector3; k: number } | undefined

    const place = () => {
      const w = host.clientWidth
      const h = host.clientHeight
      const dir = camera.position.clone().sub(TARGET).normalize()
      const shown: { b: HTMLButtonElement; x: number; y: number }[] = []
      for (const b of buttons()) {
        const zone = ZONES.find((z) => z.id === b.dataset.zone)!
        const p = zoneLocal(zone.id, s, geo).project(camera)
        const x = ((p.x + 1) / 2) * w
        const y = ((1 - p.y) / 2) * h
        const show = visibleFrom(zone, dir, s) && x > 0 && x < w && y > 0 && y < h
        b.hidden = !show
        if (show) shown.push({ b, x, y })
      }
      // Nudge overlapping spots apart so every one can be tapped (a few pixels at most).
      const min = window.matchMedia('(pointer: coarse)').matches ? 34 : 28
      for (let pass = 0; pass < 6; pass++) {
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
          }
        }
      }
      for (const { b, x, y } of shown) b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`
    }
    const render = () => {
      renderer.render(scene, camera)
      place()
    }
    const frame = () => {
      raf = 0
      if (tween) {
        tween.k = Math.min(1, tween.k + 1 / 30)
        const e = tween.k < 0.5 ? 2 * tween.k * tween.k : 1 - (-2 * tween.k + 2) ** 2 / 2
        // Slerp the direction so the camera swings around the skate instead of through it.
        const d = tween.from.clone().lerp(tween.to, e).normalize()
        const dist = camera.position.distanceTo(TARGET)
        camera.position.copy(TARGET).addScaledVector(d, dist)
        if (tween.k >= 1) tween = undefined
      }
      const moving = controls.update()
      render()
      if (tween || moving) raf = requestAnimationFrame(frame)
    }
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(frame)
    }
    controls.addEventListener('change', kick)

    const resize = () => {
      const w = host.clientWidth
      const h = host.clientHeight
      if (!w || !h) return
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

    apiRef.current = {
      setView: (v) => {
        tween = { from: camera.position.clone().sub(TARGET).normalize(), to: presetDir(v, s), k: 0 }
        kick()
      },
      refresh: kick,
    }

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      mq.removeEventListener('change', recolor)
      mo.disconnect()
      controls.dispose()
      renderer.domElement.removeEventListener('pointerdown', onDown)
      renderer.domElement.removeEventListener('pointerup', onUp)
      for (const d of disposables) d.dispose()
      renderer.dispose()
      renderer.domElement.remove()
      apiRef.current = null
    }
    // The camera preset is applied separately, so changing tabs doesn't rebuild the scene.
  }, [s, wheels, model.kind])

  useEffect(() => apiRef.current?.setView(view), [view])
  // Marks change the buttons; reposition them on the next frame.
  useEffect(() => apiRef.current?.refresh(), [marks, selected])

  const byZone = new Map(marks.map((m) => [m.zone, m]))

  return (
    <div className="s3d" ref={hostRef}>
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
  }
}
