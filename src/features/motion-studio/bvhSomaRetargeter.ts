import type { BakedJointKeyframe, BakedMotionClip } from '../../contracts/animation'
import type { SemanticJointName } from '../tracking/bodyRetargeter'

/**
 * Offline `.bvh` Motion Parser & NVIDIA Kimodo (`somaskel77`) -> HAI Semantic Rig Retargeter
 * (`Phase D — M3N: Kimodo`, ADR-013).
 *
 * - Kimodo `Kimodo-SOMA-RP-v1.2` exports `.bvh` Exclusively for the 77-joint SOMA skeleton
 *   (`somaskel77`, 30 fps, max 10.0s / 300 frames per single segment).
 * - Runs offline in the Studio Asset Vault or `services/kimodo-worker` prior to broadcast.
 * - Produces SHA-256 hashed `BakedMotionClip` records with `approvedForBroadcast: false` by
 *   default so a producer explicitly reviews and approves clips before live show use.
 */

export const KIMODO_TARGET_FPS = 30
export const KIMODO_SINGLE_SEGMENT_MAX_SECONDS = 10.05

export type BvhChannelName =
  | 'Xposition'
  | 'Yposition'
  | 'Zposition'
  | 'Xrotation'
  | 'Yrotation'
  | 'Zrotation'

export type ParsedBvhJoint = Readonly<{
  name: string
  parentIndex: number | null
  offset: readonly [number, number, number]
  channels: readonly BvhChannelName[]
  channelStartIndex: number
}>

export type ParsedBvhDocument = Readonly<{
  joints: readonly ParsedBvhJoint[]
  totalChannels: number
  frameCount: number
  frameTimeSeconds: number
  fps: number
  frames: ReadonlyArray<readonly number[]>
}>

/**
 * Maps SOMA (`somaskel77` / BONES-SEED / standard humanoid BVH aliases) to HAI `SemanticJointName`.
 * Keys are lowercased with underscores/colons/hyphens stripped.
 */
const SOMA_TO_HAI_JOINT_MAP: Readonly<Record<string, SemanticJointName>> = Object.freeze({
  hips: 'pelvis',
  pelvis: 'pelvis',
  root: 'pelvis',
  soma_hips: 'pelvis',
  spine: 'spineNavel',
  spine1: 'spineNavel',
  abdomen: 'spineNavel',
  spine2: 'spineChest',
  spine3: 'spineChest',
  chest: 'spineChest',
  upperchest: 'spineChest',
  neck: 'neck',
  neck1: 'neck',
  head: 'head',
  leftshoulder: 'clavicleLeft',
  lcollar: 'clavicleLeft',
  leftclavicle: 'clavicleLeft',
  lclavicle: 'clavicleLeft',
  leftarm: 'shoulderLeft',
  lshoulder: 'shoulderLeft',
  leftupperarm: 'shoulderLeft',
  luparm: 'shoulderLeft',
  leftforearm: 'elbowLeft',
  lelbow: 'elbowLeft',
  leftlowerarm: 'elbowLeft',
  llowarm: 'elbowLeft',
  lefthand: 'wristLeft',
  lwrist: 'wristLeft',
  lefthandindex1: 'handTipLeft',
  lefthandthumb1: 'thumbLeft',
  rightshoulder: 'clavicleRight',
  rcollar: 'clavicleRight',
  rightclavicle: 'clavicleRight',
  rclavicle: 'clavicleRight',
  rightarm: 'shoulderRight',
  rshoulder: 'shoulderRight',
  rightupperarm: 'shoulderRight',
  ruparm: 'shoulderRight',
  rightforearm: 'elbowRight',
  relbow: 'elbowRight',
  rightlowerarm: 'elbowRight',
  rlowarm: 'elbowRight',
  righthand: 'wristRight',
  rwrist: 'wristRight',
  righthandindex1: 'handTipRight',
  righthandthumb1: 'thumbRight',
  leftupleg: 'hipLeft',
  lhip: 'hipLeft',
  leftthigh: 'hipLeft',
  lthigh: 'hipLeft',
  leftleg: 'kneeLeft',
  lknee: 'kneeLeft',
  leftshin: 'kneeLeft',
  lcalf: 'kneeLeft',
  leftfoot: 'ankleLeft',
  lankle: 'ankleLeft',
  lefttoebase: 'footLeft',
  ltoe: 'footLeft',
  lefttoe: 'footLeft',
  rightupleg: 'hipRight',
  rhip: 'hipRight',
  rightthigh: 'hipRight',
  rthigh: 'hipRight',
  rightleg: 'kneeRight',
  rknee: 'kneeRight',
  rightshin: 'kneeRight',
  rcalf: 'kneeRight',
  rightfoot: 'ankleRight',
  rankle: 'ankleRight',
  righttoebase: 'footRight',
  rtoe: 'footRight',
  righttoe: 'footRight',
})

