# HOMELANDAI AR Studio

Windows 11 browser-first AR performance production studio built with React 19, TypeScript, Vite, Three.js (`0.182`), MediaPipe Tasks Vision (`0.10.21`), an independent C++17 **Azure Kinect DK** native host (`Sensor SDK 1.4.2`), **Insta360 X4** USB UVC & `2:1` Virtual-PTZ camera support, and OBS Studio (`33.0.3` / CEF `150` target).

This repository is the **source of truth for executable code**. Research findings in `docs/knowledge/` and `docs/research/` inform implementation without adding mandatory commercial or mobile SDK dependencies.

---

## Current implementation status (M0 complete · M1 / M2 candidate integrated)

### Implemented and verified in automated tests & local runtime
- **Studio Production Workspace (`/`, Blue Carbon Fiber Gradient UI):**
  - **Asset Vault (`F-02`, `F-06`, `ADR-003`, `ADR-011`):** Six HOMELANDAI procedural helmet schematics (*HAI Verse Helmet*, *Frozen Verse*, *Neon Nomad*, *Beat Pharaoh*, *Crimson Gridiron*, *Arctic Lyric Visor*) clearly labeled as `PROCEDURAL SCHEMATIC`, plus an offline binary `.glb` structural/bounds inspector (`src/features/vault/glbInspector.ts`), content-addressed IndexedDB `.glb` vault (`src/features/vault/localGlbStore.ts`), and SHA-256-verified Three.js `GLTFLoader` runtime renderer (`src/features/vault/glbRuntimeLoader.ts`) with automatic `*occluder*` depth-only mesh conversion and deterministic GPU disposal.
  - **Immutable Published Revisions (`ADR-003`, `MA-08`):** Mutable Studio drafts remain isolated from SHA-256-pinned published revisions (`src/domain/revisions.ts`) synchronized live to `/program` via `BroadcastChannel`.
  - **Helmet & Spatial Fit (`SC-07`, `G4`, `G6`):** Offline 2D `CanvasTexture` lyric visor HUD cues (`VisorLabel.tsx`, zero CDN font requests), canonical head wireframe & HAI axis triad (`+X` right, `+Y` up, `-Z` forward, meters), depth-only canonical head ellipsoid occluder, metric attachment trims (`fitScale`, `offsetY`, `offsetZ`, `pitchDeg`), and toggleable `raw` vs. `1-Euro + Adaptive Quaternion SLERP` pose filtering (`src/features/tracking/poseFilter.ts`).
  - **Camera Systems — Standard UVC, Insta360 X4, & Azure Kinect Guard (`ADR-011`):** Explicit camera enumeration and hardware classification (`BrowserRgbProvider.ts`), `MA-05` warning against opening `Azure Kinect 4K Camera` via browser UVC when native K4A capture is intended, and `EquirectVirtualPtz` (`src/features/camera/equirectRectifier.ts`) rectifying Insta360 X4 `2880×1440` (`2:1`) Panoramic USB Webcam streams into distortion-free `1280×720` `63°` vertical-FOV pinhole frames prior to synchronous MediaPipe inference.
  - **Single-Owner Opaque Program Compositor (`/program`, `ADR-007`, `ADR-008`):** Owns camera capture, pairs each owned RGB snapshot with its exact generation/sequence-validated `4×4` column-major meter pose (`canonicalPose.ts`, `frameCoherence.ts`), hides all UI chrome once active for OBS Browser Source / Window Capture, degrades cleanly to camera-only on tracking loss, and renders a safe fallback panel when WebGL is unavailable (`RenderBoundary.tsx`, `webgl.ts`).
  - **Authenticated Loopback OBS v5 Producer Bridge & Durable QR Nonce Store (`ADR-004`, `ADR-009`, `ADR-012`):** Zero-dependency loopback server (`services/producer-bridge/server.mjs`, `npm run bridge`) bound strictly to `127.0.0.1`, salted SHA-256 `obs-websocket` v5 protocol client (`obsV5Client.mjs` supporting `StartStream`, `StopStream`, `GetStreamStatus`, `StartRecord`, `StopRecord`, `GetRecordStatus`, `SetCurrentProgramScene` with independent stream/record readback), crash-safe atomic disk store (`durableStore.mjs`) enforcing single-use `(aud, jti)` Ed25519 `HAI-EFFECT-QR-v1` nonces across restarts, and browser `ProducerBridgeClient.ts`.
  - **Explicit 33-MediaPipe vs. 32-Kinect Semantic Body Retargeter (`AGENTS.md` Rule 4, `R-D2`, `SK-021`):** `src/features/tracking/bodyRetargeter.ts` maps 33 MediaPipe hip-centered `worldLandmarks` into `hai-hip-centered-meters` and 32 Azure Kinect Body Tracking `1.1.2` millimeter/quaternion joints into `hai-kinect-depth-camera-meters` (`B = diag(1, -1, -1)` conjugation) without index equivalence.
  - **Azure Kinect DK Native C++17 Subsystem (`native/camera-host/`):** Portable `capture_contract.hpp` (`14/14` C++17 checks covering stride-safe `DEPTH16` millimeter decoding, `0 mm` invalid depth, `diag(0.001, -0.001, -0.001)` optical-to-HAI meter conversion, and dual-clock skew) plus RAII `src/probe.cpp` (`-DHAI_WITH_KINECT=ON` against `k4a 1.4.2`).
  - **NVIDIA & AMD Hardware-Independent Phase A Foundation (`ADR-013`):** Live browser WebGL GPU vendor/encoder probing (`NVENC` / `AMF` / `QSV` / `x264-cpu` without leaking WebGL contexts), 64-bit Windows 11 PowerShell hardware inventory script (`scripts/inventory-windows-hardware.ps1`) + Studio JSON import, ARKit-52 `.glb` morph-target readiness inspection (`src/features/assets/assetManifest.ts`), Phase E single-authority channel ownership & Audio2Face-3D dropout decay (`src/features/character-animation/facialChannelArbitrator.ts`), offline `Kimodo-SOMA-RP-v1.2` (`somaskel77`) `.bvh` → HAI semantic rig retargeter (`src/features/motion-studio/bvhSomaRetargeter.ts`), isolated worker admission policy (`services/kimodo-worker/jobPolicy.mjs`), and portable C++17 `native/gpu-monitor` (`12/12` checks) & `native/audio2face-host` (`9/9` checks) contract suites.

