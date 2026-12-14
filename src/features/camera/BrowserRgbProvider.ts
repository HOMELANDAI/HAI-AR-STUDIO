import { isEquirectangular2x1 } from './equirectRectifier'

export type CameraHardwareKind = 'insta360-x4' | 'azure-kinect-uvc' | 'standard-uvc'

export type CaptureProfileId = 'hd-720p' | 'fhd-1080p' | 'insta360-x4-2x1'

export type CaptureProfileSpec = Readonly<{
  id: CaptureProfileId
  label: string
  idealWidth: number
  idealHeight: number
  idealFps: number
  note: string
}>

export const CAPTURE_PROFILES: Readonly<Record<CaptureProfileId, CaptureProfileSpec>> = Object.freeze({
  'hd-720p': {
    id: 'hd-720p',
    label: '1280×720 · 30 FPS (16:9 Low-Latency Baseline)',
    idealWidth: 1280,
    idealHeight: 720,
    idealFps: 30,
    note: 'Recommended first baseline for standard webcams and single-lens UVC.',
  },
  'fhd-1080p': {
    id: 'fhd-1080p',
    label: '1920×1080 · 30 FPS (16:9 High-Detail / X4 Single-Lens)',
    idealWidth: 1920,
    idealHeight: 1080,
    idealFps: 30,
    note: 'High-detail 16:9 rectilinear stream for Insta360 X4 single-lens mode or 1080p webcams.',
  },
  'insta360-x4-2x1': {
    id: 'insta360-x4-2x1',
    label: '2880×1440 · 30 FPS (Insta360 X4 Panoramic 2:1 → 63° Virtual-PTZ)',
    idealWidth: 2880,
    idealHeight: 1440,
    idealFps: 30,
    note: 'Triggers Insta360 X4 USB Panoramic 2:1 output and rectifies a 63° VFOV pinhole view.',
  },
})

export type VideoDeviceDescriptor = Readonly<{
  deviceId: string
  label: string
  hardwareKind: CameraHardwareKind
  advisory: string | null
}>

export type ActiveCameraMetadata = Readonly<{
  deviceId: string
  label: string
  hardwareKind: CameraHardwareKind
  width: number
  height: number
  frameRate: number | null
  isPanoramic2x1: boolean
  advisory: string | null
}>

export type OpenCameraOptions = Readonly<{
  deviceId?: string
  profile?: CaptureProfileId
  onEnded: () => void
}>

export type RgbFrame = Readonly<{
  generation: number
  sequence: number
  hostTimestampMs: number
  mediaTimeSeconds: number
  width: number
  height: number
  source: HTMLVideoElement
}>

export function classifyCameraHardware(label: string): {
  hardwareKind: CameraHardwareKind
  advisory: string | null
} {
  const clean = label.trim()
  if (/azure\s*kinect|kinect\s*4k|kinect\s*rgb/i.test(clean)) {
    return {
      hardwareKind: 'azure-kinect-uvc',
      advisory:
        'Azure Kinect UVC exposes RGB only (no depth/IR/IMU) and may contend with native hai-camera-host (MA-05). Close browser capture before running native K4A.',
    }
  }
  if (/insta\s*360|x4\b/i.test(clean)) {
    return {
      hardwareKind: 'insta360-x4',
      advisory:
        'Insta360 X4 detected (USB Webcam Mode, fw v1.2.21+). Use 2880×1440 for Panoramic 2:1 Virtual-PTZ (63° VFOV) or 1920×1080 for Single-Lens.',
    }
  }
  return { hardwareKind: 'standard-uvc', advisory: null }
}

export async function listVideoInputDevices(): Promise<VideoDeviceDescriptor[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return []
  try {
    const devices = await navigator.mediaDevices.enumerateDevices()
    let index = 1
    return devices
      .filter((d) => d.kind === 'videoinput')
      .map((d) => {
        const label = d.label || `Camera Input ${index++} (grant permission to reveal model)`
        const { hardwareKind, advisory } = classifyCameraHardware(label)
        return Object.freeze({
          deviceId: d.deviceId,
          label,
          hardwareKind,
          advisory,
        })
      })
  } catch {
    return []
  }
}