const VALID_CHANNELS = new Set<string>([
  'Xposition',
  'Yposition',
  'Zposition',
  'Xrotation',
  'Yrotation',
  'Zrotation',
])

export function mapSomaJointNameToHai(rawJointName: string): SemanticJointName | null {
  const stripped = rawJointName
    .trim()
    .replace(/^.*:/, '') // strip namespace prefix e.g. SOMA:Hips
    .replace(/[_.\-\s]/g, '')
    .toLowerCase()
  return SOMA_TO_HAI_JOINT_MAP[stripped] ?? null
}

export function parseBvhText(bvhText: string): ParsedBvhDocument {
  const tokens = bvhText
    .replace(/\r\n/g, '\n')
    .split(/\s+/)
    .filter((t) => t.length > 0)

  let cursor = 0
  const next = (): string => {
    if (cursor >= tokens.length) {
      throw new Error('Unexpected end of BVH stream.')
    }
    return tokens[cursor++]
  }

  if (next() !== 'HIERARCHY') {
    throw new Error('BVH file must start with HIERARCHY.')
  }

  type MutableJoint = {
    name: string
    parentIndex: number | null
    offset: [number, number, number]
    channels: BvhChannelName[]
    channelStartIndex: number
  }

  const joints: MutableJoint[] = []
  let totalChannels = 0
  const stack: Array<number | 'END_SITE'> = []

  while (cursor < tokens.length) {
    const tok = next()
    if (tok === 'MOTION') {
      break
    }
    if (tok === 'ROOT' || tok === 'JOINT') {
      const name = next()
      const parentCandidate = stack.length > 0 ? stack[stack.length - 1] : null
      const parentIndex = typeof parentCandidate === 'number' ? parentCandidate : null
      const jointIndex = joints.length
      joints.push({
        name,
        parentIndex,
        offset: [0, 0, 0],
        channels: [],
        channelStartIndex: totalChannels,
      })
      if (next() !== '{') {
        throw new Error(`Expected '{' after ${tok} ${name}.`)
      }
      stack.push(jointIndex)
    } else if (tok === 'End') {
      const siteTok = next()
      if (siteTok !== 'Site') {
        throw new Error(`Expected 'End Site', encountered 'End ${siteTok}'.`)
      }
      if (next() !== '{') {
        throw new Error("Expected '{' after End Site.")
      }
      stack.push('END_SITE')
    } else if (tok === 'OFFSET') {
      const ox = Number(next())
      const oy = Number(next())
      const oz = Number(next())
      if (![ox, oy, oz].every(Number.isFinite)) {
        throw new Error('Non-finite BVH OFFSET coordinates.')
      }
      const top = stack[stack.length - 1]
      if (typeof top === 'number') {
        joints[top].offset = [ox, oy, oz]
      }
    } else if (tok === 'CHANNELS') {
      const count = Number(next())
      if (!Number.isInteger(count) || count < 0 || count > 9) {
        throw new Error(`Invalid BVH CHANNELS count (${count}).`)
      }
      const top = stack[stack.length - 1]
      if (typeof top !== 'number') {
        throw new Error('CHANNELS encountered outside ROOT/JOINT block.')
      }
      joints[top].channelStartIndex = totalChannels
      const chList: BvhChannelName[] = []
      for (let i = 0; i < count; i++) {
        const ch = next()
        if (!VALID_CHANNELS.has(ch)) {
          throw new Error(`Unsupported BVH channel "${ch}".`)
        }
        chList.push(ch as BvhChannelName)
      }
      joints[top].channels = chList
      totalChannels += count
    } else if (tok === '}') {
      if (stack.length === 0) {
        throw new Error("Unmatched '}' in BVH HIERARCHY.")
      }
      stack.pop()
    } else {
      throw new Error(`Unexpected token "${tok}" in BVH HIERARCHY.`)
    }
  }

  if (stack.length !== 0) {
    throw new Error('Unclosed block in BVH HIERARCHY before MOTION section.')
  }
  if (joints.length === 0) {
    throw new Error('BVH HIERARCHY defines zero joints.')
  }

  const framesLabel = next()
  if (framesLabel !== 'Frames:') {
    throw new Error(`Expected 'Frames:' in BVH MOTION section, received "${framesLabel}".`)
  }
  const frameCount = Number(next())
  if (!Number.isInteger(frameCount) || frameCount <= 0) {
    throw new Error(`Invalid BVH frame count (${frameCount}).`)
  }

  const frameWord = next()
  const timeWord = next()
  if (frameWord !== 'Frame' || timeWord !== 'Time:') {
    throw new Error(`Expected 'Frame Time:' in BVH MOTION section.`)
  }
  const frameTimeSeconds = Number(next())
  if (!Number.isFinite(frameTimeSeconds) || frameTimeSeconds <= 0) {
    throw new Error(`Invalid BVH Frame Time (${frameTimeSeconds}).`)
  }

  const expectedValues = frameCount * totalChannels
  const remaining = tokens.length - cursor
  if (remaining < expectedValues) {
    throw new Error(
      `Truncated BVH MOTION data: expected ${expectedValues} channel values (${frameCount} frames x ${totalChannels} channels), found ${remaining}.`,
    )
  }

  const frames: Array<readonly number[]> = []
  for (let f = 0; f < frameCount; f++) {
    const row: number[] = new Array<number>(totalChannels)
    for (let c = 0; c < totalChannels; c++) {
      const val = Number(tokens[cursor++])
      if (!Number.isFinite(val)) {
        throw new Error(`Non-finite motion sample at frame ${f}, channel ${c}.`)
      }
      row[c] = val
    }
    frames.push(Object.freeze(row))
  }

  return Object.freeze({
    joints: Object.freeze(
      joints.map((j) =>
        Object.freeze({
          name: j.name,
          parentIndex: j.parentIndex,
          offset: Object.freeze(j.offset),
          channels: Object.freeze(j.channels),
          channelStartIndex: j.channelStartIndex,
        }),
      ),
    ),
    totalChannels,
    frameCount,
    frameTimeSeconds,
    fps: Number((1 / frameTimeSeconds).toFixed(3)),
    frames: Object.freeze(frames),
  })
}

