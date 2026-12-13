/**
 * Explicit Semantic Body Rig Retargeter for 33-Landmark MediaPipe Pose and
 * 32-Joint Azure Kinect Body Tracking SDK 1.1.2 (AGENTS.md Rule 4, R-D2, SC-02).
 *
 * INVARIANTS:
 * 1. Never equate MediaPipe 33 landmark indices with Azure Kinect 32 joint indices.
 * 2. Never label MediaPipe hip-centered `worldLandmarks` as metric camera-space position.
 * 3. Preserve coordinate-space identity, source clock/timestamp, confidence gating,
 *    and explicit provenance ('measured' | 'derived-midpoint' | 'approximate').
 * 4. Basis conversion `B = diag(1, -1, -1)` (180° rotation about +X, det = +1)
 *    maps optical (+X right, +Y down, +Z forward) into HAI canonical (+X right, +Y up, -Z forward),
 *    conjugating unit quaternions `(x, y, z, w)` -> `(x, -y, -z, w)`.
 */

export type SemanticJointName =
  | 'pelvis'
  | 'spineNavel'
  | 'spineChest'
  | 'neck'
  | 'head'
  | 'nose'
  | 'clavicleLeft'
  | 'shoulderLeft'
  | 'elbowLeft'
  | 'wristLeft'
  | 'handLeft'
  | 'handTipLeft'
  | 'thumbLeft'
  | 'clavicleRight'
  | 'shoulderRight'
  | 'elbowRight'
  | 'wristRight'
  | 'handRight'
  | 'handTipRight'
  | 'thumbRight'
  | 'hipLeft'
  | 'kneeLeft'
  | 'ankleLeft'
  | 'footLeft'
  | 'hipRight'
  | 'kneeRight'
  | 'ankleRight'
  | 'footRight'

export type BodyCoordinateSpace =
  | 'hai-hip-centered-meters' // MediaPipe Pose worldLandmarks (origin = hip midpoint, NOT camera position)
  | 'hai-kinect-depth-camera-meters' // Azure Kinect depth sensor origin in canonical HAI axes

export type JointProvenance = 'measured' | 'derived-midpoint' | 'approximate'

export type CanonicalBodyJoint = Readonly<{
  positionMeters: readonly [number, number, number]
  /** Unit quaternion `[x, y, z, w]` in HAI canonical basis; `null` when provider gives positions only. */
  orientationXYZW: readonly [number, number, number, number] | null
  confidence: number // normalized [0..1]
  provenance: JointProvenance
}>

export type CanonicalBodyPose = Readonly<{
  schemaId: 'hai-semantic-body-v1'
  sourceProvider: 'mediapipe-pose-33' | 'azure-kinect-bt-32'
  coordinateSpace: BodyCoordinateSpace
  timestampUsOrMs: number
  clockDomain: 'browser-monotonic-ms' | 'kinect-device-us'
  joints: Readonly<Partial<Record<SemanticJointName, CanonicalBodyJoint>>>
}>

export type MediaPipeWorldLandmark = Readonly<{
  x: number
  y: number
  z: number
  visibility?: number
}>

/** Azure Kinect Body Tracking SDK 1.1.2 `k4abt_joint_confidence_level_t` (0=NONE, 1=LOW, 2=MEDIUM, 3=HIGH). */
export type KinectConfidenceLevel = 0 | 1 | 2 | 3

export type KinectRawJoint = Readonly<{
  positionMm: readonly [number, number, number]
  /** K4ABT `k4a_quaternion_t::wxyz` (`[w, x, y, z]`) in Kinect depth-camera optical frame. */
  orientationWXYZ: readonly [number, number, number, number]
  confidenceLevel: KinectConfidenceLevel
}>

function finite3(v: readonly [number, number, number]): boolean {
  return Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2])
}

function opticalMetersToHai(x: number, y: number, z: number): readonly [number, number, number] {
  return Object.freeze([x, -y, -z] as const)
}

function conjugateOpticalQuaternionWXYZToHaiXYZW(
  wxyz: readonly [number, number, number, number],
): readonly [number, number, number, number] | null {
  const [w, x, y, z] = wxyz
  if (![w, x, y, z].every(Number.isFinite)) return null
  const len = Math.hypot(x, y, z, w)
  if (len < 1e-6) return null
  // Conjugation by B = diag(1, -1, -1) = RotX(pi) maps (x, y, z, w) -> (x, -y, -z, w).
  return Object.freeze([x / len, -y / len, -z / len, w / len] as const)
}

