import { describe, expect, it } from 'vitest'
import { DEFAULT_CHANNEL_PROFILES, type FacialAnimationFrame } from '../../contracts/animation'
import { resolveFacialMorphWeights } from './facialChannelArbitrator'

describe('resolveFacialMorphWeights', () => {
  const a2fFrame: FacialAnimationFrame = {
    providerId: 'native-a2f-local',
    source: 'audio2face-3d',
    sequence: 42,
    audioTimeMs: 1400,
    hostTimestampMs: 1000,
    weights: {
      jawOpen: 0.8,
      mouthSmileLeft: 1.4, // out of range -> clamped to 1
      mouthSmileRight: Number.NaN, // stripped
    },
  }

  it('accepts fresh Audio2Face-3D weights when profile grants audio2face-3d authority and clamps [0..1]', () => {
    const res = resolveFacialMorphWeights({
      profile: DEFAULT_CHANNEL_PROFILES.m2n_a2f_host,
      frame: a2fFrame,
      nowMs: 1120,
    })
    expect(res.activeSource).toBe('audio2face-3d')
    expect(res.stale).toBe(false)
    expect(res.weights.jawOpen).toBe(0.8)
    expect(res.weights.mouthSmileLeft).toBe(1)
    expect(res.weights.mouthSmileRight).toBeUndefined()
  })

  it('rejects Audio2Face-3D frames when profile assigns facialMorphs to mediapipe-blendshapes or neutral-rest', () => {
    const blockedOnHelmet = resolveFacialMorphWeights({
      profile: DEFAULT_CHANNEL_PROFILES.m1_verse_helmet,
      frame: a2fFrame,
      nowMs: 1050,
    })
    expect(blockedOnHelmet.activeSource).toBe('neutral-fallback')
    expect(Object.keys(blockedOnHelmet.weights)).toHaveLength(0)

    const blockedOnKinectMp = resolveFacialMorphWeights({
      profile: DEFAULT_CHANNEL_PROFILES.m4_kinect_fullbody,
      frame: a2fFrame,
      nowMs: 1050,
    })
    expect(blockedOnKinectMp.activeSource).toBe('neutral-fallback')
  })

  it('smoothly decays stale Audio2Face-3D frames to neutral 0 on inference dropout', () => {
    // maxStaleMs = 200, decayDurationMs = 200 -> at age 300ms (100ms overtime), decayFactor = 0.5
    const midDecay = resolveFacialMorphWeights({
      profile: DEFAULT_CHANNEL_PROFILES.m2n_a2f_host,
      frame: a2fFrame,
      nowMs: 1300,
      maxStaleMs: 200,
      decayDurationMs: 200,
    })
    expect(midDecay.stale).toBe(true)
    expect(midDecay.decayFactor).toBeCloseTo(0.5, 3)
    expect(midDecay.weights.jawOpen).toBeCloseTo(0.4, 3)

    // At age 450ms (>= 400ms), fully neutral fallback
    const fullFallback = resolveFacialMorphWeights({
      profile: DEFAULT_CHANNEL_PROFILES.m2n_a2f_host,
      frame: a2fFrame,
      nowMs: 1450,
      maxStaleMs: 200,
      decayDurationMs: 200,
    })
    expect(fullFallback.activeSource).toBe('neutral-fallback')
    expect(fullFallback.decayFactor).toBe(0)
    expect(Object.keys(fullFallback.weights)).toHaveLength(0)
  })
})
