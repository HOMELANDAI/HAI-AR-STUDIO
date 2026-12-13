import { describe, expect, it } from 'vitest'
import { CHUNK_BIN, CHUNK_JSON, GLB_MAGIC, GLB_VERSION, inspectGlbBuffer } from './glbInspector'

function buildTestGlb(gltfJson: Record<string, unknown>, binLength = 12): ArrayBuffer {
  const rawJson = new TextEncoder().encode(JSON.stringify(gltfJson))
  const paddedJsonLen = Math.ceil(rawJson.length / 4) * 4
  const jsonChunk = new Uint8Array(paddedJsonLen)
  jsonChunk.fill(0x20) // space padding per glTF 2.0 spec
  jsonChunk.set(rawJson)

  const paddedBinLen = Math.ceil(binLength / 4) * 4
  const totalLength = 12 + 8 + paddedJsonLen + (paddedBinLen > 0 ? 8 + paddedBinLen : 0)
  const buffer = new ArrayBuffer(totalLength)
  const view = new DataView(buffer)

  view.setUint32(0, GLB_MAGIC, true)
  view.setUint32(4, GLB_VERSION, true)
  view.setUint32(8, totalLength, true)

  view.setUint32(12, paddedJsonLen, true)
  view.setUint32(16, CHUNK_JSON, true)
  new Uint8Array(buffer, 20, paddedJsonLen).set(jsonChunk)

  if (paddedBinLen > 0) {
    const binOffset = 20 + paddedJsonLen
    view.setUint32(binOffset, paddedBinLen, true)
    view.setUint32(binOffset + 4, CHUNK_BIN, true)
  }
  return buffer
}

describe('offline GLB binary inspector', () => {
  it('validates a well-formed meter-scale glTF 2.0 helmet container', async () => {
    const glb = buildTestGlb({
      asset: { version: '2.0', generator: 'HAI Test Pipeline' },
      extensionsUsed: ['KHR_texture_basisu'],
      nodes: [{ name: 'HeadAnchor' }, { name: 'HeadOccluder', mesh: 0 }],
      materials: [{ name: 'CarbonShell' }],
      textures: [{}],
      accessors: [
        { count: 3600, type: 'SCALAR' },
        { count: 1800, type: 'VEC3', min: [-0.12, -0.14, -0.15], max: [0.12, 0.16, 0.14] },
      ],
      meshes: [
        {
          name: 'VerseHelmet',
          primitives: [{ indices: 0, attributes: { POSITION: 1 }, material: 0 }],
        },
      ],
    })
    const report = await inspectGlbBuffer('hai_verse_helmet.glb', glb)
    expect(report.validBinary).toBe(true)
    expect(report.errors).toHaveLength(0)
    expect(report.warnings).toHaveLength(0)
    expect(report.estimatedTriangles).toBe(1200)
    expect(report.hasAnchorNode).toBe(true)
    expect(report.hasOccluderNode).toBe(true)
    expect(report.usesKtx2).toBe(true)
    expect(report.boundsMeters).toEqual({ width: 0.24, height: 0.3, depth: 0.29 })
    expect(report.sha256).toMatch(/^[a-f0-9]{64}$/)
  })

  it('flags centimeter-authored geometry and missing anchor/occluder nodes as warnings', async () => {
    const glb = buildTestGlb({
      asset: { version: '2.0' },
      nodes: [{ name: 'RootMesh', mesh: 0 }],
      accessors: [{ count: 300, type: 'VEC3', min: [-12, -14, -15], max: [12, 16, 14] }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    })
    const report = await inspectGlbBuffer('cm_helmet.glb', glb)
    expect(report.validBinary).toBe(true)
    expect(report.warnings.some((w) => w.includes('centimeter'))).toBe(true)
    expect(report.hasAnchorNode).toBe(false)
    expect(report.hasOccluderNode).toBe(false)
  })

  it('rejects non-GLB binaries cleanly without throwing', async () => {
    const bad = new TextEncoder().encode('not a valid glb container at all').buffer
    const report = await inspectGlbBuffer('corrupt.glb', bad)
    expect(report.validBinary).toBe(false)
    expect(report.errors.length).toBeGreaterThan(0)
  })
})
