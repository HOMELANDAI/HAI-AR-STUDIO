/**
 * Hardware-Independent GPU Capability, Encoder, & VRAM Telemetry Contracts
 * (Phase A & M1C — NVIDIA & AMD Integration Directive, ADR-013).
 *
 * - NVIDIA is preferred for CUDA/TensorRT generative inference (Audio2Face-3D, Kimodo) and NVENC.
 * - AMD is first-class supported for WebGL/Three.js rendering, OBS AMF encoding, and DirectML/CPU fallbacks.
 * - Browser runtimes cannot read physical VRAM directly; physical VRAM/utilization must come from
 *   an explicit workstation inventory file or `native/gpu-monitor` (NVML / Windows DXGI), never fabricated.
 */

export type GpuVendor = 'nvidia' | 'amd' | 'intel' | 'apple' | 'software' | 'unknown'

export type HardwareEncoderKind = 'nvenc' | 'amf' | 'qsv' | 'x264-cpu'

export type InferenceBackendKind =
  | 'cuda-tensorrt'
  | 'directml'
  | 'rocm'
  | 'wasm-simd'
  | 'cpu'

export type VramPressureLevel = 'unknown' | 'nominal' | 'elevated' | 'critical'

export type GpuAdapterDescriptor = Readonly<{
  index: number
  name: string
  vendor: GpuVendor
  driverVersion: string | null
  /** Physical dedicated VRAM in bytes (64-bit safe; null when unprobed in browser-only mode). */
  vramTotalBytes: number | null
  recommendedObsEncoder: HardwareEncoderKind
  supportedBackends: readonly InferenceBackendKind[]
}>

export type WorkstationInventory = Readonly<{
  schemaId: 'hai-workstation-inventory-v1'
  capturedAtIso: string
  platform: 'windows-11' | 'linux-dev-vm' | 'browser-only'
  cpuName: string | null
  logicalCores: number | null
  totalRamBytes: number | null
  gpus: readonly GpuAdapterDescriptor[]
}>

export type GpuTelemetrySample = Readonly<{
  adapterIndex: number
  sampledAtMs: number
  source: 'nvml' | 'dxgi' | 'browser-unprobed'
  vramUsedBytes: number | null
  vramBudgetBytes: number | null
  vramPressure: VramPressureLevel
  gpuUtilizationPercent: number | null
  encoderUtilizationPercent: number | null
  temperatureCelsius: number | null
}>

export type PipelineLatencySummary = Readonly<{
  windowSamples: number
  inferenceP50Ms: number | null
  inferenceP95Ms: number | null
  inferenceP99Ms: number | null
  renderSubmitP50Ms: number | null
  renderSubmitP95Ms: number | null
  renderSubmitP99Ms: number | null
  droppedCaptureFrames: number
}>

export type BackgroundAiAdmission = Readonly<{
  allowed: boolean
  reason: string
}>

export function classifyGpuVendor(rendererOrName: string): GpuVendor {
  const s = rendererOrName.toLowerCase()
  if (
    s.includes('swiftshader') ||
    s.includes('llvmpipe') ||
    s.includes('microsoft basic render') ||
    s.includes('software')
  ) {
    return 'software'
  }
  if (s.includes('nvidia') || s.includes('geforce') || s.includes('rtx') || s.includes('quadro')) {
    return 'nvidia'
  }
  if (s.includes('amd') || s.includes('radeon') || s.includes('advanced micro devices')) {
    return 'amd'
  }
  if (s.includes('intel') || s.includes('arc') || s.includes('iris') || s.includes('uhd')) {
    return 'intel'
  }
  if (s.includes('apple')) {
    return 'apple'
  }
  return 'unknown'
}

export function recommendObsEncoder(vendor: GpuVendor): HardwareEncoderKind {
  if (vendor === 'nvidia') return 'nvenc'
  if (vendor === 'amd') return 'amf'
  if (vendor === 'intel') return 'qsv'
  return 'x264-cpu'
}

export function classifyVramPressure(
  usedBytes: number | null,
  budgetBytes: number | null,
): VramPressureLevel {
  if (
    usedBytes === null ||
    budgetBytes === null ||
    !Number.isFinite(usedBytes) ||
    !Number.isFinite(budgetBytes) ||
    usedBytes < 0 ||
    budgetBytes <= 0
  ) {
    return 'unknown'
  }
  const ratio = usedBytes / budgetBytes
  if (ratio >= 0.9) return 'critical'
  if (ratio >= 0.78) return 'elevated'
  return 'nominal'
}

/**
 * Enforces the directive: "Never allow background AI generation to interrupt live production."
 * Blocks offline heavy tasks (such as Kimodo diffusion) whenever live capture, streaming,
 * or recording is active, or when GPU VRAM is insufficient or under pressure.
 */
export function evaluateBackgroundAiAdmission(options: {
  liveProgramActive: boolean
  obsStreamActive: boolean
  obsRecordActive: boolean
  requiredVramBytes: number
  adapter: GpuAdapterDescriptor | null
  telemetry: GpuTelemetrySample | null
}): BackgroundAiAdmission {
  if (options.obsStreamActive || options.obsRecordActive) {
    return {
      allowed: false,
      reason: 'Blocked: OBS livestream or recording is active. Generate and approve assets offline.',
    }
  }
  if (options.liveProgramActive) {
    return {
      allowed: false,
      reason: 'Blocked: /program AR renderer is active. Stop live camera capture before running AI jobs.',
    }
  }
  if (!options.adapter || options.adapter.vendor === 'software') {
    return {
      allowed: false,
      reason: 'Blocked: No hardware GPU detected (software rasterizer active).',
    }
  }
  if (
    options.telemetry &&
    (options.telemetry.vramPressure === 'elevated' || options.telemetry.vramPressure === 'critical')
  ) {
    return {
      allowed: false,
      reason: `Blocked: GPU VRAM pressure is ${options.telemetry.vramPressure}.`,
    }
  }
  if (
    options.adapter.vramTotalBytes !== null &&
    options.requiredVramBytes > options.adapter.vramTotalBytes
  ) {
    return {
      allowed: false,
      reason: `Blocked: Job requires ${(options.requiredVramBytes / 1024 ** 3).toFixed(1)} GiB VRAM, adapter has ${(options.adapter.vramTotalBytes / 1024 ** 3).toFixed(1)} GiB.`,
    }
  }
  return {
    allowed: true,
    reason: 'Offline workstation idle; background generation permitted.',
  }
}
