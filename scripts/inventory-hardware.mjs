// Cross-platform workstation hardware inventory runner (Phase A — ADR-013).
// - On Windows 11 (`win32`): delegates to `scripts/inventory-windows-hardware.ps1`
//   for 64-bit registry `HardwareInformation.qwMemorySize`, `Win32_VideoController`, and `nvidia-smi`.
// - On Linux / macOS (`linux-dev-vm`): probes real host CPU, RAM, `nvidia-smi`, and `lspci`
//   display adapters without fabricating physical GPU or VRAM metrics.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import os from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(__dirname, '..')
const outDir = join(repoRoot, '.cache')
const outPath = join(outDir, 'hardware-inventory.json')

if (process.platform === 'win32') {
  const psScript = join(__dirname, 'inventory-windows-hardware.ps1')
  const res = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psScript],
    { cwd: repoRoot, stdio: 'inherit' },
  )
  process.exit(res.status ?? 1)
}

function classifyAdapter(name) {
  const s = name.toLowerCase()
  if (s.includes('nvidia') || s.includes('geforce') || s.includes('rtx') || s.includes('quadro') || s.includes('tesla')) {
    return {
      vendor: 'nvidia',
      recommendedObsEncoder: 'nvenc',
      supportedBackends: ['cuda-tensorrt', 'directml', 'wasm-simd', 'cpu'],
    }
  }
  if (s.includes('amd') || s.includes('radeon') || s.includes('advanced micro devices')) {
    return {
      vendor: 'amd',
      recommendedObsEncoder: 'amf',
      supportedBackends: ['directml', 'rocm', 'wasm-simd', 'cpu'],
    }
  }
  if (s.includes('intel') || s.includes('arc') || s.includes('iris') || s.includes('uhd')) {
    return {
      vendor: 'intel',
      recommendedObsEncoder: 'qsv',
      supportedBackends: ['directml', 'wasm-simd', 'cpu'],
    }
  }
  return {
    vendor: 'software',
    recommendedObsEncoder: 'x264-cpu',
    supportedBackends: ['wasm-simd', 'cpu'],
  }
}

function probeLinuxGpus() {
  const gpus = []

  // 1. Try nvidia-smi first for exact 64-bit MiB dedicated VRAM and driver version
  try {
    const smi = execFileSync(
      'nvidia-smi',
      ['--query-gpu=name,driver_version,memory.total', '--format=csv,noheader,nounits'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 4000 },
    ).trim()
    if (smi) {
      const lines = smi.split(/\r?\n/).filter(Boolean)
      lines.forEach((line, index) => {
        const parts = line.split(',').map((p) => p.trim())
        const name = parts[0] || 'NVIDIA GPU'
        const driverVersion = parts[1] || null
        const memMib = Number(parts[2])
        const vramTotalBytes = Number.isFinite(memMib) && memMib > 0 ? Math.round(memMib * 1024 * 1024) : null
        const cls = classifyAdapter(name)
        gpus.push({
          index,
          name,
          vendor: cls.vendor,
          driverVersion,
          vramTotalBytes,
          recommendedObsEncoder: cls.recommendedObsEncoder,
          supportedBackends: cls.supportedBackends,
        })
      })
    }
  } catch {
    // nvidia-smi not installed or no NVIDIA kernel driver active
  }

  // 2. Fallback to lspci VGA / 3D / Display controller enumeration
  if (gpus.length === 0) {
    try {
      const lspci = execFileSync('lspci', [], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: 4000,
      })
      const displayLines = lspci
        .split(/\r?\n/)
        .filter((l) => /VGA compatible controller|3D controller|Display controller/i.test(l))
      displayLines.forEach((line, index) => {
        const desc = line.replace(/^[0-9a-fA-F:.]+\s+[^:]+:\s*/, '').trim()
        const cls = classifyAdapter(desc)
        gpus.push({
          index,
          name: desc,
          vendor: cls.vendor,
          driverVersion: null,
          vramTotalBytes: null,
          recommendedObsEncoder: cls.recommendedObsEncoder,
          supportedBackends: cls.supportedBackends,
        })
      })
    } catch {
      // lspci unavailable
    }
  }

  // 3. Honest headless VM / software rasterizer fallback (never fabricate a GPU)
  if (gpus.length === 0) {
    gpus.push({
      index: 0,
      name: 'Headless Linux VM / Software Rasterizer (No Physical GPU Attached)',
      vendor: 'software',
      driverVersion: null,
      vramTotalBytes: null,
      recommendedObsEncoder: 'x264-cpu',
      supportedBackends: ['wasm-simd', 'cpu'],
    })
  }

  return gpus
}

const cpus = os.cpus()
const inventory = {
  schemaId: 'hai-workstation-inventory-v1',
  capturedAtIso: new Date().toISOString(),
  platform: 'linux-dev-vm',
  cpuName: cpus[0]?.model?.trim() || null,
  logicalCores: cpus.length || null,
  totalRamBytes: os.totalmem(),
  gpus: probeLinuxGpus(),
}

await mkdir(outDir, { recursive: true })
const json = JSON.stringify(inventory, null, 2) + '\n'
await writeFile(outPath, json, 'utf8')

console.log('=== HAI AR Studio Hardware Inventory ===')
console.log(json.trimEnd())
console.log(`\nSaved to ${outPath} (gitignored; loadable in HAI AR Studio -> Production & QR tab).`)
