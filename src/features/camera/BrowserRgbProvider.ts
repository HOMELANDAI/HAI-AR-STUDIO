export type RgbFrame = Readonly<{
  generation: number
  sequence: number
  hostTimestampMs: number
  mediaTimeSeconds: number
  width: number
  height: number
  source: HTMLVideoElement
}>

// Browser RGB only. No inferred depth, calibration, or Kinect capabilities.
export class BrowserRgbProvider {
  readonly capabilities = { color: true, depth: false, ir: false, imu: false } as const
  private generation = 0
  private stream: MediaStream | null = null
  private lastMediaTime = -1
  private sequence = 0

  constructor(private readonly video: HTMLVideoElement) {}

  async open(onEnded: () => void): Promise<boolean> {
    this.close()
    const generation = this.generation
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera requires a secure browser context (localhost or HTTPS).')
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
      audio: false,
    })
    if (generation !== this.generation) {
      stream.getTracks().forEach(track => track.stop())
      return false
    }
    this.stream = stream
    this.video.srcObject = stream
    for (const track of stream.getVideoTracks()) {
      track.addEventListener('ended', () => {
        if (generation === this.generation) onEnded()
      }, { once: true })
    }
    try {
      await this.video.play()
      return generation === this.generation
    } catch (error) {
      if (generation === this.generation) this.close()
      throw error
    }
  }

  nextFrame(now: number): RgbFrame | null {
    const video = this.video
    if (!this.stream?.getVideoTracks().some(track => track.readyState === 'live' && !track.muted) ||
        video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.paused ||
        !video.videoWidth || !video.videoHeight ||
        video.currentTime === this.lastMediaTime) return null
    this.lastMediaTime = video.currentTime
    return { generation: this.generation, sequence: ++this.sequence, hostTimestampMs: now,
      mediaTimeSeconds: video.currentTime, width: video.videoWidth, height: video.videoHeight, source: video }
  }

  close(): void {
    ++this.generation
    this.stream?.getTracks().forEach(track => track.stop())
    this.stream = null
    this.video.pause()
    this.video.srcObject = null
    this.lastMediaTime = -1
    this.sequence = 0
  }
}