const MP_DIRECT_MAP: ReadonlyArray<
  readonly [index: number, joint: SemanticJointName, provenance: JointProvenance]
> = [
  [0, 'nose', 'measured'],
  [11, 'shoulderLeft', 'measured'],
  [12, 'shoulderRight', 'measured'],
  [13, 'elbowLeft', 'measured'],
  [14, 'elbowRight', 'measured'],
  [15, 'wristLeft', 'measured'],
  [16, 'wristRight', 'measured'],
  [19, 'handTipLeft', 'approximate'], // left_index approximation (R-D2)
  [20, 'handTipRight', 'approximate'], // right_index approximation (R-D2)
  [21, 'thumbLeft', 'approximate'],
  [22, 'thumbRight', 'approximate'],
  [23, 'hipLeft', 'measured'],
  [24, 'hipRight', 'measured'],
  [25, 'kneeLeft', 'measured'],
  [26, 'kneeRight', 'measured'],
  [27, 'ankleLeft', 'measured'],
  [28, 'ankleRight', 'measured'],
  [31, 'footLeft', 'approximate'], // left_foot_index approximation (R-D2)
  [32, 'footRight', 'approximate'],
]

/**
 * Retargets 33 MediaPipe Pose `worldLandmarks` (hip-centered meters, optical +Y down)
 * into HAI canonical hip-relative meters (+X right, +Y up, -Z forward).
 * Explicitly leaves `clavicleLeft/Right` and `spineNavel` unpopulated unless measured,
 * and derives `pelvis`, `neck`, `spineChest`, and `head` when supporting landmarks meet `minVisibility`.
 */
export function retargetMediaPipePose33(
  worldLandmarks: readonly MediaPipeWorldLandmark[],
  hostTimestampMs: number,
  minVisibility = 0.5,
): CanonicalBodyPose | null {
  if (
    !Array.isArray(worldLandmarks) ||
    worldLandmarks.length !== 33 ||
    !Number.isFinite(hostTimestampMs) ||
    hostTimestampMs < 0
  ) {
    return null
  }

  const joints: Partial<Record<SemanticJointName, CanonicalBodyJoint>> = {}
  const visOf = (lm: MediaPipeWorldLandmark) =>
    typeof lm.visibility === 'number' && Number.isFinite(lm.visibility) ? lm.visibility : 1

  for (const [idx, name, provenance] of MP_DIRECT_MAP) {
    const lm = worldLandmarks[idx]
    if (!lm || !finite3([lm.x, lm.y, lm.z])) continue
    const vis = visOf(lm)
    if (vis < minVisibility) continue
    joints[name] = Object.freeze({
      positionMeters: opticalMetersToHai(lm.x, lm.y, lm.z),
      orientationXYZW: null,
      confidence: Math.min(1, Math.max(0, vis)),
      provenance,
    })
  }

  const hipL = joints.hipLeft
  const hipR = joints.hipRight
  if (hipL && hipR) {
    joints.pelvis = Object.freeze({
      positionMeters: Object.freeze([
        (hipL.positionMeters[0] + hipR.positionMeters[0]) * 0.5,
        (hipL.positionMeters[1] + hipR.positionMeters[1]) * 0.5,
        (hipL.positionMeters[2] + hipR.positionMeters[2]) * 0.5,
      ] as const),
      orientationXYZW: null,
      confidence: Math.min(hipL.confidence, hipR.confidence),
      provenance: 'derived-midpoint',
    })
  }

  const shL = joints.shoulderLeft
  const shR = joints.shoulderRight
  if (shL && shR) {
    joints.neck = Object.freeze({
      positionMeters: Object.freeze([
        (shL.positionMeters[0] + shR.positionMeters[0]) * 0.5,
        (shL.positionMeters[1] + shR.positionMeters[1]) * 0.5,
        (shL.positionMeters[2] + shR.positionMeters[2]) * 0.5,
      ] as const),
      orientationXYZW: null,
      confidence: Math.min(shL.confidence, shR.confidence),
      provenance: 'derived-midpoint',
    })
  }

  if (joints.pelvis && joints.neck) {
    const p = joints.pelvis.positionMeters
    const n = joints.neck.positionMeters
    joints.spineChest = Object.freeze({
      positionMeters: Object.freeze([
        p[0] + (n[0] - p[0]) * 0.65,
        p[1] + (n[1] - p[1]) * 0.65,
        p[2] + (n[2] - p[2]) * 0.65,
      ] as const),
      orientationXYZW: null,
      confidence: Math.min(joints.pelvis.confidence, joints.neck.confidence),
      provenance: 'derived-midpoint',
    })
  }

  const earL = worldLandmarks[7]
  const earR = worldLandmarks[8]
  if (
    earL &&
    earR &&
    finite3([earL.x, earL.y, earL.z]) &&
    finite3([earR.x, earR.y, earR.z]) &&
    Math.min(visOf(earL), visOf(earR)) >= minVisibility
  ) {
    joints.head = Object.freeze({
      positionMeters: opticalMetersToHai(
        (earL.x + earR.x) * 0.5,
        (earL.y + earR.y) * 0.5,
        (earL.z + earR.z) * 0.5,
      ),
      orientationXYZW: null,
      confidence: Math.min(1, Math.max(0, Math.min(visOf(earL), visOf(earR)))),
      provenance: 'derived-midpoint',
    })
  }

  if (Object.keys(joints).length === 0) return null

  return Object.freeze({
    schemaId: 'hai-semantic-body-v1',
    sourceProvider: 'mediapipe-pose-33',
    coordinateSpace: 'hai-hip-centered-meters',
    timestampUsOrMs: hostTimestampMs,
    clockDomain: 'browser-monotonic-ms',
    joints: Object.freeze(joints),
  })
}

