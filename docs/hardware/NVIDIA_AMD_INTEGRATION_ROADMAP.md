# NVIDIA & AMD Hardware-Independent Integration Roadmap (`ADR-013`)

**Governing Principle:** *APPLICATION FIRST. NVIDIA CREATIVE INTELLIGENCE SECOND. PERFORMANCE OPTIMIZATION THROUGH MEASURED EVIDENCE.*

The core browser runtime (`React 19`, `TypeScript 5.9`, `Vite 8`, `Three.js 0.182`, `MediaPipe 0.10.21`) contains **zero mandatory NVIDIA or AMD SDK dependencies**. NVIDIA CUDA/TensorRT generative capabilities and AMD hardware acceleration run behind vendor-neutral TypeScript contracts (`src/contracts/gpu-capabilities.ts`, `src/contracts/animation.ts`) and isolated native/worker processes (`native/gpu-monitor`, `native/audio2face-host`, `services/kimodo-worker`).

---

## 1. Workstation Hardware Inventory (64-Bit VRAM Safe)

Run `scripts/inventory-windows-hardware.ps1` in PowerShell on the Windows 11 **Homeland AI -development** workstation:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\inventory-windows-hardware.ps1
```

- Executes `Get-CimInstance Win32_Processor`, `Win32_VideoController`, and `Win32_ComputerSystem`.
- Queries 64-bit Windows Display Class registry (`HardwareInformation.qwMemorySize`) and optional `nvidia-smi` so GPUs with `> 4 GiB` VRAM do **not** suffer the 32-bit `uint32` wraparound inherent to `Win32_VideoController.AdapterRAM`.
- Outputs `.cache/hardware-inventory.json` (`schemaId: "hai-workstation-inventory-v1"`), which can be imported directly in the Studio **Production & QR** tab (`parseWorkstationInventoryJson`).
- *Note on Cloud CI / Remote Dev VM:* Remote Linux CI/dev environments lack physical workstation GPUs (`SwiftShader` / `Intel Xeon` CPU-only); physical VRAM is reported as `null` (`Unprobed`) until an actual Windows 11 inventory or native `NVML`/`DXGI` snapshot is loaded.

---

## 2. Phase Sequence & Subsystem Boundaries

### Phase A — Prepared Now (Implemented & Unit-Tested)
- **GPU Capability & VRAM Telemetry (`src/contracts/gpu-capabilities.ts`, `src/features/production/gpuProbe.ts`, `native/gpu-monitor/`):**
  - Offscreen WebGL adapter probe (`probeBrowserGpuAdapter`) classifies `nvidia` (`NVENC`), `amd` (`AMF`), `intel` (`QSV`), or `software` (`x264-cpu`) and releases its probe context immediately via `WEBGL_lose_context`.
  - Portable C++17 `native/gpu-monitor` (`12/12` checks in `gpu_telemetry_contract_test.cpp`) defines 64-bit `NVML` (NVIDIA) and `DXGI 1.4 IDXGIAdapter3::QueryVideoMemoryInfo` (AMD/NVIDIA/Intel) VRAM pressure thresholds (`Nominal < 78%`, `Elevated >= 78%`, `Critical >= 90%`) and live-broadcast background-AI mutual exclusion.
- **Animation & Phase E Channel Ownership Contracts (`src/contracts/animation.ts`, `src/features/character-animation/facialChannelArbitrator.ts`):**
  - Standardized 52 ARKit blendshape schema (`ARKIT_52_BLENDSHAPES`) + 10 Audio2Face-3D `emotionExecutor` channels.
  - Explicit single-authority `ChannelOwnershipProfile` (`headRigidPose`, `facialMorphs`, `upperBody`, `lowerBodyAndRoot`) with smooth linear decay to neutral `0` on inference dropout (`resolveFacialMorphWeights`).
- **Asset Morph Readiness & Offline Kimodo SOMA Motion Pipeline (`src/features/assets/assetManifest.ts`, `src/features/motion-studio/bvhSomaRetargeter.ts`, `services/kimodo-worker/jobPolicy.mjs`):**
  - `inspectGlbMorphTargets` checks imported `.glb` digital characters for `>= 15` named ARKit morph targets (`jawOpen`, `mouthClose`, etc.).
  - `retargetSomaBvhToHai` parses offline `30 fps` `.bvh` files from NVIDIA Kimodo's 77-joint `somaskel77` hierarchy, maps them onto HAI's semantic rig (`SemanticJointName`), computes SHA-256 integrity digests, and gates broadcast eligibility on explicit producer approval.

### Phase B — `M1C`: NVIDIA `NVENC` & AMD `AMF` OBS Production Acceleration
- Configure OBS `33.0.3` hardware encoding according to detected workstation GPU:
  - **NVIDIA GeForce RTX**: `NVIDIA NVENC H.264 / HEVC / AV1`
  - **AMD Radeon RX**: `AMD HW H.264 (AVC) / HEVC / AV1` (`AMF`)
- Execute the 30-minute dual-output soak (`docs/acceptance/PROGRAM_PREFLIGHT.md` Gates `G7` & `G8`) verifying simultaneous live stream + local `.mkv` recording with monotonically increasing byte counters via `services/producer-bridge/server.mjs`.

### Phase C — `M2N`: NVIDIA Audio2Face-3D (`native/audio2face-host/`)
- Upstream repository: `https://github.com/NVIDIA/Audio2Face-3D-SDK`
- Runs in an isolated Windows x64 CUDA/TensorRT native host (`-DHAI_WITH_AUDIO2FACE=ON`), **never** linked into the browser bundle.
- Mitigates upstream `Audio2Face-3D-SDK` Issue #5 (`emotionExecutor` high VRAM usage) via `kDefaultMaxExecutorVramBytes = 2.5 GiB` admission enforcement (`a2f_frame_contract.hpp`).
- Qualification order:
  1. Verify NVIDIA SDK, TensorRT, and character model card licensing for commercial broadcast.
  2. Validate prerecorded `16 kHz / 24 kHz / 48 kHz` mono float32 PCM speech lip-sync against an ARKit-52 morph-ready `.glb` host.
  3. Enable live microphone inference only after dropout decay and GPU headroom pass sustained OBS `NVENC` co-execution.

