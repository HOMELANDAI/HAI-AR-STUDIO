import {
  ARKIT_52_BLENDSHAPES,
  type Arkit52BlendshapeName,
  type BakedMotionClip,
} from '../../contracts/animation'
import { CHUNK_JSON, GLB_MAGIC, GLB_VERSION } from '../vault/glbInspector'

/**
 * Phase C & D Asset Manifest Readiness Validators (`src/features/assets/`):
 * - Inspects glTF 2.0 `.glb` meshes for 52 ARKit morph-target (`extras.targetNames`)
 *   compatibility required by NVIDIA Audio2Face-3D (`M2N`).
 * - Validates offline baked motion clips (`Kimodo-SOMA-RP-v1.2`) before Asset Vault
 *   publication so unapproved or non-finite clips never reach the broadcast renderer.
 */

export type GlbMorphTargetReport = Readonly<{
  validGlb: boolean
  totalMorphPrimitives: number
  maxTargetsOnSingleMesh: number
  namedTargets: readonly string[]
  arkit52Matched: readonly Arkit52BlendshapeName[]
  arkit52CoverageRatio: number
  /** True when valid GLB exposes >= 15 canonical ARKit blendshape names (e.g., jawOpen, mouthClose, eyeBlinkLeft/Right). */
  audio2FaceReady: boolean
  notes: readonly string[]
}>

type GltfMorphMesh = {
  name?: string
  primitives?: Array<{ targets?: unknown[] }>
  extras?: { targetNames?: unknown }
}

const ARKIT_LOWER_MAP = new Map<string, Arkit52BlendshapeName>(
  ARKIT_52_BLENDSHAPES.map((name) => [name.toLowerCase(), name]),
)

function normalizeBlendshapeCandidate(rawName: string): Arkit52BlendshapeName | null {
  const cleaned = rawName.trim().replace(/^.*[:./]/, '').replace(/_/g, '').toLowerCase()
  for (const [lower, canonical] of ARKIT_LOWER_MAP.entries()) {
    if (cleaned === lower) return canonical
  }
  return null
}

