import { Matrix4, Quaternion, Vector3 } from 'three'
import type { PoseMatrixM } from './canonicalPose'

/**
 * SE(3) Pose Smoother combining a 1-Euro Filter on 3D meter translation with
 * velocity-adaptive Quaternion SLERP on rotation (ADR-008, ADR-010, Gate G6).
 *
 * - Operates strictly on validated column-major 4x4 rigid matrices in meters.
 * - Preserves det(R) = +1 and exact orthogonality via Quaternion composition.
 * - Resets history automatically after any tracking gap > maxGapMs so stale
 *   poses never pull a newly re-acquired performer across the frame.
 */

export type PoseFilterConfig = Readonly<{
  minCutoffHz: number
  beta: number
  dCutoffHz: number
  minRotAlpha: number
  maxRotAlpha: number
  rotVelocityGain: number
  maxGapMs: number
}>

export const DEFAULT_POSE_FILTER_CONFIG: PoseFilterConfig = Object.freeze({
  minCutoffHz: 1.4,
  beta: 0.35,
  dCutoffHz: 1.0,
  minRotAlpha: 0.28,
  maxRotAlpha: 0.92,
  rotVelocityGain: 0.22,
  maxGapMs: 250,
})

function smoothingAlpha(dtSeconds: number, cutoffHz: number): number {
  const tau = 1 / (2 * Math.PI * cutoffHz)
  return 1 / (1 + tau / dtSeconds)
}

class ScalarOneEuro {
  private xPrev: number | null = null
  private dxPrev = 0

  filter(x: number, dtSeconds: number, minCutoffHz: number, beta: number, dCutoffHz: number): number {
    if (this.xPrev === null || dtSeconds <= 0) {
      this.xPrev = x
      this.dxPrev = 0
      return x
    }
    const dx = (x - this.xPrev) / dtSeconds
    const aD = smoothingAlpha(dtSeconds, dCutoffHz)
    const dxHat = aD * dx + (1 - aD) * this.dxPrev
    const cutoff = minCutoffHz + beta * Math.abs(dxHat)
    const aX = smoothingAlpha(dtSeconds, cutoff)
    const xHat = aX * x + (1 - aX) * this.xPrev
    this.xPrev = xHat
    this.dxPrev = dxHat
    return xHat
  }

  reset(): void {
    this.xPrev = null
    this.dxPrev = 0
  }
}

export class PoseSmoother {
  private readonly fx = new ScalarOneEuro()
  private readonly fy = new ScalarOneEuro()
  private readonly fz = new ScalarOneEuro()
  private prevQuat: Quaternion | null = null
  private lastTimestampMs: number | null = null
  private readonly workMat = new Matrix4()
  private readonly workPos = new Vector3()
  private readonly workQuat = new Quaternion()
  private readonly workScale = new Vector3()
  private readonly unitScale = new Vector3(1, 1, 1)

  constructor(private readonly config: PoseFilterConfig = DEFAULT_POSE_FILTER_CONFIG) {}

  reset(): void {
    this.fx.reset()
    this.fy.reset()
    this.fz.reset()
    this.prevQuat = null
    this.lastTimestampMs = null
  }

  filter(pose: PoseMatrixM | null, timestampMs: number): PoseMatrixM | null {
    if (!pose || pose.length !== 16 || !Number.isFinite(timestampMs) || timestampMs < 0) {
      this.reset()
      return null
    }
    if (
      this.lastTimestampMs !== null &&
      (timestampMs <= this.lastTimestampMs || timestampMs - this.lastTimestampMs > this.config.maxGapMs)
    ) {
      this.reset()
    }

    this.workMat.fromArray(pose)
    this.workMat.decompose(this.workPos, this.workQuat, this.workScale)
    this.workQuat.normalize()

    if (this.lastTimestampMs === null || this.prevQuat === null) {
      this.lastTimestampMs = timestampMs
      this.fx.filter(this.workPos.x, 0, this.config.minCutoffHz, this.config.beta, this.config.dCutoffHz)
      this.fy.filter(this.workPos.y, 0, this.config.minCutoffHz, this.config.beta, this.config.dCutoffHz)
      this.fz.filter(this.workPos.z, 0, this.config.minCutoffHz, this.config.beta, this.config.dCutoffHz)
      this.prevQuat = this.workQuat.clone()
      this.workMat.compose(this.workPos, this.prevQuat, this.unitScale)
      return Object.freeze(this.workMat.toArray())
    }

    const dtSeconds = Math.max(1e-4, (timestampMs - this.lastTimestampMs) / 1000)
    this.lastTimestampMs = timestampMs

    const sx = this.fx.filter(
      this.workPos.x,
      dtSeconds,
      this.config.minCutoffHz,
      this.config.beta,
      this.config.dCutoffHz,
    )
    const sy = this.fy.filter(
      this.workPos.y,
      dtSeconds,
      this.config.minCutoffHz,
      this.config.beta,
      this.config.dCutoffHz,
    )
    const sz = this.fz.filter(
      this.workPos.z,
      dtSeconds,
      this.config.minCutoffHz,
      this.config.beta,
      this.config.dCutoffHz,
    )

    // Ensure shortest-arc hemisphere continuity before SLERP.
    if (this.prevQuat.dot(this.workQuat) < 0) {
      this.workQuat.set(-this.workQuat.x, -this.workQuat.y, -this.workQuat.z, -this.workQuat.w)
    }
    const dot = Math.min(1, Math.max(-1, Math.abs(this.prevQuat.dot(this.workQuat))))
    const angleRad = 2 * Math.acos(dot)
    const angularSpeedRadPerSec = angleRad / dtSeconds
    const rotAlpha = Math.min(
      this.config.maxRotAlpha,
      Math.max(this.config.minRotAlpha, this.config.minRotAlpha + this.config.rotVelocityGain * angularSpeedRadPerSec),
    )
    this.prevQuat.slerp(this.workQuat, rotAlpha).normalize()

    this.workPos.set(sx, sy, sz)
    this.workMat.compose(this.workPos, this.prevQuat, this.unitScale)
    return Object.freeze(this.workMat.toArray())
  }
}