### Phase D — `M3N`: NVIDIA Kimodo Offline Motion Studio (`services/kimodo-worker/`)
- Upstream repository: `https://github.com/nv-tlabs/kimodo`
- **Pinned Checkpoint**: **`Kimodo-SOMA-RP-v1.2`** (`somaskel77` 77-joint SOMA skeleton, `30 fps`, max `10.0s` / `300` frames per segment, Apache-2.0 code + NVIDIA Open Model License weights).
  - `v1.1` is explicitly rejected (upstream Oct 2026 BONES-SEED train/test split leak fix).
  - `Kimodo-SMPLX-*` is explicitly rejected (non-commercial SMPL-X license + no `.bvh` export in upstream Kimodo).
- **VRAM Footprint Control**: Set `TEXT_ENCODER_DEVICE=cpu` by default (`< 3.0 GiB` GPU VRAM vs `~17 GiB` when the LLM text encoder runs on CUDA).
- **Broadcast Isolation**: `evaluateKimodoJobRequest` refuses job submission whenever OBS streaming, OBS recording, or `/program` live capture is active.

### Phase E — Combined Hybrid Production & Future `M7` (`ARDY`)
- Combine `mediapipe-face-4x4` head pose + `audio2face-3d` speech blendshapes + producer-approved `Kimodo-SOMA-RP-v1.2` body clips under `DEFAULT_CHANNEL_PROFILES.m3n_hybrid_stage`.
- Keep **NVIDIA ARDY** (`https://github.com/nv-tlabs/ardy`, `27-joint` `ardy-core-rp` @ `20 fps`) deferred to **Phase M7** behind `MotionSkeletonKind = 'ardy-core-27'` until offline baked motion and live OBS reliability are hardware-certified.
