import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

/**
 * Soft studio reflections for the carbon clearcoat and aluminium. Returns the render
 * target so callers can dispose all of it (texture and framebuffer), not just the texture.
 */
export function studioEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const env = pmrem.fromScene(room, 0.04)
  room.dispose()
  pmrem.dispose()
  return env
}

/**
 * Compiles every shader before the first frame. Where the browser supports parallel
 * compilation this happens off the main thread, so the first render doesn't stall the page.
 * Elsewhere it would block just the same, so the first render compiles as before.
 */
export async function precompile(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  if (!renderer.extensions.has('KHR_parallel_shader_compile')) return
  try {
    await renderer.compileAsync(scene, camera)
  } catch {
    // Older drivers: the first render compiles synchronously instead.
  }
}
