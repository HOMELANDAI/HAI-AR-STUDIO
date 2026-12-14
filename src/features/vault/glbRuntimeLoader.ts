import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

/**
 * SHA-256-Verified Three.js GLB Runtime Loader & Deterministic GPU Disposer
 * (F-02, F-06, MA-04, MA-05, Gate G4).
 *
 * - Verifies exact SHA-256 digest of binary bytes prior to parsing.
 * - Parses offline from memory (`GLTFLoader.parse`) with zero network calls.
 * - Configures any embedded node/mesh named `*occluder*` as a depth-only
 *   occluder (`colorWrite = false`, `depthWrite = true`, `renderOrder = -1`).
 * - Measures metric bounding box (`THREE.Box3`) and exposes deterministic GPU
 *   resource cleanup so switching effects leaks zero geometries/materials/textures.
 */

export type LoadedGlbInstance = Readonly<{
  sha256: string
  scene: THREE.Group
  hasEmbeddedOccluder: boolean
  boundsMeters: Readonly<{ width: number; height: number; depth: number }>
  meshCount: number
  dispose: () => void
}>

async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

function disposeMaterial(mat: THREE.Material): void {
  const record = mat as unknown as Record<string, unknown>
  for (const val of Object.values(record)) {
    if (val instanceof THREE.Texture) {
      val.dispose()
    }
  }
  mat.dispose()
}

export function disposeObject3DResources(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose()
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const m of mats) {
        if (m) disposeMaterial(m)
      }
    }
  })
}

export async function loadVerifiedGlbFromBuffer(
  buffer: ArrayBuffer,
  expectedSha256: string,
): Promise<LoadedGlbInstance> {
  const actualSha = await sha256Hex(buffer)
  if (actualSha !== expectedSha256.toLowerCase()) {
    throw new Error(
      `GLB SHA-256 integrity mismatch (expected ${expectedSha256.slice(0, 12)}, got ${actualSha.slice(0, 12)}).`,
    )
  }

  const loader = new GLTFLoader()
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(
      buffer,
      '',
      (parsed) => resolve({ scene: parsed.scene }),
      (err) => reject(err instanceof Error ? err : new Error('GLTFLoader parse error')),
    )
  })

  let hasEmbeddedOccluder = false
  let meshCount = 0

  gltf.scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      meshCount++
      const chainNames = `${obj.name} ${obj.parent?.name ?? ''}`.toLowerCase()
      if (chainNames.includes('occluder') || chainNames.includes('occlusion')) {
        hasEmbeddedOccluder = true
        const oldMats = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const m of oldMats) {
          if (m) disposeMaterial(m)
        }
        obj.material = new THREE.MeshBasicMaterial({
          colorWrite: false,
          depthWrite: true,
        })
        obj.renderOrder = -1
        obj.castShadow = false
        obj.receiveShadow = false
      } else {
        obj.castShadow = true
        obj.receiveShadow = true
      }
    }
  })

  const box = new THREE.Box3().setFromObject(gltf.scene)
  const size = new THREE.Vector3()
  if (!box.isEmpty()) {
    box.getSize(size)
  }

  let disposed = false
  return Object.freeze({
    sha256: actualSha,
    scene: gltf.scene,
    hasEmbeddedOccluder,
    boundsMeters: Object.freeze({
      width: Number(size.x.toFixed(4)),
      height: Number(size.y.toFixed(4)),
      depth: Number(size.z.toFixed(4)),
    }),
    meshCount,
    dispose: () => {
      if (disposed) return
      disposed = true
      disposeObject3DResources(gltf.scene)
    },
  })
}
