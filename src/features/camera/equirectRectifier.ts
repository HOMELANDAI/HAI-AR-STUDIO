import { VIRTUAL_FACE_FOV_DEG } from '../tracking/canonicalPose'

/**
 * Rectilinear Virtual-PTZ Extractor for Insta360 X4 Panoramic 2:1 UVC Mode (SC-03, ADR-011).
 *
 * In USB Webcam Mode at 2880x1440 (30 FPS), the Insta360 X4 outputs an in-camera
 * stitched, FlowState-stabilized 2:1 (360° x 180°) equirectangular panorama.
 * MediaPipe Face Landmarker expects a rectilinear pinhole image (63° vertical FOV).
 *
 * This module precomputes a spherical-to-gnomonic lookup table so each 2:1 panoramic
 * frame is rectified into a distortion-free pinhole view of exact `vFovDeg` (default 63°)
 * before synchronous face inference and Three.js plate compositing.
 */

export type VirtualPtzConfig = Readonly<{
  srcWidth: number
  srcHeight: number
  outWidth: number
  outHeight: number
  vFovDeg: number
  yawDeg: number
  pitchDeg: number
}>

export function isEquirectangular2x1(width: number, height: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return false
  }
  return Math.abs(width / height - 2) <= 0.03
}

/**
 * Computes normalized equirectangular UV coordinates `u ∈ [0, 1)`, `v ∈ [0, 1]`
 * for a pixel center `(px + 0.5, py + 0.5)` in an `outWidth x outHeight` rectilinear
 * pinhole camera with vertical FOV `vFovDeg`, pan `yawDeg` (+right), and tilt `pitchDeg` (+up).
 */
export function equirectUvForRectilinearPixel(
  px: number,
  py: number,
  outWidth: number,
  outHeight: number,
  vFovDeg = VIRTUAL_FACE_FOV_DEG,
  yawDeg = 0,
  pitchDeg = 0,
): { u: number; v: number } {
  const fy = (outHeight * 0.5) / Math.tan((vFovDeg * Math.PI) / 360)
  const rx = (px + 0.5 - outWidth * 0.5) / fy
  const ry = (outHeight * 0.5 - (py + 0.5)) / fy
  const rz = 1
  const invLen = 1 / Math.hypot(rx, ry, rz)
  const dx = rx * invLen
  const dy = ry * invLen
  const dz = rz * invLen

  const pitchRad = (pitchDeg * Math.PI) / 180
  const yawRad = (yawDeg * Math.PI) / 180
  const cosP = Math.cos(pitchRad)
  const sinP = Math.sin(pitchRad)
  const cosY = Math.cos(yawRad)
  const sinY = Math.sin(yawRad)

  // Pitch around +X (positive tilts view upward), then yaw around +Y (positive pans right).
  const y1 = dy * cosP + dz * sinP
  const z1 = -dy * sinP + dz * cosP
  const wx = dx * cosY + z1 * sinY
  const wy = Math.min(1, Math.max(-1, y1))
  const wz = -dx * sinY + z1 * cosY

  const lon = Math.atan2(wx, wz) // [-pi, pi]
  const lat = Math.asin(wy) // [-pi/2, pi/2]

  let u = lon / (2 * Math.PI) + 0.5
  u -= Math.floor(u) // wrap cleanly into [0, 1)
  const v = Math.min(1, Math.max(0, 0.5 - lat / Math.PI))
  return { u, v }
}

export class EquirectVirtualPtz {
  private lutKey = ''
  private srcOffsetLut = new Uint32Array(0)

  private ensureLut(cfg: VirtualPtzConfig): void {
    const key = [
      cfg.srcWidth,
      cfg.srcHeight,
      cfg.outWidth,
      cfg.outHeight,
      cfg.vFovDeg.toFixed(2),
      cfg.yawDeg.toFixed(2),
      cfg.pitchDeg.toFixed(2),
    ].join('|')
    if (key === this.lutKey && this.srcOffsetLut.length === cfg.outWidth * cfg.outHeight) {
      return
    }
    this.lutKey = key
    const total = cfg.outWidth * cfg.outHeight
    const lut = new Uint32Array(total)
    const maxSrcX = cfg.srcWidth - 1
    const maxSrcY = cfg.srcHeight - 1

    let idx = 0
    for (let y = 0; y < cfg.outHeight; y++) {
      for (let x = 0; x < cfg.outWidth; x++) {
        const { u, v } = equirectUvForRectilinearPixel(
          x,
          y,
          cfg.outWidth,
          cfg.outHeight,
          cfg.vFovDeg,
          cfg.yawDeg,
          cfg.pitchDeg,
        )
        const sx = Math.min(maxSrcX, Math.max(0, Math.floor(u * cfg.srcWidth)))
        const sy = Math.min(maxSrcY, Math.max(0, Math.floor(v * cfg.srcHeight)))
        lut[idx++] = (sy * cfg.srcWidth + sx) * 4
      }
    }
    this.srcOffsetLut = lut
  }

  /**
   * Rectifies an RGBA `srcPixels` buffer (`srcWidth x srcHeight`) into `dstPixels`
   * (`outWidth x outHeight`) using the precomputed gnomonic LUT.
   */
  rectifyRgba(
    srcPixels: Uint8ClampedArray,
    dstPixels: Uint8ClampedArray,
    cfg: VirtualPtzConfig,
  ): void {
    if (
      srcPixels.length < cfg.srcWidth * cfg.srcHeight * 4 ||
      dstPixels.length < cfg.outWidth * cfg.outHeight * 4
    ) {
      throw new Error('Buffer size mismatch in EquirectVirtualPtz.rectifyRgba')
    }
    this.ensureLut(cfg)
    const lut = this.srcOffsetLut
    const src32 = new Uint32Array(srcPixels.buffer, srcPixels.byteOffset, cfg.srcWidth * cfg.srcHeight)
    const dst32 = new Uint32Array(dstPixels.buffer, dstPixels.byteOffset, cfg.outWidth * cfg.outHeight)
    for (let i = 0; i < lut.length; i++) {
      dst32[i] = src32[lut[i] >>> 2]
    }
  }
}