### Unresolved items & Windows 11 hardware verification gates (NOT claimed certified)
- **Approved owner GLB assets (`Gate G4`):** No private/proprietary HOMELANDAI Glowhouse `.glb` files are committed to this public repository; import owner-approved meter-scale `.glb` derivatives locally on the workstation and verify fit across three consenting performers.
- **Physical Windows 11 camera, Insta360 X4, & OBS 33.0.3 NVENC/AMF soak (`Gates G1–G3, G5–G6, G11, Phase B M1C`):** Run `scripts/inventory-windows-hardware.ps1` and `npm run setup:vision` on the Windows 11 workstation, then execute the 30-minute OBS `33.0.3` (CEF `150`, `NVENC` on NVIDIA or `AMF` on AMD) simultaneous stream + local MKV record qualification with standard webcam and **Insta360 X4** (`16:9` single-lens and `2880×1440` `2:1` Virtual-PTZ).
- **Live OBS 33.0.3 Firewall & Saved-File Soak (`Gates G7–G8`):** `services/producer-bridge/server.mjs` is E2E-verified against a loopback RFC 6455 `obs-websocket` v5 server; verify Windows Firewall inbound rules on OBS port `4455` (IPv4 & IPv6) and verify simultaneous live ingest + local saved MKV playback on the Windows 11 workstation.
- **Azure Kinect DK (`Gate G10`) & Optional Native AI Services (`Phases C–D / M2N–M3N`):** Compile `hai-camera-host` (`-DHAI_WITH_KINECT=ON` against `k4a 1.4.2`) and qualify `Body Tracking SDK 1.1.2` on Windows 11. Keep NVIDIA `Audio2Face-3D-SDK` (`native/audio2face-host`) and `Kimodo-SOMA-RP-v1.2` (`services/kimodo-worker`) in isolated native/Python environments subject to license verification and VRAM soak tests.

---

## Quick start

1. Install **Node.js 22.16+** and **Git**.
2. Install exact locked dependencies:
   ```bash
   npm ci
   ```
3. Prepare pinned local MediaPipe `0.10.21` WASM + `face_landmarker.task` (gitignored under `public/vision/`) and capture the local workstation hardware inventory (`.cache/hardware-inventory.json`):
   ```bash
   npm run setup:vision
   npm run inventory
   ```
4. Start the local studio server (`127.0.0.1` only) and optional loopback OBS Producer Bridge:
   ```bash
   npm run dev
   # In a separate local terminal when controlling OBS 28+/33.0.3 over loopback:
   OBS_WEBSOCKET_PASSWORD="<your-local-obs-password>" npm run bridge
   ```
   - Open `http://127.0.0.1:5173/` for the **Studio Production & Calibration Workspace**.
   - Open `http://127.0.0.1:5173/program` (in browser or OBS Browser Source, never simultaneously in two camera-capturing tabs) for the **Opaque Program Renderer**.
5. Run all automated quality gates:
   ```bash
   npm run check
   npm run build
   ```
6. Portable C++17 native contract tests (`camera-host`, `gpu-monitor`, `audio2face-host`, CMake 3.20+):
   ```bash
   cmake -S native/camera-host -B build/camera-host -DHAI_WITH_KINECT=OFF && cmake --build build/camera-host && ctest --test-dir build/camera-host --output-on-failure
   cmake -S native/gpu-monitor -B build/gpu-monitor -DHAI_WITH_NVML=OFF -DHAI_WITH_DXGI=OFF && cmake --build build/gpu-monitor && ctest --test-dir build/gpu-monitor --output-on-failure
   cmake -S native/audio2face-host -B build/audio2face-host -DHAI_WITH_AUDIO2FACE=OFF && cmake --build build/audio2face-host && ctest --test-dir build/audio2face-host --output-on-failure
   ```

---

## Key documentation

- [Engineering Rules (`AGENTS.md`)](AGENTS.md)
- [Master Build Specification (`docs/MASTER_BUILD_SPEC.md`)](docs/MASTER_BUILD_SPEC.md)
- [Architecture & ADR Log (`docs/ARCHITECTURE.md`)](docs/ARCHITECTURE.md)
- [Codex Master Build Handoff (`docs/codex/BUILD_HANDOFF.md`)](docs/codex/BUILD_HANDOFF.md)
- [M1 Program Preflight & Release Gates (`docs/acceptance/PROGRAM_PREFLIGHT.md`)](docs/acceptance/PROGRAM_PREFLIGHT.md)
- [Azure Kinect DK & Insta360 X4 Hardware Architecture (`docs/hardware/AZURE_KINECT_AND_INSTA360_X4.md`)](docs/hardware/AZURE_KINECT_AND_INSTA360_X4.md)
- [NVIDIA & AMD Integration Roadmap (`docs/hardware/NVIDIA_AMD_INTEGRATION_ROADMAP.md`)](docs/hardware/NVIDIA_AMD_INTEGRATION_ROADMAP.md)
- [Knowledge Reference Shelf (`docs/knowledge/README.md`)](docs/knowledge/README.md)
