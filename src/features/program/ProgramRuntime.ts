import * as THREE from 'three'
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision'
import type { NormalizedHelmetPreset } from '../../domain/presets'
import {
  broadcastProgramTelemetry,
  loadActiveRevision,
  subscribeStudioBus,
} from '../../domain/revisions'
import type { PublishedRevision, RevisionAssetSource } from '../../domain/revisions'
import { BrowserRgbProvider } from '../camera/BrowserRgbProvider'
import type { ActiveCameraMetadata, CaptureProfileId } from '../camera/BrowserRgbProvider'
import { EquirectVirtualPtz, isEquirectangular2x1 } from '../camera/equirectRectifier'
import { usableResult } from '../camera/frameCoherence'
import type { FrameIdentity } from '../camera/frameCoherence'
import { drawLabelTexture } from '../helmet/VisorLabel'
import {
  canonicalPoseMeters,
  containedViewport,
  VIRTUAL_FACE_FAR_M,
  VIRTUAL_FACE_FOV_DEG,
  VIRTUAL_FACE_NEAR_M,
} from '../tracking/canonicalPose'
import { PoseSmoother } from '../tracking/poseFilter'
import { loadVerifiedGlbFromBuffer } from '../vault/glbRuntimeLoader'
import type { LoadedGlbInstance } from '../vault/glbRuntimeLoader'
import { loadStoredGlbBytes } from '../vault/localGlbStore'
import { TimingWindow } from './metrics'

export type ProgramStartOptions = Readonly<{
  deviceId?: string
  profile?: CaptureProfileId
  virtualYawDeg?: number
  virtualPitchDeg?: number
}>

export type ProgramReport = {
  state: 'idle' | 'requesting' | 'camera-only' | 'tracking' | 'error'
  detail: string
  revisionId: string
  revisionSha: string
  presetName: string
  assetClass: 'procedural-schematic' | 'local-validated-glb'
  filterMode: 'raw' | 'one-euro'
  cameraMeta: ActiveCameraMetadata | null
  virtualYawDeg: number
  virtualPitchDeg: number
}

const MAX_AGE_MS = 250 // Initial prototype policy; validate on target hardware.
const CAMERA_STALL_MS = 2000
const RECTIFIED_WIDTH = 1280
const RECTIFIED_HEIGHT = 720

function cameraErrorMessage(error: unknown): string {
  if (!navigator.mediaDevices?.getUserMedia) {
    return 'Camera access requires localhost or HTTPS and a browser with camera support.'
  }
  if (error instanceof DOMException) {
    switch (error.name) {
      case 'NotAllowedError':
      case 'SecurityError':
        return 'Camera access was denied or blocked. Check site permissions before retrying.'
      case 'NotFoundError':
      case 'OverconstrainedError':
        return 'Requested camera or resolution unavailable. Select another device/profile and retry.'
      case 'NotReadableError':
        return 'Could not read the camera. Close other apps (or native K4A host) using it and retry.'
    }
  }
  return 'Could not start the camera. Check the camera connection and retry.'
}

async function createTracker() {
  const response = await fetch('/vision/manifest.json', { cache: 'no-store', redirect: 'error' })
  if (!response.ok) throw new Error('Run npm run setup:vision before opening the program.')
  const m: unknown = await response.json()
  if (
    !m ||
    typeof m !== 'object' ||
    !('package' in m) ||
    m.package !== '0.10.21' ||
    !('sha256' in m) ||
    typeof m.sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(m.sha256)
  ) {
    throw new Error('Vision manifest mismatch.')
  }
  const modelResponse = await fetch('/vision/face_landmarker.task', { cache: 'no-store', redirect: 'error' })
  if (!modelResponse.ok) throw new Error('Local face model missing.')
  const bytes = await modelResponse.arrayBuffer()
  const sha = Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('')
  if (sha !== m.sha256) throw new Error('Local model integrity check failed.')
  const vision = await FilesetResolver.forVisionTasks('/vision/wasm')
  return FaceLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetBuffer: new Uint8Array(bytes), delegate: 'CPU' },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFacialTransformationMatrixes: true,
    outputFaceBlendshapes: false,
  })
}

