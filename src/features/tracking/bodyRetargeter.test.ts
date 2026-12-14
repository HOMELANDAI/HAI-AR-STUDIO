import { describe, expect, it } from 'vitest'
import { Matrix4, Quaternion } from 'three'
import {
  retargetKinectBody32,
  retargetMediaPipePose33,
} from './bodyRetargeter'
import type { KinectRawJoint, MediaPipeWorldLandmark } from './bodyRetargeter'

describe('Explicit 33-MediaPipe vs 32-Kinect Semantic Body Retargeter (AGENTS.md Rule 4, R-D2)', () => {
  it('retargets 33 MediaPipe worldLandmarks into hip-centered HAI meters (+Y up, -Z fwd) without faking camera position or clavicles', () => {
    const lms: MediaPipeWorldLandmark[] = Array.from({ length: 33 }, () => ({
      x: 0,
      y: 0,
      z: 0,
      visibility: 0.95,
    }))
    // MediaPipe optical hip-centered meters: +Y is down, so shoulders above hips have NEGATIVE y!
    lms[11] = { x: -0.18, y: -0.46, z: -0.04, visibility: 0.92 } // left_shoulder
    lms[12] = { x: 0.18, y: -0.46, z: -0.04, visibility: 0.94 } // right_shoulder
    lms[23] = { x: -0.11, y: 0.0, z: 0.0, visibility: 0.98 } // left_hip
    lms[24] = { x: 0.11, y: 0.0, z: 0.0, visibility: 0.96 } // right_hip
    lms[15] = { x: -0.32, y: -0.12, z: -0.25, visibility: 0.2 } // low-visibility left_wrist -> gated out

    const pose = retargetMediaPipePose33(lms, 240, 0.5)!
    expect(pose).not.toBeNull()
    expect(pose.coordinateSpace).toBe('hai-hip-centered-meters')
    expect(pose.joints.shoulderLeft?.positionMeters).toEqual([-0.18, 0.46, 0.04])
    expect(pose.joints.shoulderLeft?.orientationXYZW).toBeNull()
    expect(pose.joints.pelvis?.provenance).toBe('derived-midpoint')
    expect(pose.joints.neck?.positionMeters).toEqual([0, 0.46, 0.04])
    expect(pose.joints.clavicleLeft).toBeUndefined()
    expect(pose.joints.wristLeft).toBeUndefined()
    // Reject wrong array length (e.g. passing 32 Kinect joints into MediaPipe 33 adapter!)
    expect(retargetMediaPipePose33(lms.slice(0, 32), 240)).toBeNull()
  })

  it('retargets 32 Azure Kinect joints from mm + WXYZ quaternions into HAI meters + B-conjugated XYZW quaternions', () => {
    // Construct an arbitrary proper rotation in Kinect optical frame and verify B * R * B^-1 == R(q_hai)!
    const qOptical = new Quaternion().setFromAxisAngle({ x: 0.3, y: 0.7, z: -0.5 } as never, 0.85).normalize()
    const joints32: KinectRawJoint[] = Array.from({ length: 32 }, () => ({
      positionMm: [0, 0, 1800] as const,
      orientationWXYZ: [qOptical.w, qOptical.x, qOptical.y, qOptical.z] as const,
      confidenceLevel: 2,
    }))
    joints32[0] = {
      positionMm: [120, 250, 2100],
      orientationWXYZ: [qOptical.w, qOptical.x, qOptical.y, qOptical.z],
      confidenceLevel: 3,
    }
    joints32[8] = {
      positionMm: [300, 100, 1900],
      orientationWXYZ: [1, 0, 0, 0],
      confidenceLevel: 1, // LOW confidence (< 2) -> filtered out
    }

    const pose = retargetKinectBody32(joints32, 550_000, 2)!
    expect(pose).not.toBeNull()
    expect(pose.coordinateSpace).toBe('hai-kinect-depth-camera-meters')
    expect(pose.joints.pelvis?.positionMeters[0]).toBeCloseTo(0.12, 6)
    expect(pose.joints.pelvis?.positionMeters[1]).toBeCloseTo(-0.25, 6)
    expect(pose.joints.pelvis?.positionMeters[2]).toBeCloseTo(-2.1, 6)
    expect(pose.joints.handLeft).toBeUndefined()

    const qHaiArr = pose.joints.pelvis!.orientationXYZW!
    const qHai = new Quaternion(qHaiArr[0], qHaiArr[1], qHaiArr[2], qHaiArr[3])
    const rHaiFromQuat = new Matrix4().makeRotationFromQuaternion(qHai)

    const B = new Matrix4().makeScale(1, -1, -1) // diag(1, -1, -1)
    const rOptical = new Matrix4().makeRotationFromQuaternion(qOptical)
    const rExpected = B.clone().multiply(rOptical).multiply(B)

    for (let i = 0; i < 16; i++) {
      expect(rHaiFromQuat.elements[i]).toBeCloseTo(rExpected.elements[i], 5)
    }
    // Reject passing 33 MediaPipe points into the 32-joint Kinect adapter
    expect(retargetKinectBody32([...joints32, joints32[0]], 550_000)).toBeNull()
  })
})