async function sha256HexFromText(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

export type SomaRetargetReport = Readonly<{
  clip: BakedMotionClip
  totalSourceJoints: number
  mappedHaiJoints: readonly SemanticJointName[]
  unmappedSourceJointCount: number
  warnings: readonly string[]
}>

/**
 * Retargets a SOMA (`somaskel77`) or compatible humanoid `.bvh` text payload into a
 * SHA-256 hashed `BakedMotionClip` targeting HAI's semantic body rig (`SemanticJointName`).
 */
export async function retargetSomaBvhToHai(options: {
  clipId: string
  name: string
  bvhText: string
  sourceModelId?: string
  /** Scale factor converting BVH root translation units into meters (1.0 for meters, 0.01 for centimeters). */
  rootUnitsScaleToMeters?: number
}): Promise<SomaRetargetReport> {
  const doc = parseBvhText(options.bvhText)
  const sha256 = await sha256HexFromText(options.bvhText)
  const scale = options.rootUnitsScaleToMeters ?? 1.0
  const warnings: string[] = []

  if (Math.abs(doc.fps - KIMODO_TARGET_FPS) > 0.6) {
    warnings.push(
      `Clip cadence is ${doc.fps} fps (Kimodo SOMA standard is ${KIMODO_TARGET_FPS} fps); verify playback interpolation.`,
    )
  }

  const durationSeconds = Number((doc.frameCount * doc.frameTimeSeconds).toFixed(4))
  if (durationSeconds > KIMODO_SINGLE_SEGMENT_MAX_SECONDS) {
    warnings.push(
      `Clip duration (${durationSeconds.toFixed(2)}s) exceeds Kimodo 10.0s single-segment horizon; verify multi-segment stitch continuity.`,
    )
  }

  if (doc.joints.length !== 77) {
    warnings.push(
      `Source BVH has ${doc.joints.length} joints (Kimodo v1.2 somaskel77 canonical count is 77).`,
    )
  }

  const jointTracks: Partial<Record<SemanticJointName, readonly BakedJointKeyframe[]>> = {}
  const mappedHaiJoints: SemanticJointName[] = []
  let unmappedSourceJointCount = 0

  const rootTranslations: Array<readonly [number, number, number]> = []

  for (let f = 0; f < doc.frameCount; f++) {
    const row = doc.frames[f]
    const rootJoint = doc.joints[0]
    let rx = 0
    let ry = 0
    let rz = 0
    for (let c = 0; c < rootJoint.channels.length; c++) {
      const ch = rootJoint.channels[c]
      const v = row[rootJoint.channelStartIndex + c] * scale
      if (ch === 'Xposition') rx = v
      else if (ch === 'Yposition') ry = v
      else if (ch === 'Zposition') rz = v
    }
    rootTranslations.push(Object.freeze([rx, ry, rz] as const))
  }

  for (const j of doc.joints) {
    const semantic = mapSomaJointNameToHai(j.name)
    if (!semantic || jointTracks[semantic]) {
      if (!semantic) unmappedSourceJointCount += 1
      continue
    }

    const keyframes: BakedJointKeyframe[] = []
    for (let f = 0; f < doc.frameCount; f++) {
      const row = doc.frames[f]
      let ex = 0
      let ey = 0
      let ez = 0
      let px: number | undefined
      let py: number | undefined
      let pz: number | undefined

      for (let c = 0; c < j.channels.length; c++) {
        const ch = j.channels[c]
        const val = row[j.channelStartIndex + c]
        if (ch === 'Xrotation') ex = val
        else if (ch === 'Yrotation') ey = val
        else if (ch === 'Zrotation') ez = val
        else if (ch === 'Xposition') px = val * scale
        else if (ch === 'Yposition') py = val * scale
        else if (ch === 'Zposition') pz = val * scale
      }

      const kf: BakedJointKeyframe =
        px !== undefined || py !== undefined || pz !== undefined
          ? Object.freeze({
              positionMeters: Object.freeze([px ?? 0, py ?? 0, pz ?? 0] as const),
              rotationEulerDeg: Object.freeze([ex, ey, ez] as const),
            })
          : Object.freeze({
              rotationEulerDeg: Object.freeze([ex, ey, ez] as const),
            })

      keyframes.push(kf)
    }

    jointTracks[semantic] = Object.freeze(keyframes)
    mappedHaiJoints.push(semantic)
  }

  if (mappedHaiJoints.length === 0) {
    throw new Error('BVH clip contains zero recognizable SOMA / humanoid semantic joints.')
  }

  const clip: BakedMotionClip = Object.freeze({
    clipId: options.clipId,
    name: options.name,
    sha256,
    sourceModelId: options.sourceModelId ?? 'Kimodo-SOMA-RP-v1.2',
    sourceSkeleton: doc.joints.length === 77 ? 'soma-77' : 'hai-semantic-28',
    fps: Math.round(doc.fps),
    frameCount: doc.frameCount,
    durationSeconds,
    rootTranslationMeters: Object.freeze(rootTranslations),
    jointTracks: Object.freeze(jointTracks),
    approvedForBroadcast: false,
  })

  return Object.freeze({
    clip,
    totalSourceJoints: doc.joints.length,
    mappedHaiJoints: Object.freeze(mappedHaiJoints),
    unmappedSourceJointCount,
    warnings: Object.freeze(warnings),
  })
}
