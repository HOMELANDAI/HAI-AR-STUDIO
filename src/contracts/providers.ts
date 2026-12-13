import type { OutputPhase, OutputView } from '../features/production/obsOutputState'

/**
 * Planned and active adapter boundaries for HAI AR Studio (MA-01..MA-09).
 * Time is monotonic within each declared clock domain; never subtract across
 * unmapped clocks. Null calibrationId means uncalibrated, never identity.
 */

export type CapabilityKey =
  | 'rgb'
  | 'face-pose-4x4'
  | 'face-landmarks'
  | 'body-landmarks-33'
  | 'kinect-body-32'
  | 'depth-mm'
  | 'depth-confidence'
  | 'camera-intrinsics'
  | 'head-occluder'
  | 'obs-bridge-v5'
  | 'signed-effect-qr'

export type CapabilityStatus = Readonly<{
  capability: CapabilityKey
  supported: boolean
  available: boolean
  enabled: boolean
  valid: boolean
  detail: string
}>

export type ClockStamp = Readonly<{
  clockId: string
  ticks: bigint
  unit: 'ns' | 'us'
}>

export interface TimedSample<T> {
  readonly providerId: string
  readonly sessionId: string
  readonly generation: number
  readonly sequence: number
  readonly sourceTime: ClockStamp | null
  readonly hostTimestampMs: number
  readonly hostClockId: string
  readonly presentationTimestampMs?: number
  readonly calibrationId: string | null
  readonly payload: T
}

export type ProviderLifecycleState =
  | 'idle'
  | 'probing'
  | 'initializing'
  | 'running'
  | 'paused'
  | 'stopped'
  | 'error'

export type TrackingState = 'unavailable' | 'initializing' | 'tracking' | 'limited' | 'lost'

export type TrackingFrame = {
  providerId: string
  generation: number
  frameId: number
  timestampMs: number
  calibrationId: string | null
  state: TrackingState
  face?: {
    /** Column-major 4x4 rigid matrix in HAI canonical meters (+X right, +Y up, -Z forward). */
    headMatrix: readonly number[]
    confidence?: number
  }
  body?: {
    /** Canonical named joints after explicit skeleton retargeting (never raw index equivalence). */
    joints: Readonly<Record<string, readonly [number, number, number]>>
  }
}

export interface TrackingProvider {
  readonly id: string
  readonly capabilities: readonly CapabilityStatus[]
  getLifecycleState(): ProviderLifecycleState
  start(): Promise<void>
  stop(): Promise<void>
  dispose(): void
  subscribe(listener: (frame: TrackingFrame) => void): () => void
}

/**
 * Independent OBS stream and record states (ADR-004, ADR-009).
 * Replaces any single 'both' enum so stream reconnects or record pauses
 * remain independent and fail closed to 'unknown' when unverified.
 */
export type BridgeConnectionState = 'disconnected' | 'connecting' | 'authenticated' | 'error'

export type ProductionSnapshot = Readonly<{
  bridge: BridgeConnectionState
  stream: OutputView
  record: OutputView
  visibleStreamPhase: OutputPhase
  visibleRecordPhase: OutputPhase
  activeRevisionId: string | null
  detail: string
}>

export type ShowCommand =
  | 'status'
  | 'disable-effect'
  | 'select-approved-revision'
  | 'set-program-scene'
  | 'start-stream'
  | 'stop-stream'
  | 'start-record'
  | 'stop-record'

export interface ProducerBridge {
  getStatus(): Promise<ProductionSnapshot>
  /** Authenticated loopback server-side bridge ONLY; no OBS credentials in browser bundles. */
  command(command: ShowCommand, revisionId?: string): Promise<ProductionSnapshot>
}
