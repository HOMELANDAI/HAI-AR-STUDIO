<#
.SYNOPSIS
  HOMELANDAI HAI AR Studio — Phase A Windows 11 Workstation Hardware Inventory Script.

.DESCRIPTION
  Captures non-sensitive CPU, RAM, GPU, driver, and 64-bit dedicated VRAM specifications
  on the Windows 11 development/production workstation (supporting both NVIDIA and AMD GPUs)
  and writes `.cache/hardware-inventory.json` (gitignored) matching `WorkstationInventory`
  in `src/contracts/gpu-capabilities.ts`.

  Note: Win32_VideoController.AdapterRAM is a 32-bit uint32 capped at ~4 GiB on Windows.
  This script pairs `Get-CimInstance Win32_VideoController` with 64-bit registry
  `HardwareInformation.qwMemorySize` and optional `nvidia-smi` for accurate 8GB–24GB+ VRAM reporting.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\inventory-windows-hardware.ps1
#>

$ErrorActionPreference = 'Stop'

$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1 Name, NumberOfLogicalProcessors
$sys = Get-CimInstance Win32_ComputerSystem | Select-Object -First 1 TotalPhysicalMemory
$controllers = @(Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion, AdapterRAM, PNPDeviceID)

# Build 64-bit VRAM lookup from Windows Display Class registry keys
$qwVramByDesc = @{}
$displayClassPath = 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}'
if (Test-Path $displayClassPath) {
  Get-ChildItem $displayClassPath -ErrorAction SilentlyContinue | ForEach-Object {
    $props = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue
    if ($null -ne $props -and $null -ne $props.'DriverDesc' -and $null -ne $props.'HardwareInformation.qwMemorySize') {
      $qw = $props.'HardwareInformation.qwMemorySize'
      if ($qw -is [byte[]]) {
        $qw = [BitConverter]::ToInt64($qw, 0)
      }
      $qwVramByDesc[[string]$props.'DriverDesc'] = [int64]$qw
    }
  }
}

# Optional nvidia-smi check for exact MiB VRAM if an NVIDIA driver is installed
$nvidiaSmiVramBytes = $null
if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
  try {
    $smiOut = & nvidia-smi --query-gpu=memory.total --format=csv,noheader,nounits 2>$null | Select-Object -First 1
    if ($smiOut -match '^\s*(\d+)\s*$') {
      $nvidiaSmiVramBytes = [int64]$Matches[1] * 1024L * 1024L
    }
  } catch {
    $nvidiaSmiVramBytes = $null
  }
}

$gpus = @()
$idx = 0
foreach ($vc in $controllers) {
  $name = [string]$vc.Name
  $lower = $name.ToLowerInvariant()
  $vendor = 'unknown'
  $encoder = 'x264-cpu'
  $backends = @('wasm-simd', 'cpu')

  if ($lower -match 'nvidia|geforce|rtx|quadro') {
    $vendor = 'nvidia'
    $encoder = 'nvenc'
    $backends = @('cuda-tensorrt', 'directml', 'wasm-simd', 'cpu')
  } elseif ($lower -match 'amd|radeon|advanced micro devices') {
    $vendor = 'amd'
    $encoder = 'amf'
    $backends = @('directml', 'wasm-simd', 'cpu')
  } elseif ($lower -match 'intel|arc|iris|uhd') {
    $vendor = 'intel'
    $encoder = 'qsv'
    $backends = @('directml', 'wasm-simd', 'cpu')
  } elseif ($lower -match 'basic render|software') {
    $vendor = 'software'
  }

  $vramBytes = $null
  if ($qwVramByDesc.ContainsKey($name)) {
    $vramBytes = $qwVramByDesc[$name]
  } elseif ($vendor -eq 'nvidia' -and $null -ne $nvidiaSmiVramBytes) {
    $vramBytes = $nvidiaSmiVramBytes
  } elseif ($null -ne $vc.AdapterRAM -and [int64]$vc.AdapterRAM -gt 0) {
    $vramBytes = [int64]$vc.AdapterRAM
  }

  $gpus += [ordered]@{
    index                 = $idx
    name                  = $name
    vendor                = $vendor
    driverVersion         = [string]$vc.DriverVersion
    vramTotalBytes        = $vramBytes
    recommendedObsEncoder = $encoder
    supportedBackends     = $backends
  }
  $idx++
}

$inventory = [ordered]@{
  schemaId       = 'hai-workstation-inventory-v1'
  capturedAtIso  = (Get-Date).ToUniversalTime().ToString('o')
  platform       = 'windows-11'
  cpuName        = [string]$cpu.Name
  logicalCores   = [int]$cpu.NumberOfLogicalProcessors
  totalRamBytes  = [int64]$sys.TotalPhysicalMemory
  gpus           = $gpus
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$cacheDir = Join-Path $repoRoot '.cache'
if (-not (Test-Path $cacheDir)) {
  New-Item -ItemType Directory -Path $cacheDir | Out-Null
}
$outPath = Join-Path $cacheDir 'hardware-inventory.json'
$json = $inventory | ConvertTo-Json -Depth 6
Set-Content -Path $outPath -Value $json -Encoding UTF8

Write-Host "=== HAI AR Studio Windows 11 Hardware Inventory ===" -ForegroundColor Cyan
Write-Host $json
Write-Host "`nSaved to $outPath (importable in HAI AR Studio -> Production & Hardware tab; gitignored)." -ForegroundColor Green
