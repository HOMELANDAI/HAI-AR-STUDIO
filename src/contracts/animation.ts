import type { ProviderLifecycleState } from './providers'
import type { SemanticJointName } from '../features/tracking/bodyRetargeter'

/**
 * Optional Facial-Animation (Audio2Face-3D / MediaPipe), Motion-Generation
 * (Kimodo SOMA / future ARDY), and Phase E Channel-Ownership Contracts (ADR-013).
 *
 * Core runtime remains 100% independent of CUDA, TensorRT, PyTorch, or Python:
 * - Facial animation providers deliver normalized 52 ARKit-compatible morph weights.
 * - Generative motion runs offline in `services/kimodo-worker`, producing SHA-256
 *   approved retargeted animation clips stored in the Asset Vault prior to broadcast.
 */

export const ARKIT_52_BLENDSHAPES = Object.freeze([
  'browDownLeft',
  'browDownRight',
  'browInnerUp',
  'browOuterUpLeft',
  'browOuterUpRight',
  'cheekPuff',
  'cheekSquintLeft',
  'cheekSquintRight',
  'eyeBlinkLeft',
  'eyeBlinkRight',
  'eyeLookDownLeft',
  'eyeLookDownRight',
  'eyeLookInLeft',
  'eyeLookInRight',
  'eyeLookOutLeft',
  'eyeLookOutRight',
  'eyeLookUpLeft',
  'eyeLookUpRight',
  'eyeSquintLeft',
  'eyeSquintRight',
  'eyeWideLeft',
  'eyeWideRight',
  'jawForward',
  'jawLeft',
  'jawOpen',
  'jawRight',
  'mouthClose',
  'mouthDimpleLeft',
  'mouthDimpleRight',
  'mouthFrownLeft',
  'mouthFrownRight',
  'mouthFunnel',
  'mouthLeft',
  'mouthLowerDownLeft',
  'mouthLowerDownRight',
  'mouthPressLeft',
  'mouthPressRight',
  'mouthPucker',
  'mouthRight',
  'mouthRollLower',
  'mouthRollUpper',
  'mouthShrugLower',
  'mouthShrugUpper',
  'mouthSmileLeft',
  'mouthSmileRight',
  'mouthStretchLeft',
  'mouthStretchRight',
  'mouthUpperUpLeft',
  'mouthUpperUpRight',
  'noseSneerLeft',
  'noseSneerRight',
  'tongueOut',
] as const)

export type Arkit52BlendshapeName = (typeof ARKIT_52_BLENDSHAPES)[number]

/** Audio2Face-3D emotion controls (`emotionExecutor`). Bounded [0..1]. */
export type Audio2FaceEmotionName =
  | 'amazement'
  | 'anger'
  | 'cheekiness'
  | 'disgust'
  | 'fear'
  | 'grief'
  | 'joy'
  | 'outOfBreath'
  | 'pain'
  | 'sadness'

export type FacialAnimationSource =
  | 'audio2face-3d'
  | 'mediapipe-face-blendshapes'
  | 'neutral-fallback'

export type FacialAnimationFrame = Readonly<{
  providerId: string
  source: FacialAnimationSource
  sequence: number
  /** Audio timeline position in milliseconds for prerecorded/live speech sync checks (Phase C). */
  audioTimeMs: number | null
  hostTimestampMs: number
  weights: Readonly<Partial<Record<Arkit52BlendshapeName, number>>>
  emotions?: Readonly<Partial<Record<Audio2FaceEmotionName, number>>>
}>

export interface FacialAnimationProvider {
  readonly id: string
  readonly source: FacialAnimationSource
  getLifecycleState(): ProviderLifecycleState
  start(): Promise<void>
  stop(): Promise<void>
  dispose(): void
  subscribe(listener: (frame: FacialAnimationFrame) => void): () => void
}

/**
 * Skeleton conventions for generative motion pipelines:
 * - `soma-77`: NVIDIA Kimodo `v1.2` (`somaskel77`, 77-joint SOMA hierarchy; supports `.bvh` and `.npz`)
 * - `hai-semantic-28`: Retargeted HAI Glowhouse semantic rig (`SemanticJointName`)
 * - `ardy-core-27`: Reserved for Phase M7 evaluation (`nv-tlabs/ardy`, 27-joint real-time skeleton)
 */
export type MotionSkeletonKind = 'soma-77' | 'hai-semantic-28' | 'ardy-core-27'

