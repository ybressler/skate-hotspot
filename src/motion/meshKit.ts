import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** Small geometry helpers shared by the skate parts. */

/** Copies of `g` moved to each position, merged into one geometry (one draw call). */
export function mergeAt(g: THREE.BufferGeometry, at: [number, number, number][]): THREE.BufferGeometry {
  return mergeGeometries(at.map(([x, y, z]) => g.clone().translate(x, y, z)))
}

/** `g` turned so its local +z (or +y) points along `dir`, then moved to `at`. */
export function placed(g: THREE.BufferGeometry, at: THREE.Vector3, dir: THREE.Vector3, from = new THREE.Vector3(0, 0, 1)) {
  const q = new THREE.Quaternion().setFromUnitVectors(from, dir)
  return g.clone().applyQuaternion(q).translate(at.x, at.y, at.z)
}

/**
 * Sweeps a rounded cross-section along a path and caps both ends. At each point the section's
 * half-sizes are `rn` along `normals[i]` and `rb` along the binormal; `exp` > 2 squares it off.
 * Faces point outward because the frame (tangent, normal, binormal) is right-handed.
 */
export function sweep(path: THREE.Vector3[], normals: THREE.Vector3[], rn: number[], rb: number[], ring: number, exp: number): THREE.BufferGeometry {
  const n = path.length
  const pos = new Float32Array((n * ring + 2) * 3)
  const uv = new Float32Array((n * ring + 2) * 2)
  const t = new THREE.Vector3()
  const nn = new THREE.Vector3()
  const bb = new THREE.Vector3()
  const se = (v: number) => Math.sign(v) * Math.abs(v) ** (2 / exp)
  for (let i = 0; i < n; i++) {
    t.subVectors(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]).normalize()
    nn.copy(normals[i]).addScaledVector(t, -normals[i].dot(t)).normalize()
    bb.crossVectors(t, nn)
    for (let k = 0; k < ring; k++) {
      const a = (2 * Math.PI * k) / ring
      const cn = rn[i] * se(Math.cos(a))
      const cb = rb[i] * se(Math.sin(a))
      const o = i * ring + k
      pos[o * 3] = path[i].x + nn.x * cn + bb.x * cb
      pos[o * 3 + 1] = path[i].y + nn.y * cn + bb.y * cb
      pos[o * 3 + 2] = path[i].z + nn.z * cn + bb.z * cb
      uv[o * 2] = i / (n - 1)
      uv[o * 2 + 1] = k / ring
    }
  }
  const c0 = n * ring
  const c1 = c0 + 1
  pos.set([path[0].x, path[0].y, path[0].z], c0 * 3)
  pos.set([path[n - 1].x, path[n - 1].y, path[n - 1].z], c1 * 3)
  const idx: number[] = []
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < ring; k++) {
      const a = i * ring + k
      const b = i * ring + ((k + 1) % ring)
      idx.push(a, b, a + ring, b, b + ring, a + ring)
    }
  }
  const lastRow = (n - 1) * ring
  for (let k = 0; k < ring; k++) {
    idx.push(c0, (k + 1) % ring, k)
    idx.push(c1, lastRow + k, lastRow + ((k + 1) % ring))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** Splits a non-indexed geometry into one geometry per material index (for extrusions: faces, then edges). */
export function splitGroups(g: THREE.BufferGeometry): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = []
  const byMaterial = new Map<number, { start: number; count: number }[]>()
  for (const gr of g.groups) byMaterial.set(gr.materialIndex ?? 0, [...(byMaterial.get(gr.materialIndex ?? 0) ?? []), gr])
  for (const [mi, ranges] of [...byMaterial].sort((a, b) => a[0] - b[0])) {
    const part = new THREE.BufferGeometry()
    for (const [name, attr] of Object.entries(g.attributes)) {
      const a = attr as THREE.BufferAttribute
      const arr = new Float32Array(ranges.reduce((n, r) => n + r.count, 0) * a.itemSize)
      let o = 0
      for (const r of ranges) {
        const chunk = (a.array as Float32Array).subarray(r.start * a.itemSize, (r.start + r.count) * a.itemSize)
        arr.set(chunk, o)
        o += chunk.length
      }
      part.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize))
    }
    out[mi] = part
  }
  return out
}

export function roundedRect(w: number, d: number, r: number): THREE.Shape {
  const x = w / 2
  const y = d / 2
  const sh = new THREE.Shape()
  sh.moveTo(-x + r, -y)
  sh.lineTo(x - r, -y)
  sh.quadraticCurveTo(x, -y, x, -y + r)
  sh.lineTo(x, y - r)
  sh.quadraticCurveTo(x, y, x - r, y)
  sh.lineTo(-x + r, y)
  sh.quadraticCurveTo(-x, y, -x, y - r)
  sh.lineTo(-x, -y + r)
  sh.quadraticCurveTo(-x, -y, -x + r, -y)
  return sh
}
