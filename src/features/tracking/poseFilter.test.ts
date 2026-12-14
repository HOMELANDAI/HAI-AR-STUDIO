import { describe, expect, it } from 'vitest'
import { Matrix4 } from 'three'
import { PoseSmoother } from './poseFilter'

describe('PoseSmoother (One-Euro + Adaptive SLERP)', () => {
  it('attenuates high-frequency stationary jitter while preserving valid SE(3) orthonormal structure', () => {
    const smoother = new PoseSmoother()
    const rawOffsets = [0.004, -0.004, 0.0035, -0.0035, 0.004, -0.004]
    const rawX: number[] = []
    const smoothX: number[] = []

    rawOffsets.forEach((dx, idx) => {
      const m = new Matrix4().makeRotationY(dx * 2).setPosition(dx, 0.02, -0.55)
      const out = smoother.filter(m.toArray(), 100 + idx * 16.67)!
      expect(out).not.toBeNull()
      rawX.push(dx)
      smoothX.push(out[12])
      // Determinant of 3x3 rotation block must stay +1.
      const mat = new Matrix4().fromArray(out)
      expect(mat.determinant()).toBeCloseTo(1, 5)
    })

    const rms = (arr: number[]) => Math.sqrt(arr.reduce((s, v) => s + v * v, 0) / arr.length)
    expect(rms(smoothX.slice(1))).toBeLessThan(rms(rawX.slice(1)))
  })

  it('resets immediately after a tracking dropout or stale gap so old poses never drag', () => {
    const smoother = new PoseSmoother()
    const first = new Matrix4().setPosition(-0.2, 0, -0.6).toArray()
    const afterGap = new Matrix4().setPosition(0.25, 0.05, -0.5).toArray()

    smoother.filter(first, 100)
    const snapped = smoother.filter(afterGap, 600)! // 500 ms > 250 ms maxGapMs
    expect(snapped[12]).toBeCloseTo(0.25, 5)
    expect(snapped[13]).toBeCloseTo(0.05, 5)
    expect(snapped[14]).toBeCloseTo(-0.5, 5)
  })
})