export type MotionGenerationRequest = Readonly<{
  jobId: string
  modelId: 'Kimodo-SOMA-RP-v1.2'
  textEncoderDevice: 'cpu' | 'cuda'
  prompt: string
  durationSeconds: number // Kimodo single-segment max 10.0s (300 frames @ 30fps)
  seed: number
  exportFormats: readonly ('bvh' | 'npz')[]
}>

export type BakedJointKeyframe = Readonly<{
  positionMeters?: readonly [number, number, number]
  rotationEulerDeg: readonly [number, number, number]
}>

export type BakedMotionClip = Readonly<{
  clipId: string
  name: string
  sha256: string
  sourceModelId: string
  sourceSkeleton: MotionSkeletonKind
  fps: number
  frameCount: number
  durationSeconds: number
  rootTranslationMeters: ReadonlyArray<readonly [number, number, number]>
  footContacts?: ReadonlyArray<readonly [leftHeel: boolean, leftToe: boolean, rightHeel: boolean, rightToe: boolean]>
  jointTracks: Readonly<Partial<Record<SemanticJointName, readonly BakedJointKeyframe[]>>>
  approvedForBroadcast: boolean
}>

export interface MotionGenerationProvider {
  readonly id: string
  getLifecycleState(): ProviderLifecycleState
  submitOfflineJob(request: MotionGenerationRequest): Promise<{ accepted: boolean; reason: string }>
  cancelJob(jobId: string): Promise<void>
}

/**
 * Phase E — Explicit Single-Authority Ownership of Animation Channels (`MA-06`).
 * Prevents MediaPipe live tracking, Audio2Face-3D speech blendshapes, Kinect body tracking,
 * and baked Kimodo SOMA clips from overwriting the same transform or morph target.
 */
export type HeadPoseAuthority = 'mediapipe-face-4x4' | 'kinect-head-32' | 'baked-motion-clip' | 'static-rest'
export type FacialMorphAuthority = 'audio2face-3d' | 'mediapipe-blendshapes' | 'neutral-rest'
export type UpperBodyAuthority = 'mediapipe-pose-33' | 'kinect-bt-32' | 'baked-kimodo-clip' | 'rest-pose'
export type LowerBodyRootAuthority = 'kinect-bt-32' | 'baked-kimodo-clip' | 'locked-stage-origin'

export type ChannelOwnershipProfile = Readonly<{
  profileId: string
  label: string
  headRigidPose: HeadPoseAuthority
  facialMorphs: FacialMorphAuthority
  upperBody: UpperBodyAuthority
  lowerBodyAndRoot: LowerBodyRootAuthority
}>

export const DEFAULT_CHANNEL_PROFILES: Readonly<Record<string, ChannelOwnershipProfile>> = Object.freeze({
  m1_verse_helmet: {
    profileId: 'm1_verse_helmet',
    label: 'M1 Live Verse Helmet (Rigid Face 4x4 Only)',
    headRigidPose: 'mediapipe-face-4x4',
    facialMorphs: 'neutral-rest',
    upperBody: 'rest-pose',
    lowerBodyAndRoot: 'locked-stage-origin',
  },
  m2n_a2f_host: {
    profileId: 'm2n_a2f_host',
    label: 'M2N Digital Host (MediaPipe Head + Audio2Face-3D Lip-Sync)',
    headRigidPose: 'mediapipe-face-4x4',
    facialMorphs: 'audio2face-3d',
    upperBody: 'mediapipe-pose-33',
    lowerBodyAndRoot: 'locked-stage-origin',
  },
  m3n_hybrid_stage: {
    profileId: 'm3n_hybrid_stage',
    label: 'Phase E Hybrid Performer (Live Head + A2F Speech + Approved Kimodo Body Clip)',
    headRigidPose: 'mediapipe-face-4x4',
    facialMorphs: 'audio2face-3d',
    upperBody: 'baked-kimodo-clip',
    lowerBodyAndRoot: 'baked-kimodo-clip',
  },
  m4_kinect_fullbody: {
    profileId: 'm4_kinect_fullbody',
    label: 'M4 Kinect Full-Body Glowhouse + Live Face Helmet',
    headRigidPose: 'mediapipe-face-4x4',
    facialMorphs: 'mediapipe-blendshapes',
    upperBody: 'kinect-bt-32',
    lowerBodyAndRoot: 'kinect-bt-32',
  },
})