export function inspectGlbMorphTargets(buffer: ArrayBuffer): GlbMorphTargetReport {
  const empty = (note: string): GlbMorphTargetReport =>
    Object.freeze({
      validGlb: false,
      totalMorphPrimitives: 0,
      maxTargetsOnSingleMesh: 0,
      namedTargets: Object.freeze([]),
      arkit52Matched: Object.freeze([]),
      arkit52CoverageRatio: 0,
      audio2FaceReady: false,
      notes: Object.freeze([note]),
    })

  if (buffer.byteLength < 20) {
    return empty('Buffer is smaller than a 20-byte GLB header.')
  }
  const view = new DataView(buffer)
  if (view.getUint32(0, true) !== GLB_MAGIC || view.getUint32(4, true) !== GLB_VERSION) {
    return empty('Invalid GLB 2.0 container header.')
  }
  const chunkLen = view.getUint32(12, true)
  const chunkType = view.getUint32(16, true)
  if (chunkType !== CHUNK_JSON || 20 + chunkLen > buffer.byteLength) {
    return empty('Missing or truncated JSON chunk in GLB container.')
  }

  let parsed: { meshes?: GltfMorphMesh[] }
  try {
    parsed = JSON.parse(
      new TextDecoder('utf-8').decode(new Uint8Array(buffer, 20, chunkLen)),
    ) as { meshes?: GltfMorphMesh[] }
  } catch {
    return empty('Malformed UTF-8 JSON chunk in GLB container.')
  }

  const meshes = Array.isArray(parsed.meshes) ? parsed.meshes : []
  let totalMorphPrimitives = 0
  let maxTargetsOnSingleMesh = 0
  const namedSet = new Set<string>()
  const matchedSet = new Set<Arkit52BlendshapeName>()

  for (const mesh of meshes) {
    for (const prim of mesh.primitives ?? []) {
      const targetCount = Array.isArray(prim.targets) ? prim.targets.length : 0
      if (targetCount > 0) {
        totalMorphPrimitives += 1
        maxTargetsOnSingleMesh = Math.max(maxTargetsOnSingleMesh, targetCount)
      }
    }
    if (Array.isArray(mesh.extras?.targetNames)) {
      for (const entry of mesh.extras.targetNames) {
        if (typeof entry === 'string' && entry.trim()) {
          namedSet.add(entry.trim())
          const match = normalizeBlendshapeCandidate(entry)
          if (match) matchedSet.add(match)
        }
      }
    }
  }

  const arkit52Matched = Array.from(matchedSet)
  const arkit52CoverageRatio = Number((arkit52Matched.length / ARKIT_52_BLENDSHAPES.length).toFixed(4))
  const hasCoreSpeechShapes = matchedSet.has('jawOpen') && (matchedSet.has('mouthClose') || matchedSet.has('mouthFunnel'))
  const audio2FaceReady = totalMorphPrimitives > 0 && arkit52Matched.length >= 15 && hasCoreSpeechShapes

  const notes: string[] = []
  if (totalMorphPrimitives === 0) {
    notes.push('Rigid asset (0 morph primitives); suitable for M1 rigid helmet tracking, not Audio2Face-3D lip-sync.')
  } else if (!audio2FaceReady) {
    notes.push(
      `Found ${maxTargetsOnSingleMesh} morph targets (${arkit52Matched.length}/52 ARKit names matched); export mesh.extras.targetNames with jawOpen/mouthClose + >=15 ARKit shapes for Audio2Face-3D.`,
    )
  } else {
    notes.push(`Audio2Face-3D morph-ready (${arkit52Matched.length}/52 ARKit blendshapes matched).`)
  }

  return Object.freeze({
    validGlb: true,
    totalMorphPrimitives,
    maxTargetsOnSingleMesh,
    namedTargets: Object.freeze(Array.from(namedSet)),
    arkit52Matched: Object.freeze(arkit52Matched),
    arkit52CoverageRatio,
    audio2FaceReady,
    notes: Object.freeze(notes),
  })
}

export type ClipBroadcastValidation = Readonly<{
  eligible: boolean
  errors: readonly string[]
}>

export function validateBakedMotionClipForBroadcast(clip: BakedMotionClip): ClipBroadcastValidation {
  const errors: string[] = []
  if (!clip.approvedForBroadcast) {
    errors.push('Motion clip has not been explicitly approved for broadcast by the producer.')
  }
  if (!/^[a-f0-9]{64}$/i.test(clip.sha256)) {
    errors.push('Motion clip is missing a valid 64-character SHA-256 integrity hash.')
  }
  if (!Number.isFinite(clip.fps) || clip.fps <= 0 || clip.fps > 120) {
    errors.push(`Invalid clip frame rate (${clip.fps} fps).`)
  }
  if (!Number.isInteger(clip.frameCount) || clip.frameCount <= 0) {
    errors.push('Motion clip contains zero frames.')
  }
  const trackEntries = Object.entries(clip.jointTracks)
  if (trackEntries.length === 0) {
    errors.push('Motion clip contains zero retargeted HAI semantic joint tracks.')
  }
  for (const [jointName, frames] of trackEntries) {
    if (!frames || frames.length !== clip.frameCount) {
      errors.push(`Joint track "${jointName}" length does not match clip frameCount (${clip.frameCount}).`)
      continue
    }
    for (let i = 0; i < frames.length; i++) {
      const kf = frames[i]
      if (!kf.rotationEulerDeg.every(Number.isFinite)) {
        errors.push(`Joint track "${jointName}" has non-finite Euler angles at frame ${i}.`)
        break
      }
    }
  }

  return Object.freeze({
    eligible: errors.length === 0,
    errors: Object.freeze(errors),
  })
}
