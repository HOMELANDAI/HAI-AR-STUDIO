import assert from 'node:assert/strict'
import test from 'node:test'
import {
  KIMODO_VRAM_BYTES_CPU_TEXT_ENCODER,
  PINNED_KIMODO_MODEL_ID,
  evaluateKimodoJobRequest,
} from '../services/kimodo-worker/jobPolicy.mjs'

test('Kimodo worker accepts pinned Kimodo-SOMA-RP-v1.2 offline jobs with CPU text encoder (<3 GiB VRAM)', () => {
  const res = evaluateKimodoJobRequest(
    {
      modelId: PINNED_KIMODO_MODEL_ID,
      prompt: 'A futuristic host steps forward and waves to the audience.',
      durationSeconds: 6.0,
      seed: 20261213,
      textEncoderDevice: 'cpu',
    },
    {
      obsStreamActive: false,
      obsRecordActive: false,
      liveProgramActive: false,
      availableVramBytes: 6 * 1024 ** 3, // 6 GiB free
    },
  )

  assert.equal(res.accepted, true)
  assert.equal(res.normalizedPlan.skeleton, 'somaskel77')
  assert.equal(res.normalizedPlan.numFrames, 180)
  assert.equal(res.normalizedPlan.requiredVramBytes, KIMODO_VRAM_BYTES_CPU_TEXT_ENCODER)
  assert.equal(res.normalizedPlan.env.TEXT_ENCODER_DEVICE, 'cpu')
})

test('Kimodo worker blocks jobs whenever OBS stream, OBS record, or /program is active', () => {
  const baseJob = {
    modelId: PINNED_KIMODO_MODEL_ID,
    prompt: 'Host idle loop.',
    durationSeconds: 4,
    seed: 7,
    textEncoderDevice: 'cpu',
  }

  assert.equal(
    evaluateKimodoJobRequest(baseJob, {
      obsStreamActive: true,
      obsRecordActive: false,
      liveProgramActive: false,
    }).accepted,
    false,
  )
  assert.equal(
    evaluateKimodoJobRequest(baseJob, {
      obsStreamActive: false,
      obsRecordActive: true,
      liveProgramActive: false,
    }).accepted,
    false,
  )
  assert.equal(
    evaluateKimodoJobRequest(baseJob, {
      obsStreamActive: false,
      obsRecordActive: false,
      liveProgramActive: true,
    }).accepted,
    false,
  )
})

test('Kimodo worker rejects SMPL-X non-commercial checkpoints, deprecated v1.1, and 17 GiB CUDA jobs on 8 GiB cards', () => {
  const idle = {
    obsStreamActive: false,
    obsRecordActive: false,
    liveProgramActive: false,
    availableVramBytes: 8 * 1024 ** 3,
  }

  const smplx = evaluateKimodoJobRequest(
    {
      modelId: 'Kimodo-SMPLX-RP-v1.2',
      prompt: 'Walk forward.',
      durationSeconds: 4,
      seed: 1,
    },
    idle,
  )
  assert.equal(smplx.accepted, false)
  assert.match(smplx.reason, /SMPL-X/)

  const v11 = evaluateKimodoJobRequest(
    {
      modelId: 'Kimodo-SOMA-RP-v1.1',
      prompt: 'Walk forward.',
      durationSeconds: 4,
      seed: 1,
    },
    idle,
  )
  assert.equal(v11.accepted, false)
  assert.match(v11.reason, /unpinned/)

  const cudaOom = evaluateKimodoJobRequest(
    {
      modelId: PINNED_KIMODO_MODEL_ID,
      prompt: 'Walk forward.',
      durationSeconds: 4,
      seed: 1,
      textEncoderDevice: 'cuda', // needs 17 GiB
    },
    idle,
  )
  assert.equal(cudaOom.accepted, false)
  assert.match(cudaOom.reason, /Insufficient free VRAM/)
})