type ProgramHelmetRig = {
  anchor: THREE.Group
  trimGroup: THREE.Group
  schematicGroup: THREE.Group
  glbSlot: THREE.Group
  occluder: THREE.Mesh
  applyPreset(preset: NormalizedHelmetPreset, hasEmbeddedGlbOccluder: boolean): void
  disposeTextures(): void
}

function buildProgramHelmetRig(initial: NormalizedHelmetPreset): ProgramHelmetRig {
  const anchor = new THREE.Group()
  anchor.visible = false
  anchor.matrixAutoUpdate = false

  // Depth-only canonical head ellipsoid in meters around canonical face origin.
  const occluderMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true })
  const occluder = new THREE.Mesh(new THREE.SphereGeometry(0.094, 32, 24), occluderMat)
  occluder.scale.set(0.9, 1.12, 1.0)
  occluder.position.set(0, 0.012, -0.038)
  occluder.renderOrder = -1
  anchor.add(occluder)

  const trimGroup = new THREE.Group()
  anchor.add(trimGroup)

  const schematicGroup = new THREE.Group()
  const glbSlot = new THREE.Group()
  trimGroup.add(schematicGroup, glbSlot)

  const shellMat = new THREE.MeshStandardMaterial({
    color: initial.shell,
    metalness: 0.72,
    roughness: 0.24,
  })
  const visorMat = new THREE.MeshStandardMaterial({
    color: initial.visor,
    emissive: initial.visor,
    emissiveIntensity: initial.glow * 0.55,
    metalness: 0.45,
    roughness: 0.16,
  })
  const accentMat = new THREE.MeshStandardMaterial({
    color: initial.accent,
    emissive: initial.accent,
    emissiveIntensity: initial.glow,
    metalness: 0.35,
    roughness: 0.22,
  })

  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.105, 44, 28), shellMat)
  shell.scale.set(1.15, 1.24, 1.02)
  shell.position.set(0, 0.018, -0.034)
  schematicGroup.add(shell)

  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.162, 0.08, 0.054), shellMat)
  jaw.scale.set(0.92, 0.28, 0.46)
  jaw.position.set(0, -0.048, 0.046)
  jaw.rotation.set(0.15, 0, 0)
  schematicGroup.add(jaw)

  const visor = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 20), visorMat)
  visor.scale.set(0.112, 0.048, 0.025)
  visor.position.set(0, 0.025, 0.064)
  schematicGroup.add(visor)

  const browBar = new THREE.Mesh(new THREE.BoxGeometry(0.158, 0.006, 0.008), accentMat)
  browBar.position.set(0, 0.058, 0.072)
  schematicGroup.add(browBar)

  for (const side of [-1, 1] as const) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.024, 0.016, 24), accentMat)
    pod.rotation.set(0, 0, Math.PI / 2)
    pod.position.set(side * 0.121, 0.008, -0.028)
    schematicGroup.add(pod)
  }

  let labelTexture = drawLabelTexture(initial.visorText || 'BARS LOADED', initial.accent)
  const labelMat = new THREE.MeshBasicMaterial({
    map: labelTexture,
    transparent: true,
    toneMapped: false,
    depthWrite: false,
  })
  const labelMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.132, 0.0165), labelMat)
  labelMesh.position.set(0, 0.026, 0.092)
  schematicGroup.add(labelMesh)

  let lastLabelKey = `${initial.visorText}|${initial.accent}`

  const applyPreset = (preset: NormalizedHelmetPreset, hasEmbeddedGlbOccluder: boolean) => {
    shellMat.color.set(preset.shell)
    visorMat.color.set(preset.visor)
    visorMat.emissive.set(preset.visor)
    visorMat.emissiveIntensity = preset.glow * 0.55
    accentMat.color.set(preset.accent)
    accentMat.emissive.set(preset.accent)
    accentMat.emissiveIntensity = preset.glow
    occluder.visible = preset.occluderEnabled && !hasEmbeddedGlbOccluder

    trimGroup.position.set(0, preset.offsetY, preset.offsetZ)
    trimGroup.rotation.set(THREE.MathUtils.degToRad(preset.pitchDeg), 0, 0)
    trimGroup.scale.setScalar(preset.fitScale)

    const nextKey = `${preset.visorText}|${preset.accent}`
    if (nextKey !== lastLabelKey) {
      lastLabelKey = nextKey
      const old = labelTexture
      labelTexture = drawLabelTexture(preset.visorText || 'BARS LOADED', preset.accent)
      labelMat.map = labelTexture
      labelMat.needsUpdate = true
      old.dispose()
    }
  }

  applyPreset(initial, false)

  return {
    anchor,
    trimGroup,
    schematicGroup,
    glbSlot,
    occluder,
    applyPreset,
    disposeTextures: () => {
      labelTexture.dispose()
    },
  }
}

