import { describe, expect, it } from 'vitest'
import { ARKIT_52_BLENDSHAPES, type BakedMotionClip } from '../../contracts/animation'
import { CHUNK_JSON, GLB_MAGIC, GLB_VERSION } from '../vault/glbInspector'
import { inspectGlbMorphTargets, validateBakedMotionClipForBroadcast } from './assetManifest'

function buildMinimalGlb(gltfJson: unknown): ArrayBuffer {
  const raw = new TextEncoder().encode(JSON.stringify(gltfJson))
  const pad = (4 - (raw.byteLength % 4)) % 4
  const chunkLen = raw.byteLength + pad
  const totalLen = 12 + 8 + chunkLen
  const buf = new ArrayBuffer(totalLen)
  const view = new DataView(buf)
  view.setUint32(0, GLB_MAGIC, true)
  view.setUint32(4, GLB_VERSION, true)
  view.setUint32(8, totalLen, true)
  view.setUint32(12, chunkLen, true)
  view.setUint32(16, CHUNK_JSON, true)
  const bytes = new Uint8Array(buf, 20, chunkLen)
  bytes.set(raw)
  for (let i = raw.byteLength; i < chunkLen; i++) bytes[i] = 0x20
  return buf
}

describe('inspectGlbMorphTargets', () => {
  it('identifies 52-blendshape ARKit digital character GLBs as Audio2Face-3D ready', () => {
    const glb = buildMinimalGlb({
      asset: { version: '2.0' },
      meshes: [
        {
          name: 'DigitalHostHead',
          primitives: [{ targets: ARKIT_52_BLENDSHAPES.map(() => ({ POSITION: 0 })) }],
          extras: { targetNames: [...ARKIT_52_BLENDSHAPES] },
        },
      ],
    })
    const report = inspectGlbMorphTargets(glb)
    expect(report.validGlb).toBe(true)
    expect(report.arkit52Matched.length).toBe(52)
    expect(report.arkit52CoverageRatio).toBe(1)
    expect(report.audio2FaceReady).toBe(true)
  })

  it('marks rigid helmet GLBs without morph targets as rigid-only (not Audio2Face-3D ready)', () => {
    const glb = buildMinimalGlb({
      asset: { version: '2.0' },
      meshes: [{ name: 'VerseHelmetShell', primitives: [{ attributes: { POSITION: 0 } }] }],
    })
    const report = inspectGlbMorphTargets(glb)
    expect(report.validGlb).toBe(true)
    expect(report.totalMorphPrimitives).toBe(0)
    expect(report.audio2FaceReady).toBe(false)
  })
})

describe('validateBakedMotionClipForBroadcast', () => {
  const baseClip: BakedMotionClip = {
    clipId: 'clip-01',
    name: 'Host Intro Walk',
    sha256: 'a'.repeat(64),
    sourceModelId: 'Kimodo-SOMA-RP-v1.2',
    sourceSkeleton: 'soma-77',
    fps: 30,
    frameCount: 2,
    durationSeconds: 2 / 30,
    rootTranslationMeters: [
      [0, 0.95, 0],
      [0, 0.95, -0.04],
    ],
    jointTracks: {
      pelvis: [{ rotationEulerDeg: [0, 0, 0] }, { rotationEulerDeg: [1, 2, 0] }],
    },
    approvedForBroadcast: false,
  }

  it('rejects unapproved clips and accepts producer-approved SHA-256 clips', () => {
    expect(validateBakedMotionClipForBroadcast(baseClip).eligible).toBe(false)
    expect(
      validateBakedMotionClipForBroadcast({ ...baseClip, approvedForBroadcast: true }).eligible,
    ).toBe(true)
  })
})
