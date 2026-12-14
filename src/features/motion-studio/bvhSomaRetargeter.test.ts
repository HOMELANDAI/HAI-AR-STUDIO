import { describe, expect, it } from 'vitest'
import { validateBakedMotionClipForBroadcast } from '../assets/assetManifest'
import { parseBvhText, retargetSomaBvhToHai } from './bvhSomaRetargeter'

const SAMPLE_SOMA_BVH = `HIERARCHY
ROOT Hips
{
  OFFSET 0.00 0.95 0.00
  CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation
  JOINT Spine
  {
    OFFSET 0.00 0.12 0.00
    CHANNELS 3 Zrotation Xrotation Yrotation
    JOINT Chest
    {
      OFFSET 0.00 0.18 0.00
      CHANNELS 3 Zrotation Xrotation Yrotation
      JOINT Neck
      {
        OFFSET 0.00 0.14 0.00
        CHANNELS 3 Zrotation Xrotation Yrotation
        JOINT Head
        {
          OFFSET 0.00 0.10 0.00
          CHANNELS 3 Zrotation Xrotation Yrotation
          End Site
          {
            OFFSET 0.00 0.12 0.00
          }
        }
      }
      JOINT LeftShoulder
      {
        OFFSET 0.05 0.12 0.00
        CHANNELS 3 Zrotation Xrotation Yrotation
        JOINT LeftArm
        {
          OFFSET 0.12 0.00 0.00
          CHANNELS 3 Zrotation Xrotation Yrotation
          JOINT LeftForeArm
          {
            OFFSET 0.26 0.00 0.00
            CHANNELS 3 Zrotation Xrotation Yrotation
            End Site
            {
              OFFSET 0.22 0.00 0.00
            }
          }
        }
      }
    }
  }
}
MOTION
Frames: 3
Frame Time: 0.0333333
0.00 0.95 0.00  0.0 1.0 0.0  0.0 2.0 0.0  0.0 1.5 0.0  0.0 0.0 0.0  0.0 -1.0 2.0  1.0 0.0 0.0  5.0 10.0 -3.0  0.0 25.0 0.0
0.01 0.96 -0.04  0.5 1.2 0.2  0.0 2.5 0.0  0.0 1.8 0.0  0.0 0.5 0.0  0.0 -1.5 3.0  1.2 0.0 0.0  6.0 12.0 -4.0  0.0 30.0 0.0
0.02 0.95 -0.08  1.0 1.4 0.4  0.0 3.0 0.0  0.0 2.0 0.0  0.0 1.0 0.0  0.0 -2.0 4.0  1.4 0.0 0.0  7.0 14.0 -5.0  0.0 35.0 0.0
`

describe('parseBvhText & retargetSomaBvhToHai', () => {
  it('parses 30 fps SOMA BVH hierarchy/motion and retargets onto HAI semantic joints with SHA-256 hash', async () => {
    const parsed = parseBvhText(SAMPLE_SOMA_BVH)
    expect(parsed.joints).toHaveLength(8)
    expect(parsed.frameCount).toBe(3)
    expect(parsed.fps).toBeCloseTo(30, 1)

    const report = await retargetSomaBvhToHai({
      clipId: 'kimodo-soma-test-01',
      name: 'Stage Intro Walk',
      bvhText: SAMPLE_SOMA_BVH,
    })

    expect(report.clip.sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(report.clip.fps).toBe(30)
    expect(report.clip.approvedForBroadcast).toBe(false)
    expect(report.mappedHaiJoints).toEqual(
      expect.arrayContaining([
        'pelvis',
        'spineNavel',
        'spineChest',
        'neck',
        'head',
        'clavicleLeft',
        'shoulderLeft',
        'elbowLeft',
      ]),
    )
    expect(report.clip.rootTranslationMeters[2]).toEqual([0.02, 0.95, -0.08])
    expect(report.clip.jointTracks.elbowLeft?.[2].rotationEulerDeg).toEqual([35, 0, 0])

    // Unapproved by default -> blocked from broadcast until producer approves
    expect(validateBakedMotionClipForBroadcast(report.clip).eligible).toBe(false)
    expect(
      validateBakedMotionClipForBroadcast({ ...report.clip, approvedForBroadcast: true }).eligible,
    ).toBe(true)
  })

  it('rejects truncated or malformed BVH files', () => {
    expect(() => parseBvhText('NOT_BVH')).toThrow(/HIERARCHY/)
    expect(() =>
      parseBvhText(`HIERARCHY
ROOT Hips
{
  OFFSET 0 0 0
  CHANNELS 3 Zrotation Xrotation Yrotation
}
MOTION
Frames: 2
Frame Time: 0.0333333
0 0 0`),
    ).toThrow(/Truncated BVH MOTION/)
  })
})