/**
 * Browser RGB UVC acquisition only. Never fabricates depth, IR, IMU, or native Kinect calibration.
 * Supports explicit device selection (Standard UVC, Insta360 X4, or Kinect UVC warning)
 * and resolution profiles including Insta360 X4 2880x1440 Panoramic 2:1 mode.
 */
export class BrowserRgbProvider {
  readonly capabilities = { color: true, depth: false, ir: false, imu: false } as const
  private generation = 0
  private stream: MediaStream | null = null
  private lastMediaTime = -1
  private sequence = 0
  private activeMeta: ActiveCameraMetadata | null = null

  constructor(private readonly video: HTMLVideoElement) {}

  getActiveMetadata(): ActiveCameraMetadata | null {
    return this.activeMeta
  }

  async open(optionsOrOnEnded: OpenCameraOptions | (() => void)): Promise<boolean> {
    const opts: OpenCameraOptions =
      typeof optionsOrOnEnded === 'function'
        ? { onEnded: optionsOrOnEnded }
        : optionsOrOnEnded

    this.close()
    const generation = this.generation
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera requires a secure browser context (localhost or HTTPS).')
    }

    const spec = CAPTURE_PROFILES[opts.profile ?? 'hd-720p']
    const videoConstraints: MediaTrackConstraints = {
      width: { ideal: spec.idealWidth },
      height: { ideal: spec.idealHeight },
      frameRate: { ideal: spec.idealFps },
    }
    if (opts.deviceId && opts.deviceId.length > 0) {
      videoConstraints.deviceId = { exact: opts.deviceId }
    } else {
      videoConstraints.facingMode = 'user'
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      video: videoConstraints,
      audio: false,
    })

    if (generation !== this.generation) {
      stream.getTracks().forEach((track) => track.stop())
      return false
    }

    this.stream = stream
    this.video.srcObject = stream
    const primaryTrack = stream.getVideoTracks()[0]
    for (const track of stream.getVideoTracks()) {
      track.addEventListener(
        'ended',
        () => {
          if (generation === this.generation) opts.onEnded()
        },
        { once: true },
      )
    }

    try {
      await this.video.play()
      if (generation !== this.generation) return false

      const settings = primaryTrack?.getSettings?.() ?? {}
      const width = this.video.videoWidth || settings.width || spec.idealWidth
      const height = this.video.videoHeight || settings.height || spec.idealHeight
      const label = primaryTrack?.label || 'USB UVC Video Input'
      const { hardwareKind, advisory } = classifyCameraHardware(label)
      this.activeMeta = Object.freeze({
        deviceId: settings.deviceId || opts.deviceId || 'default',
        label,
        hardwareKind,
        width,
        height,
        frameRate: typeof settings.frameRate === 'number' ? Math.round(settings.frameRate) : null,
        isPanoramic2x1: isEquirectangular2x1(width, height),
        advisory,
      })
      return true
    } catch (error) {
      if (generation === this.generation) this.close()
      throw error
    }
  }

  nextFrame(now: number): RgbFrame | null {
    const video = this.video
    if (
      !this.stream?.getVideoTracks().some((track) => track.readyState === 'live' && !track.muted) ||
      video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
      video.paused ||
      !video.videoWidth ||
      !video.videoHeight ||
      video.currentTime === this.lastMediaTime
    ) {
      return null
    }
    this.lastMediaTime = video.currentTime
    return {
      generation: this.generation,
      sequence: ++this.sequence,
      hostTimestampMs: now,
      mediaTimeSeconds: video.currentTime,
      width: video.videoWidth,
      height: video.videoHeight,
      source: video,
    }
  }

  close(): void {
    ++this.generation
    this.stream?.getTracks().forEach((track) => track.stop())
    this.stream = null
    this.activeMeta = null
    this.video.pause()
    this.video.srcObject = null
    this.lastMediaTime = -1
    this.sequence = 0
  }
}
