import { describe, expect, it } from 'vitest'
import { CAPTURE_PROFILES, classifyCameraHardware } from './BrowserRgbProvider'

describe('Camera hardware classification (Insta360 X4 & Azure Kinect UVC guards)', () => {
  it('identifies Insta360 X4 UVC devices and provides USB Webcam Mode guidance', () => {
    const x4 = classifyCameraHardware('Insta360 X4 (2e1a:0004)')
    expect(x4.hardwareKind).toBe('insta360-x4')
    expect(x4.advisory).toContain('2880×1440')
  })

  it('flags Azure Kinect 4K UVC RGB devices with native K4A contention warning (MA-05)', () => {
    const kinect = classifyCameraHardware('Azure Kinect 4K Camera')
    expect(kinect.hardwareKind).toBe('azure-kinect-uvc')
    expect(kinect.advisory).toContain('no depth/IR/IMU')
    expect(kinect.advisory).toContain('MA-05')
  })

  it('treats standard webcams cleanly without false hardware warnings', () => {
    const std = classifyCameraHardware('HD Pro Webcam C920')
    expect(std.hardwareKind).toBe('standard-uvc')
    expect(std.advisory).toBeNull()
  })

  it('exposes explicit 2880x1440 30fps profile for Insta360 X4 Panoramic 2:1 mode', () => {
    expect(CAPTURE_PROFILES['insta360-x4-2x1'].idealWidth).toBe(2880)
    expect(CAPTURE_PROFILES['insta360-x4-2x1'].idealHeight).toBe(1440)
    expect(CAPTURE_PROFILES['insta360-x4-2x1'].idealFps).toBe(30)
  })
})
