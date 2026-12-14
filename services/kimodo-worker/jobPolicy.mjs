/**
 * Isolated NVIDIA Kimodo Offline Motion-Generation Worker Policy (`services/kimodo-worker/`).
 *
 * Upstream reference: `https://github.com/nv-tlabs/kimodo`
 * - Pins `Kimodo-SOMA-RP-v1.2` (Oct 2026 release fixing BONES-SEED split leak in v1.1).
 * - Rejects SMPL-X checkpoints (`Kimodo-SMPLX-*`) due to non-commercial SMPL-X licensing
 *   and lack of `.bvh` export support in upstream Kimodo.
 * - Defaults to `TEXT_ENCODER_DEVICE=cpu` (< 3 GiB VRAM) vs `cuda` (~17 GiB VRAM).
 * - Enforces mutual exclusion against active OBS livestreaming, OBS recording, and `/program` capture.
 */

export const PINNED_KIMODO_MODEL_ID = 'Kimodo-SOMA-RP-v1.2'
export const KIMODO_MAX_SEGMENT_SECONDS = 10.0
export const KIMODO_FPS = 30
export const KIMODO_VRAM_BYTES_CPU_TEXT_ENCODER = 3 * 1024 ** 3 // 3 GiB
export const KIMODO_VRAM_BYTES_CUDA_TEXT_ENCODER = 17 * 1024 ** 3 // 17 GiB

/**
 * @param {object} request
 * @param {object} runtimeState
 * @param {boolean} runtimeState.obsStreamActive
 * @param {boolean} runtimeState.obsRecordActive
 * @param {boolean} runtimeState.liveProgramActive
 * @param {number | null} [runtimeState.availableVramBytes]
 */
export function evaluateKimodoJobRequest(request, runtimeState) {
  if (!request || typeof request !== 'object') {
    return { accepted: false, reason: 'Invalid Kimodo job payload.' }
  }

  if (runtimeState?.obsStreamActive || runtimeState?.obsRecordActive) {
    return {
      accepted: false,
      reason: 'Rejected: OBS stream or recording is active. Kimodo runs strictly offline prior to broadcast.',
    }
  }

  if (runtimeState?.liveProgramActive) {
    return {
      accepted: false,
      reason: 'Rejected: /program AR renderer is active. Stop live camera capture before running Kimodo.',
    }
  }

  const modelId = String(request.modelId ?? '')
  if (modelId.toLowerCase().includes('smplx')) {
    return {
      accepted: false,
      reason: `Rejected model "${modelId}": SMPL-X weights carry non-commercial restrictions and do not export BVH; use "${PINNED_KIMODO_MODEL_ID}".`,
    }
  }
  if (modelId !== PINNED_KIMODO_MODEL_ID) {
    return {
      accepted: false,
      reason: `Rejected unpinned model "${modelId}"; worker pins "${PINNED_KIMODO_MODEL_ID}".`,
    }
  }

  const prompt = typeof request.prompt === 'string' ? request.prompt.trim() : ''
  if (prompt.length < 3 || prompt.length > 500) {
    return {
      accepted: false,
      reason: 'Prompt must be between 3 and 500 characters.',
    }
  }

  const durationSeconds = Number(request.durationSeconds)
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > KIMODO_MAX_SEGMENT_SECONDS) {
    return {
      accepted: false,
      reason: `durationSeconds (${request.durationSeconds}) must be in (0, ${KIMODO_MAX_SEGMENT_SECONDS}]s (${KIMODO_MAX_SEGMENT_SECONDS * KIMODO_FPS} frames @ ${KIMODO_FPS} fps).`,
    }
  }

  const seed = Number(request.seed)
  if (!Number.isInteger(seed) || seed < 0 || seed > 0x7fffffff) {
    return {
      accepted: false,
      reason: 'seed must be a deterministic non-negative 31-bit integer for reproducible motion baking.',
    }
  }

  const textEncoderDevice = request.textEncoderDevice === 'cuda' ? 'cuda' : 'cpu'
  const requiredVramBytes =
    textEncoderDevice === 'cuda'
      ? KIMODO_VRAM_BYTES_CUDA_TEXT_ENCODER
      : KIMODO_VRAM_BYTES_CPU_TEXT_ENCODER

  if (
    typeof runtimeState?.availableVramBytes === 'number' &&
    Number.isFinite(runtimeState.availableVramBytes) &&
    runtimeState.availableVramBytes < requiredVramBytes
  ) {
    const availGiB = (runtimeState.availableVramBytes / 1024 ** 3).toFixed(1)
    const reqGiB = (requiredVramBytes / 1024 ** 3).toFixed(1)
    return {
      accepted: false,
      reason: `Insufficient free VRAM (${availGiB} GiB available, ${reqGiB} GiB required for TEXT_ENCODER_DEVICE=${textEncoderDevice}). Switch textEncoderDevice to "cpu" (< 3 GiB VRAM).`,
    }
  }

  return {
    accepted: true,
    reason: 'Accepted for offline SOMA-77 motion generation.',
    normalizedPlan: Object.freeze({
      modelId: PINNED_KIMODO_MODEL_ID,
      skeleton: 'somaskel77',
      fps: KIMODO_FPS,
      numFrames: Math.max(1, Math.round(durationSeconds * KIMODO_FPS)),
      seed,
      textEncoderDevice,
      requiredVramBytes,
      env: Object.freeze({
        TEXT_ENCODER_DEVICE: textEncoderDevice,
      }),
      exportFormats: Object.freeze(['bvh', 'npz']),
    }),
  }
}