/**
 * Single consented RGB owner & opaque WebGL compositor (`/program`).
 *
 * - Supports standard 16:9 UVC webcams, Insta360 X4 single-lens 1080p UVC, and
 *   Insta360 X4 2880x1440 Panoramic 2:1 UVC (rectified to an exact 63° VFOV
 *   pinhole snapshot via `EquirectVirtualPtz` BEFORE synchronous face inference
 *   and GPU plate upload so video and pose remain frame-coherent).
 * - Renders either the procedural schematic or a SHA-256-verified local GLB
 *   from the offline IndexedDB vault (`ADR-003`, `ADR-011`).
 */
export class ProgramRuntime {
  private readonly provider: BrowserRgbProvider
  private readonly snapshot = document.createElement('canvas')
  private readonly ctx = this.snapshot.getContext('2d', { willReadFrequently: true })
  private readonly panoStaging = document.createElement('canvas')
  private readonly panoCtx = this.panoStaging.getContext('2d', { willReadFrequently: true })
  private readonly virtualPtz = new EquirectVirtualPtz()
  private rectifiedImageData: ImageData | null = null
  private virtualYawDeg = 0
  private virtualPitchDeg = 0

  private readonly plateTexture = new THREE.CanvasTexture(this.snapshot)
  private readonly plate = new THREE.Scene()
  private readonly plateCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 10)
  private readonly world = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(
    VIRTUAL_FACE_FOV_DEG,
    16 / 9,
    VIRTUAL_FACE_NEAR_M,
    VIRTUAL_FACE_FAR_M,
  )
  private activeRevision: PublishedRevision = loadActiveRevision()
  private readonly rig = buildProgramHelmetRig(this.activeRevision.preset)
  private activeGlb: LoadedGlbInstance | null = null
  private glbLoadToken = 0
  private readonly smoother = new PoseSmoother()
  private readonly unsubscribeBus: () => void
  private gl: THREE.WebGLRenderer | null = null
  private tracker: FaceLandmarker | null = null
  private generation = 0
  private running = false
  private disposed = false
  private contextLost = false
  private lastFrameMs = 0
  private callback = 0
  private usingVideoCallback = false
  private watchdog = 0
  private lastStatus = ''
  private readonly inferenceTiming = new TimingWindow()
  private readonly renderTiming = new TimingWindow()
  private samples = 0
  private validPoses = 0
  private lastMetricAt = 0
  private currentState: ProgramReport['state'] = 'idle'
  private currentDetail = 'Camera off.'

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly video: HTMLVideoElement,
    private readonly report: (r: ProgramReport) => void,
  ) {
    this.provider = new BrowserRgbProvider(video)
    this.plateTexture.colorSpace = THREE.SRGBColorSpace
    this.plateTexture.minFilter = THREE.LinearFilter
    this.plateTexture.magFilter = THREE.LinearFilter
    this.plateTexture.generateMipmaps = false
    this.plate.add(
      new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.MeshBasicMaterial({
          map: this.plateTexture,
          toneMapped: false,
          depthTest: false,
          depthWrite: false,
        }),
      ),
    )
    this.plateCamera.position.z = 1
    this.world.add(new THREE.HemisphereLight(0xe2f2ff, 0x162642, 2.1))
    const light = new THREE.DirectionalLight(0xffffff, 3.1)
    light.position.set(0.3, 0.5, 0.35)
    this.world.add(light, this.rig.anchor)
    canvas.addEventListener('webglcontextlost', this.onContextLost)

    void this.syncRevisionAsset(this.activeRevision.assetSource)

    this.unsubscribeBus = subscribeStudioBus((msg) => {
      if (msg.type === 'revision-activated') {
        const prevFilter = this.activeRevision.preset.filterMode
        this.activeRevision = msg.revision
        this.rig.applyPreset(
          msg.revision.preset,
          this.activeGlb?.hasEmbeddedOccluder ?? false,
        )
        void this.syncRevisionAsset(msg.revision.assetSource)
        if (prevFilter !== msg.revision.preset.filterMode) {
          this.smoother.reset()
        }
        this.emit(this.currentState, this.currentDetail, true)
      }
    })
    this.emit('idle', 'Camera off.', true)
  }

  setVirtualAim(yawDeg: number, pitchDeg: number): void {
    this.virtualYawDeg = Math.max(-180, Math.min(180, yawDeg))
    this.virtualPitchDeg = Math.max(-75, Math.min(75, pitchDeg))
    this.emit(this.currentState, this.currentDetail, true)
  }

  nudgeVirtualAim(deltaYawDeg: number, deltaPitchDeg: number): void {
    this.setVirtualAim(this.virtualYawDeg + deltaYawDeg, this.virtualPitchDeg + deltaPitchDeg)
  }

  private async syncRevisionAsset(source: RevisionAssetSource | undefined): Promise<void> {
    const token = ++this.glbLoadToken
    if (!source || source.kind !== 'local-glb') {
      this.clearActiveGlb()
      this.rig.schematicGroup.visible = true
      this.rig.applyPreset(this.activeRevision.preset, false)
      return
    }
    if (this.activeGlb && this.activeGlb.sha256 === source.glbSha256) {
      this.rig.schematicGroup.visible = false
      this.rig.applyPreset(this.activeRevision.preset, this.activeGlb.hasEmbeddedOccluder)
      return
    }

    try {
      const bytes = await loadStoredGlbBytes(source.glbSha256)
      if (token !== this.glbLoadToken || this.disposed) return
      if (!bytes) {
        this.clearActiveGlb()
        this.rig.schematicGroup.visible = true
        this.emit(this.currentState, 'Pinned GLB missing from local vault; showing schematic fallback.', true)
        return
      }
      const instance = await loadVerifiedGlbFromBuffer(bytes, source.glbSha256)
      if (token !== this.glbLoadToken || this.disposed) {
        instance.dispose()
        return
      }
      this.clearActiveGlb()
      this.activeGlb = instance
      this.rig.glbSlot.add(instance.scene)
      this.rig.schematicGroup.visible = false
      this.rig.applyPreset(this.activeRevision.preset, instance.hasEmbeddedOccluder)
      this.emit(this.currentState, this.currentDetail, true)
    } catch {
      if (token !== this.glbLoadToken || this.disposed) return
      this.clearActiveGlb()
      this.rig.schematicGroup.visible = true
      this.rig.applyPreset(this.activeRevision.preset, false)
      this.emit(this.currentState, 'GLB integrity verification failed; showing schematic fallback.', true)
    }
  }

  private clearActiveGlb(): void {
    if (!this.activeGlb) return
    this.rig.glbSlot.remove(this.activeGlb.scene)
    this.activeGlb.dispose()
    this.activeGlb = null
  }

  private onContextLost = (event: Event) => {
    event.preventDefault()
    this.contextLost = true
    this.fail('WebGL context lost. Reload the renderer.')
  }

  private emit(state: ProgramReport['state'], detail: string, force = false) {
    this.currentState = state
    this.currentDetail = detail
    const rev = this.activeRevision
    const camMeta = this.provider.getActiveMetadata()
    const key = `${state}|${detail}|${rev.revisionId}|${this.virtualYawDeg}|${this.virtualPitchDeg}|${camMeta?.deviceId ?? ''}`
    if (this.disposed || (!force && key === this.lastStatus)) return
    this.lastStatus = key
    const i = this.inferenceTiming.summary()
    const r = this.renderTiming.summary()
    const ptzNote = camMeta?.isPanoramic2x1
      ? ` | X4 2:1 Virtual-PTZ (63° VFOV, yaw ${this.virtualYawDeg}°, pitch ${this.virtualPitchDeg}°)`
      : ''
    const metric = this.samples
      ? ` | Samples ${this.samples} / valid poses ${this.validPoses} | Inf p95 ${
          i.p95?.toFixed(1) ?? 'n/a'
        } ms | Render p95 ${r.p95?.toFixed(1) ?? 'n/a'} ms${ptzNote}`
      : ptzNote

    this.report({
      state,
      detail: detail + metric,
      revisionId: rev.revisionId,
      revisionSha: rev.sha256.slice(0, 12),
      presetName: rev.preset.name,
      assetClass: this.activeGlb ? 'local-validated-glb' : 'procedural-schematic',
      filterMode: rev.preset.filterMode,
      cameraMeta: camMeta,
      virtualYawDeg: this.virtualYawDeg,
      virtualPitchDeg: this.virtualPitchDeg,
    })

    broadcastProgramTelemetry({
      state,
      detail,
      samples: this.samples,
      validPoses: this.validPoses,
      inferenceP50Ms: i.p50,
      inferenceP95Ms: i.p95,
      renderP50Ms: r.p50,
      renderP95Ms: r.p95,
      activeRevisionId: rev.revisionId,
      assetClass: this.activeGlb ? 'local-validated-glb' : 'procedural-schematic',
      cameraHardwareKind: camMeta?.hardwareKind,
      cameraResolution: camMeta ? `${camMeta.width}x${camMeta.height}` : undefined,
      filterMode: rev.preset.filterMode,
      updatedAtMs: Date.now(),
    })
  }

  async start(options: ProgramStartOptions = {}) {
    if (this.running || this.disposed) return
    if (this.contextLost) {
      this.emit('error', 'WebGL context lost. Reload the renderer.')
      return
    }
    if (typeof options.virtualYawDeg === 'number') this.virtualYawDeg = options.virtualYawDeg
    if (typeof options.virtualPitchDeg === 'number') this.virtualPitchDeg = options.virtualPitchDeg

    const generation = ++this.generation
    this.running = true
    this.smoother.reset()
    this.emit('requesting', 'Waiting for local camera permission.')
    try {
      if (!this.ctx) throw new Error('Snapshot canvas unavailable.')
      this.gl ??= new THREE.WebGLRenderer({ canvas: this.canvas, alpha: false, antialias: true })
      this.gl.setPixelRatio(1)
      this.gl.autoClear = false
      this.gl.outputColorSpace = THREE.SRGBColorSpace
      this.gl.toneMapping = THREE.AgXToneMapping
      this.black()
    } catch {
      if (generation === this.generation) {
        this.fail('3D rendering is unavailable. Enable WebGL 2 and retry.')
      }
      return
    }

    try {
      const opened = await this.provider.open({
        deviceId: options.deviceId,
        profile: options.profile,
        onEnded: () => {
          if (generation === this.generation) this.fail('Camera disconnected.')
        },
      })
      if (!opened || generation !== this.generation) return
    } catch (error) {
      if (generation === this.generation) this.fail(cameraErrorMessage(error))
      return
    }

    try {
      this.lastFrameMs = performance.now()
      this.emit('camera-only', 'Camera active; preparing face model.', true)
      this.schedule(generation)
      this.watchdog = window.setInterval(() => {
        if (generation === this.generation && performance.now() - this.lastFrameMs > CAMERA_STALL_MS) {
          this.fail('Camera frames stopped. Restart explicitly.')
        }
      }, 250)
      try {
        const tracker = await createTracker()
        if (generation !== this.generation) {
          tracker.close()
          return
        }
        this.tracker = tracker
        this.emit('camera-only', 'Model ready; waiting for a valid face.', true)
      } catch {
        if (generation === this.generation) {
          this.emit(
            'camera-only',
            'Tracking unavailable; camera-only output. Run npm run setup:vision.',
            true,
          )
        }
      }
    } catch {
      if (generation === this.generation) {
        this.fail('Could not start program output. Retry or reload the renderer.')
      }
    }
  }

  private schedule(generation: number) {
    if (generation !== this.generation || !this.running) return
    this.usingVideoCallback = typeof this.video.requestVideoFrameCallback === 'function'
    this.callback = this.usingVideoCallback
      ? this.video.requestVideoFrameCallback(() => this.tick(generation))
      : requestAnimationFrame(() => this.tick(generation))
  }

  private acquirePlateSnapshot(
    source: HTMLVideoElement,
    inW: number,
    inH: number,
  ): { plateW: number; plateH: number } {
    if (!this.ctx) return { plateW: inW, plateH: inH }

    // Insta360 X4 Panoramic 2:1 (e.g. 2880x1440) -> rectify 63° VFOV 16:9 pinhole view first!
    if (isEquirectangular2x1(inW, inH) && this.panoCtx) {
      if (this.panoStaging.width !== inW || this.panoStaging.height !== inH) {
        this.panoStaging.width = inW
        this.panoStaging.height = inH
      }
      if (this.snapshot.width !== RECTIFIED_WIDTH || this.snapshot.height !== RECTIFIED_HEIGHT) {
        this.plateTexture.dispose()
        this.snapshot.width = RECTIFIED_WIDTH
        this.snapshot.height = RECTIFIED_HEIGHT
        this.rectifiedImageData = null
      }
      this.panoCtx.drawImage(source, 0, 0, inW, inH)
      const srcImg = this.panoCtx.getImageData(0, 0, inW, inH)
      this.rectifiedImageData ??= this.ctx.createImageData(RECTIFIED_WIDTH, RECTIFIED_HEIGHT)
      this.virtualPtz.rectifyRgba(srcImg.data, this.rectifiedImageData.data, {
        srcWidth: inW,
        srcHeight: inH,
        outWidth: RECTIFIED_WIDTH,
        outHeight: RECTIFIED_HEIGHT,
        vFovDeg: VIRTUAL_FACE_FOV_DEG,
        yawDeg: this.virtualYawDeg,
        pitchDeg: this.virtualPitchDeg,
      })
      this.ctx.putImageData(this.rectifiedImageData, 0, 0)
      return { plateW: RECTIFIED_WIDTH, plateH: RECTIFIED_HEIGHT }
    }

    if (this.snapshot.width !== inW || this.snapshot.height !== inH) {
      this.plateTexture.dispose()
      this.snapshot.width = inW
      this.snapshot.height = inH
    }
    this.ctx.drawImage(source, 0, 0, inW, inH)
    return { plateW: inW, plateH: inH }
  }

  private tick(generation: number) {
    if (generation !== this.generation || !this.running) return
    try {
      const now = performance.now()
      const frame = this.provider.nextFrame(now)
      if (frame && this.ctx) {
        this.lastFrameMs = now
        this.samples++
        const { plateW, plateH } = this.acquirePlateSnapshot(
          frame.source,
          frame.width,
          frame.height,
        )
        const identity: FrameIdentity = {
          generation,
          sequence: frame.sequence,
          sampledAtMs: now,
          width: plateW,
          height: plateH,
        }
        let pose = null
        if (this.tracker) {
          try {
            const inferenceStart = performance.now()
            const result = this.tracker.detectForVideo(this.snapshot, now)
            this.inferenceTiming.add(performance.now() - inferenceStart)
            const matrix =
              result.faceLandmarks.length === 1
                ? canonicalPoseMeters(result.facialTransformationMatrixes[0])
                : null
            const completedAtMs = performance.now()
            const coherent = usableResult(
              identity,
              { frame: identity, completedAtMs, value: matrix },
              completedAtMs,
              MAX_AGE_MS,
            )
            pose =
              this.activeRevision.preset.filterMode === 'one-euro'
                ? this.smoother.filter(coherent, now)
                : coherent
            this.emit(
              pose ? 'tracking' : 'camera-only',
              pose
                ? this.activeGlb
                  ? 'Verified local GLB face attachment.'
                  : 'Experimental schematic face attachment.'
                : 'No valid fresh face; camera only.',
            )
          } catch {
            try {
              this.tracker.close()
            } catch {
              /* maintain plate */
            }
            this.tracker = null
            this.smoother.reset()
            this.emit('camera-only', 'Face inference failed; camera only. Restart to retry tracking.')
          }
        }
        this.rig.anchor.visible = pose !== null
        if (pose) {
          this.validPoses++
          this.rig.anchor.matrix.fromArray(Array.from(pose))
          this.rig.anchor.matrixWorldNeedsUpdate = true
        }
        this.plateTexture.needsUpdate = true
        const renderStart = performance.now()
        this.draw(plateW, plateH)
        this.renderTiming.add(performance.now() - renderStart)
        if (now - this.lastMetricAt >= 1000) {
          this.lastMetricAt = now
          this.emit(this.currentState, this.currentDetail, true)
        }
      }
      this.schedule(generation)
    } catch {
      this.fail('Frame processing failed. Restart explicitly.')
    }
  }

  private size() {
    const w = Math.max(1, Math.round(this.canvas.clientWidth))
    const h = Math.max(1, Math.round(this.canvas.clientHeight))
    if (this.canvas.width !== w || this.canvas.height !== h) this.gl?.setSize(w, h, false)
    return { w, h }
  }

  private black() {
    if (!this.gl) return
    const { w, h } = this.size()
    this.gl.setScissorTest(false)
    this.gl.setViewport(0, 0, w, h)
    this.gl.setClearColor(0x000000, 1)
    this.gl.clear(true, true, true)
  }

  private draw(width: number, height: number) {
    if (!this.gl) return
    this.black()
    const { w, h } = this.size()
    const v = containedViewport(w, h, width, height)
    this.gl.setViewport(v.x, v.y, v.width, v.height)
    this.gl.setScissor(v.x, v.y, v.width, v.height)
    this.gl.setScissorTest(true)
    this.gl.render(this.plate, this.plateCamera)
    this.gl.clearDepth()
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.gl.render(this.world, this.camera)
    this.gl.setScissorTest(false)
  }

  private fail(detail: string) {
    this.stop()
    this.emit('error', detail, true)
  }

  stop() {
    ++this.generation
    this.running = false
    clearInterval(this.watchdog)
    if (this.usingVideoCallback) this.video.cancelVideoFrameCallback?.(this.callback)
    else cancelAnimationFrame(this.callback)
    this.provider.close()
    try {
      this.tracker?.close()
    } catch {
      /* continue cleanup */
    }
    this.tracker = null
    this.smoother.reset()
    this.rig.anchor.visible = false
    try {
      this.black()
    } catch {
      /* lost context */
    }
    this.snapshot.width = 1
    this.snapshot.height = 1
    this.panoStaging.width = 1
    this.panoStaging.height = 1
    this.rectifiedImageData = null
    this.plateTexture.dispose()
    this.inferenceTiming.clear()
    this.renderTiming.clear()
    this.samples = 0
    this.validPoses = 0
    this.lastMetricAt = 0
    this.emit('idle', 'Camera off.', true)
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    ++this.glbLoadToken
    this.unsubscribeBus()
    this.stop()
    this.clearActiveGlb()
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost)
    this.rig.disposeTextures()
    for (const scene of [this.plate, this.world]) {
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose()
          for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) m.dispose()
        }
      })
    }
    this.gl?.dispose()
    this.gl = null
  }
}
