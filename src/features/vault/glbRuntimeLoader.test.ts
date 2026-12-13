import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CHUNK_BIN, CHUNK_JSON, GLB_MAGIC, GLB_VERSION } from './glbInspector'
import { loadVerifiedGlbFromBuffer } from './glbRuntimeLoader'
import { loadStoredGlbBytes, storeValidatedGlb } from './localGlbStore'

function createMinimalValidTriangleGlb(): ArrayBuffer {
  // 3 vertices (9 float32 = 36 bytes) forming a meter-scale helmet triangle + 3 uint16 indices (6 bytes + 2 pad = 8 bytes) => 44 bytes BIN
  const binBuffer = new ArrayBuffer(44)
  const f32 = new Float32Array(binBuffer, 0, 9)
  f32.set([
    -0.11, -0.1, 0.05,
     0.11, -0.1, 0.05,
     0.0,   0.14, 0.08,
  ])
  const u16 = new Uint16Array(binBuffer, 36, 3)
  u16.set([0, 1, 2])

  const gltfJson = {
    asset: { version: '2.0', generator: 'HAI Unit Test GLB' },
    buffers: [{ byteLength: 44 }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36, target: 34962 },
      { buffer: 0, byteOffset: 36, byteLength: 6, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0,
        byteOffset: 0,
        componentType: 5126,
        count: 3,
        type: 'VEC3',
        min: [-0.11, -0.1, 0.05],
        max: [0.11, 0.14, 0.08],
      },
      {
        bufferView: 1,
        byteOffset: 0,
        componentType: 5123,
        count: 3,
        type: 'SCALAR',
      },
    ],
    meshes: [
      { name: 'VerseShell', primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] },
      { name: 'HeadOccluderMesh', primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] },
    ],
    nodes: [
      { name: 'HeadAnchor', children: [1, 2] },
      { name: 'HelmetVisual', mesh: 0 },
      { name: 'HeadOccluder', mesh: 1 },
    ],
    scenes: [{ nodes: [0] }],
    scene: 0,
  }

  const rawJson = new TextEncoder().encode(JSON.stringify(gltfJson))
  const paddedJsonLen = Math.ceil(rawJson.length / 4) * 4
  const jsonBytes = new Uint8Array(paddedJsonLen)
  jsonBytes.fill(0x20)
  jsonBytes.set(rawJson)

  const totalLen = 12 + 8 + paddedJsonLen + 8 + 44
  const out = new ArrayBuffer(totalLen)
  const view = new DataView(out)
  view.setUint32(0, GLB_MAGIC, true)
  view.setUint32(4, GLB_VERSION, true)
  view.setUint32(8, totalLen, true)
  view.setUint32(12, paddedJsonLen, true)
  view.setUint32(16, CHUNK_JSON, true)
  new Uint8Array(out, 20, paddedJsonLen).set(jsonBytes)

  const binHeaderOffset = 20 + paddedJsonLen
  view.setUint32(binHeaderOffset, 44, true)
  view.setUint32(binHeaderOffset + 4, CHUNK_BIN, true)
  new Uint8Array(out, binHeaderOffset + 8, 44).set(new Uint8Array(binBuffer))
  return out
}

describe('SHA-256 verified GLB vault storage & GLTFLoader runtime instantiation', () => {
  it('stores a validated GLB, verifies SHA-256, configures embedded HeadOccluder as depth-only, and disposes cleanly', async () => {
    const glbBytes = createMinimalValidTriangleGlb()
    const stored = await storeValidatedGlb('verse_helmet_candidate.glb', glbBytes)
    expect(stored.ok).toBe(true)
    expect(stored.record).not.toBeNull()

    const reloaded = await loadStoredGlbBytes(stored.record!.sha256)
    expect(reloaded).not.toBeNull()

    const instance = await loadVerifiedGlbFromBuffer(reloaded!, stored.record!.sha256)
    expect(instance.meshCount).toBe(2)
    expect(instance.hasEmbeddedOccluder).toBe(true)
    expect(instance.boundsMeters.width).toBeCloseTo(0.22, 3)
    expect(instance.boundsMeters.height).toBeCloseTo(0.24, 3)

    let foundDepthOnlyOccluder = false
    instance.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.name.toLowerCase().includes('occluder')) {
        const mat = obj.material as THREE.Material
        expect(mat.colorWrite).toBe(false)
        expect(mat.depthWrite).toBe(true)
        expect(obj.renderOrder).toBe(-1)
        foundDepthOnlyOccluder = true
      }
    })
    expect(foundDepthOnlyOccluder).toBe(true)

    instance.dispose()
  })

  it('rejects loading when the expected SHA-256 digest does not match binary bytes', async () => {
    const glbBytes = createMinimalValidTriangleGlb()
    await expect(loadVerifiedGlbFromBuffer(glbBytes, '0'.repeat(64))).rejects.toThrow(
      /SHA-256 integrity mismatch/,
    )
  })
})
