import { describe, expect, it } from 'vitest'
import {
  equirectUvForRectilinearPixel,
  EquirectVirtualPtz,
  isEquirectangular2x1,
} from './equirectRectifier'

describe('Insta360 X4 2:1 Equirectangular Virtual-PTZ Rectifier', () => {
  it('detects 2:1 panoramic aspect ratios such as Insta360 X4 2880x1440', () => {
    expect(isEquirectangular2x1(2880, 1440)).toBe(true)
    expect(isEquirectangular2x1(1920, 1080)).toBe(false)
    expect(isEquirectangular2x1(1280, 720)).toBe(false)
    expect(isEquirectangular2x1(0, 0)).toBe(false)
  })

  it('maps optical axis and 90-degree pan/tilt angles accurately onto equirectangular UV space', () => {
    const center = equirectUvForRectilinearPixel(639.5, 359.5, 1280, 720, 63, 0, 0)
    expect(center.u).toBeCloseTo(0.5, 5)
    expect(center.v).toBeCloseTo(0.5, 5)

    const panRight90 = equirectUvForRectilinearPixel(639.5, 359.5, 1280, 720, 63, 90, 0)
    expect(panRight90.u).toBeCloseTo(0.75, 5)
    expect(panRight90.v).toBeCloseTo(0.5, 5)

    const panLeft90 = equirectUvForRectilinearPixel(639.5, 359.5, 1280, 720, 63, -90, 0)
    expect(panLeft90.u).toBeCloseTo(0.25, 5)
    expect(panLeft90.v).toBeCloseTo(0.5, 5)

    const tiltUp45 = equirectUvForRectilinearPixel(639.5, 359.5, 1280, 720, 63, 0, 45)
    expect(tiltUp45.u).toBeCloseTo(0.5, 5)
    expect(tiltUp45.v).toBeCloseTo(0.25, 5)
  })

  it('rectifies RGBA pixels deterministically via the 32-bit lookup table', () => {
    const srcW = 8
    const srcH = 4
    const src = new Uint8ClampedArray(srcW * srcH * 4)
    // Paint center pixel (x=4, y=2) bright cyan [10, 200, 250, 255].
    const centerOffset = (2 * srcW + 4) * 4
    src.set([10, 200, 250, 255], centerOffset)

    const dst = new Uint8ClampedArray(4 * 2 * 4)
    const ptz = new EquirectVirtualPtz()
    ptz.rectifyRgba(src, dst, {
      srcWidth: srcW,
      srcHeight: srcH,
      outWidth: 4,
      outHeight: 2,
      vFovDeg: 40,
      yawDeg: 0,
      pitchDeg: 0,
    })
    // Center sample of output should pull from near (u=0.5, v=0.5) -> (sx=4, sy=2).
    const outIdx = (1 * 4 + 2) * 4
    expect(Array.from(dst.slice(outIdx, outIdx + 4))).toEqual([10, 200, 250, 255])
  })
})