// Official Azure Kinect Body Tracking SDK 1.1.2 `k4abt_joint_id_t` indices (0..31).
const KINECT_32_MAP: ReadonlyArray<readonly [index: number, joint: SemanticJointName]> = [
  [0, 'pelvis'],
  [1, 'spineNavel'],
  [2, 'spineChest'],
  [3, 'neck'],
  [4, 'clavicleLeft'],
  [5, 'shoulderLeft'],
  [6, 'elbowLeft'],
  [7, 'wristLeft'],
  [8, 'handLeft'],
  [9, 'handTipLeft'],
  [10, 'thumbLeft'],
  [11, 'clavicleRight'],
  [12, 'shoulderRight'],
  [13, 'elbowRight'],
  [14, 'wristRight'],
  [15, 'handRight'],
  [16, 'handTipRight'],
  [17, 'thumbRight'],
  [18, 'hipLeft'],
  [19, 'kneeLeft'],
  [20, 'ankleLeft'],
  [21, 'footLeft'],
  [22, 'hipRight'],
  [23, 'kneeRight'],
  [24, 'ankleRight'],
  [25, 'footRight'],
  [26, 'head'],
  [27, 'nose'],
]

/**
 * Retargets 32 Azure Kinect Body Tracking SDK 1.1.2 joints from depth-camera
 * millimeters (+X right, +Y down, +Z forward) and `wxyz` orientations into HAI
 * canonical depth-camera meters (`diag(0.001, -0.001, -0.001)`) and conjugated
 * `xyzw` unit quaternions. Rejects joints with `z_mm <= 0` or confidence below `minConfidenceLevel`.
 */
export function retargetKinectBody32(
  kinectJoints: readonly KinectRawJoint[],
  deviceTimestampUs: number,
  minConfidenceLevel: KinectConfidenceLevel = 2, // MEDIUM (2) default
): CanonicalBodyPose | null {
  if (
    !Array.isArray(kinectJoints) ||
    kinectJoints.length !== 32 ||
    !Number.isFinite(deviceTimestampUs) ||
    deviceTimestampUs < 0
  ) {
    return null
  }

  const joints: Partial<Record<SemanticJointName, CanonicalBodyJoint>> = {}
  for (const [idx, name] of KINECT_32_MAP) {
    const raw = kinectJoints[idx]
    if (!raw || !finite3(raw.positionMm)) continue
    if (raw.confidenceLevel < minConfidenceLevel) continue
    const [xMm, yMm, zMm] = raw.positionMm
    if (zMm <= 0) continue // optical depth <= 0 mm is invalid behind/at sensor (SC-04)

    joints[name] = Object.freeze({
      positionMeters: Object.freeze([0.001 * xMm, -0.001 * yMm, -0.001 * zMm] as const),
      orientationXYZW: conjugateOpticalQuaternionWXYZToHaiXYZW(raw.orientationWXYZ),
      confidence: raw.confidenceLevel / 3,
      provenance: 'measured',
    })
  }

  if (Object.keys(joints).length === 0) return null

  return Object.freeze({
    schemaId: 'hai-semantic-body-v1',
    sourceProvider: 'azure-kinect-bt-32',
    coordinateSpace: 'hai-kinect-depth-camera-meters',
    timestampUsOrMs: deviceTimestampUs,
    clockDomain: 'kinect-device-us',
    joints: Object.freeze(joints),
  })
}
