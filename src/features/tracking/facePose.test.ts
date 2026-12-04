import { describe, expect, it } from 'vitest'
import { Matrix4 } from 'three'
import { DEFAULT_CALIBRATION, isFresh, normalizeFaceSample, projectFace } from './facePose'

const landmarks = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }))
landmarks[10] = { x: 0.5, y: 0.25 }
landmarks[152] = { x: 0.5, y: 0.75 }
const pose = (m: Matrix4) => normalizeFaceSample(landmarks, {
  rows: 4, columns: 4, data: m.toArray(),
}, 640, 480, 100)

describe('face adapter', () => {
  it('extracts rotation from column-major data, without assuming metric translation', () => {
    const sample = pose(new Matrix4().makeRotationY(Math.PI / 2).setPosition(10, 20, -50))
    expect(sample).not.toBeNull()
    expect(sample!.rotation[1]).toBeCloseTo(Math.SQRT1_2)
    expect(sample!.rotation[3]).toBeCloseTo(Math.SQRT1_2)
    expect(sample!.centerX).toBe(320)
    expect(sample!.faceHeightPx).toBe(240)
  })
  it('rejects transposed, reflected, degenerate and nonfinite matrices', () => {
    expect(pose(new Matrix4().setPosition(1, 2, 3).transpose())).toBeNull()
    expect(pose(new Matrix4().makeScale(-1, 1, 1))).toBeNull()
    expect(pose(new Matrix4().makeScale(0, 0, 0))).toBeNull()
    expect(pose(new Matrix4().setPosition(NaN, 0, 0))).toBeNull()
  })
  it('rejects absent faces and matrices', () => {
    expect(normalizeFaceSample([], undefined, 640, 480, 100)).toBeNull()
  })
  it('matches contained portrait and landscape video without stretching', () => {
    const sample = pose(new Matrix4())!
    const wide = projectFace(sample, 1280, 480, DEFAULT_CALIBRATION)
    const tall = projectFace(sample, 640, 960, DEFAULT_CALIBRATION)
    expect(wide.x).toBe(0); expect(wide.y).toBe(0)
    expect(tall.x).toBe(0); expect(tall.y).toBe(0)
    expect(wide.scale).toBeCloseTo(tall.scale)
    const off = projectFace({ ...sample, centerX: 480, centerY: 120 }, 1280, 480, DEFAULT_CALIBRATION)
    expect(off.x).toBe(160); expect(off.y).toBe(120)
  })
  it('rejects stale or future samples', () => {
    const sample = pose(new Matrix4())
    expect(isFresh(sample, 100)).toBe(true)
    expect(isFresh(sample, 350)).toBe(true)
    expect(isFresh(sample, 351)).toBe(false)
    expect(isFresh(sample, 99)).toBe(false)
    expect(isFresh(null, 100)).toBe(false)
  })
})
