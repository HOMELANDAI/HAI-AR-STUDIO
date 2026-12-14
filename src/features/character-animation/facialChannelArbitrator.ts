import {
  ARKIT_52_BLENDSHAPES,
  type Arkit52BlendshapeName,
  type ChannelOwnershipProfile,
  type FacialAnimationFrame,
  type FacialAnimationSource,
} from '../../contracts/animation'

/**
 * Phase C & E — Facial Animation Channel Arbitrator & Safe Neutral Decay (`MA-06`, `M2N`).
 *
 * - Enforces single-authority morph target ownership (`audio2face-3d` vs `mediapipe-blendshapes` vs `neutral-rest`).
 * - Clamps all 52 ARKit blendshape weights to `[0..1]` and strips NaN/Infinity.
 * - Smoothly decays stale facial weights to neutral `0` when the active provider drops out
 *   (e.g., Audio2Face-3D native process timeout), preventing frozen open-mouth frames on air.
 */

export const DEFAULT_FACIAL_MAX_STALE_MS = 200
export const DEFAULT_FACIAL_DECAY_DURATION_MS = 250

const ARKIT_SET = new Set<string>(ARKIT_52_BLENDSHAPES)

export type ResolvedFacialMorphState = Readonly<{
  activeSource: FacialAnimationSource
  stale: boolean
  decayFactor: number
  audioTimeMs: number | null
  weights: Readonly<Partial<Record<Arkit52BlendshapeName, number>>>
}>

export function sanitizeBlendshapeWeights(
  rawWeights: Readonly<Partial<Record<Arkit52BlendshapeName, number>>>,
  scale = 1,
): Readonly<Partial<Record<Arkit52BlendshapeName, number>>> {
  if (!Number.isFinite(scale) || scale <= 0) {
    return Object.freeze({})
  }
  const out: Partial<Record<Arkit52BlendshapeName, number>> = {}
  for (const [key, value] of Object.entries(rawWeights)) {
    if (!ARKIT_SET.has(key)) continue
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    const clamped = Math.min(1, Math.max(0, value)) * Math.min(1, scale)
    if (clamped > 1e-5) {
      out[key as Arkit52BlendshapeName] = Number(clamped.toFixed(5))
    }
  }
  return Object.freeze(out)
}

export function resolveFacialMorphWeights(options: {
  profile: ChannelOwnershipProfile
  frame: FacialAnimationFrame | null
  nowMs: number
  maxStaleMs?: number
  decayDurationMs?: number
}): ResolvedFacialMorphState {
  const maxStaleMs = options.maxStaleMs ?? DEFAULT_FACIAL_MAX_STALE_MS
  const decayDurationMs = Math.max(1, options.decayDurationMs ?? DEFAULT_FACIAL_DECAY_DURATION_MS)
  const authority = options.profile.facialMorphs

  const neutral: ResolvedFacialMorphState = Object.freeze({
    activeSource: 'neutral-fallback',
    stale: false,
    decayFactor: 0,
    audioTimeMs: null,
    weights: Object.freeze({}),
  })

  if (authority === 'neutral-rest' || !options.frame || !Number.isFinite(options.nowMs)) {
    return neutral
  }

  const expectedSource: FacialAnimationSource =
    authority === 'audio2face-3d' ? 'audio2face-3d' : 'mediapipe-face-blendshapes'

  if (options.frame.source !== expectedSource) {
    // Reject unauthorized morph writes (single-authority rule MA-06)
    return neutral
  }

  if (!Number.isFinite(options.frame.hostTimestampMs)) {
    return neutral
  }

  const ageMs = Math.max(0, options.nowMs - options.frame.hostTimestampMs)
  if (ageMs <= maxStaleMs) {
    return Object.freeze({
      activeSource: expectedSource,
      stale: false,
      decayFactor: 1,
      audioTimeMs: options.frame.audioTimeMs,
      weights: sanitizeBlendshapeWeights(options.frame.weights, 1),
    })
  }

  const overtimeMs = ageMs - maxStaleMs
  if (overtimeMs >= decayDurationMs) {
    return Object.freeze({
      activeSource: 'neutral-fallback',
      stale: true,
      decayFactor: 0,
      audioTimeMs: null,
      weights: Object.freeze({}),
    })
  }

  const decayFactor = Number((1 - overtimeMs / decayDurationMs).toFixed(4))
  return Object.freeze({
    activeSource: expectedSource,
    stale: true,
    decayFactor,
    audioTimeMs: options.frame.audioTimeMs,
    weights: sanitizeBlendshapeWeights(options.frame.weights, decayFactor),
  })
}
