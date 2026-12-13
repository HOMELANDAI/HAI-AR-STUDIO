import { describe, expect, it } from 'vitest'
import {
  classifyVramPressure,
  evaluateBackgroundAiAdmission,
} from '../../contracts/gpu-capabilities'
import { parseWorkstationInventoryJson, probeBrowserGpuAdapter } from './gpuProbe'

describe('probeBrowserGpuAdapter', () => {
  it('detects NVIDIA RTX adapters, recommends NVENC, leaves VRAM null, and releases context', () => {
    let lost = false
    const adapter = probeBrowserGpuAdapter(() => ({
      getExtension(name: string) {
        if (name === 'WEBGL_debug_renderer_info') return {}
        if (name === 'WEBGL_lose_context') return { loseContext: () => { lost = true } }
        return null
      },
      getParameter(pname: number) {
        if (pname === 0x9245) return 'Google Inc. (NVIDIA)'
        if (pname === 0x9246) return 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4080 Direct3D11 vs_5_0 ps_5_0)'
        return null
      },
    }))

    expect(lost).toBe(true)
    expect(adapter).not.toBeNull()
    expect(adapter?.vendor).toBe('nvidia')
    expect(adapter?.recommendedObsEncoder).toBe('nvenc')
    expect(adapter?.vramTotalBytes).toBeNull()
    expect(adapter?.supportedBackends).toContain('cuda-tensorrt')
  })

  it('detects AMD Radeon adapters and recommends OBS AMF + DirectML', () => {
    const adapter = probeBrowserGpuAdapter(() => ({
      getExtension(name: string) {
        if (name === 'WEBGL_debug_renderer_info') return {}
        return null
      },
      getParameter(pname: number) {
        if (pname === 0x9245) return 'Google Inc. (AMD)'
        if (pname === 0x9246) return 'ANGLE (AMD, AMD Radeon RX 7900 XTX Direct3D11)'
        return null
      },
    }))

    expect(adapter?.vendor).toBe('amd')
    expect(adapter?.recommendedObsEncoder).toBe('amf')
    expect(adapter?.supportedBackends).toContain('directml')
    expect(adapter?.supportedBackends).not.toContain('cuda-tensorrt')
  })

  it('classifies SwiftShader / software rasterizers honestly and falls back to x264-cpu', () => {
    const adapter = probeBrowserGpuAdapter(() => ({
      getExtension: () => null,
      getParameter(pname: number) {
        if (pname === 0x1f01) return 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))'
        return null
      },
    }))

    expect(adapter?.vendor).toBe('software')
    expect(adapter?.recommendedObsEncoder).toBe('x264-cpu')
  })
})

describe('parseWorkstationInventoryJson & evaluateBackgroundAiAdmission', () => {
  it('parses 64-bit VRAM (>4 GiB) Windows 11 inventory without uint32 wraparound', () => {
    const sixteenGiB = 16 * 1024 ** 3
    const res = parseWorkstationInventoryJson(
      JSON.stringify({
        schemaId: 'hai-workstation-inventory-v1',
        capturedAtIso: '2026-12-13T12:00:00Z',
        platform: 'windows-11',
        cpuName: 'AMD Ryzen 9 7950X',
        logicalCores: 32,
        totalRamBytes: 64 * 1024 ** 3,
        gpus: [
          {
            index: 0,
            name: 'NVIDIA GeForce RTX 4080',
            driverVersion: '32.0.15.6636',
            vramTotalBytes: sixteenGiB,
          },
        ],
      }),
    )

    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.inventory.gpus[0].vramTotalBytes).toBe(sixteenGiB)
    expect(res.inventory.gpus[0].recommendedObsEncoder).toBe('nvenc')

    // Offline idle with 3 GiB Kimodo CPU-text-encoder job -> allowed
    const allowed = evaluateBackgroundAiAdmission({
      liveProgramActive: false,
      obsStreamActive: false,
      obsRecordActive: false,
      requiredVramBytes: 3 * 1024 ** 3,
      adapter: res.inventory.gpus[0],
      telemetry: {
        adapterIndex: 0,
        sampledAtMs: 1000,
        source: 'nvml',
        vramUsedBytes: 4 * 1024 ** 3,
        vramBudgetBytes: sixteenGiB,
        vramPressure: classifyVramPressure(4 * 1024 ** 3, sixteenGiB),
        gpuUtilizationPercent: 18,
        encoderUtilizationPercent: 0,
        temperatureCelsius: 52,
      },
    })
    expect(allowed.allowed).toBe(true)

    // Blocked immediately when OBS stream or record is active
    const blockedOnAir = evaluateBackgroundAiAdmission({
      liveProgramActive: false,
      obsStreamActive: true,
      obsRecordActive: false,
      requiredVramBytes: 3 * 1024 ** 3,
      adapter: res.inventory.gpus[0],
      telemetry: null,
    })
    expect(blockedOnAir.allowed).toBe(false)
    expect(blockedOnAir.reason).toContain('OBS livestream or recording is active')
  })

  it('rejects malformed or wrong-schema inventory payloads', () => {
    expect(parseWorkstationInventoryJson('{bad').ok).toBe(false)
    expect(parseWorkstationInventoryJson(JSON.stringify({ schemaId: 'wrong' })).ok).toBe(false)
  })
})
