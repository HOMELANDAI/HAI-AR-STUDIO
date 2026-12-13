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
  - **Production Readback & Producer QR Primitives (`ADR-004`, `ADR-009`):** Independent `obs-websocket` v5 stream/record state machine (`obsOutputState.ts`), loopback Origin/Host/role/token admission (`services/producer-bridge/admission.mjs`), and Ed25519 `HAI-EFFECT-QR-v1` single-use nonce signature verification (`services/producer-bridge/effectQr.mjs` & browser `contractVerifier.ts`).
  - **Azure Kinect DK Native C++17 Subsystem (`native/camera-host/`):** Portable `capture_contract.hpp` (`14/14` C++17 checks covering stride-safe `DEPTH16` millimeter decoding, `0 mm` invalid depth, `diag(0.001, -0.001, -0.001)` optical-to-HAI meter conversion, and dual-clock skew) plus RAII `src/probe.cpp` (`-DHAI_WITH_KINECT=ON` against `k4a 1.4.2`).

### Unresolved items & Windows 11 hardware verification gates (NOT claimed certified)
- **Approved owner GLB assets (`Gate G4`):** No private/proprietary HOMELANDAI Glowhouse `.glb` files are committed to this public repository; import owner-approved meter-scale `.glb` derivatives locally on the workstation and verify fit across three consenting performers.
- **Physical Windows 11 camera, Insta360 X4, & OBS 33.0.3 soak (`Gates G1–G3, G5–G6, G11`):** Run `npm run setup:vision` on the Windows 11 workstation and execute the 30-minute OBS `33.0.3` (CEF `150`) simultaneous stream + local MKV record qualification with standard webcam and **Insta360 X4** (`16:9` single-lens and `2880×1440` `2:1` Virtual-PTZ).
- **Live loopback Producer Bridge daemon & durable nonce store (`Gates G7–G8`):** `services/producer-bridge/` provides verified admission and Ed25519 QR primitives, not a listening daemon connected to OBS or a restart-persistent transactional SQLite/file nonce store.
- **Azure Kinect DK Windows 11 hardware & SDK build (`Gate G10`):** Compile `hai-camera-host` with `-DHAI_WITH_KINECT=ON` against installed Windows x64 Azure Kinect Sensor SDK `1.4.2`, pass `k4aviewer.exe` and `--frames 1000 --dump-calibration` on direct USB3 + barrel power, and qualify `Body Tracking SDK 1.1.2` + ChArUco `^X4 T_Kinect` extrinsic registration separately.

---

## Quick start

1. Install **Node.js 22.16+** and **Git**.
2. Install exact locked dependencies:
   ```bash
   npm ci
   ```
3. Prepare pinned local MediaPipe `0.10.21` WASM and `face_landmarker.task` (required before face tracking on `/program`, gitignored under `public/vision/`):
   ```bash
   npm run setup:vision
   ```
4. Start the local studio server (`127.0.0.1` only):
   ```bash
   npm run dev
   ```
   - Open `http://127.0.0.1:5173/` for the **Studio Production & Calibration Workspace**.
   - Open `http://127.0.0.1:5173/program` (in browser or OBS Browser Source, never simultaneously in two camera-capturing tabs) for the **Opaque Program Renderer**.
5. Run all automated quality gates:
   ```bash
   npm run check
   npm run build
   ```
6. Optional portable C++17 native camera contract tests (CMake 3.20+):
   ```bash
   cmake -S native/camera-host -B build/camera-host -DHAI_WITH_KINECT=OFF
   cmake --build build/camera-host
   ctest --test-dir build/camera-host --output-on-failure
   ```

---

## Key documentation

- [Engineering Rules (`AGENTS.md`)](AGENTS.md)
- [Master Build Specification (`docs/MASTER_BUILD_SPEC.md`)](docs/MASTER_BUILD_SPEC.md)
- [Architecture & ADR Log (`docs/ARCHITECTURE.md`)](docs/ARCHITECTURE.md)
- [Codex Master Build Handoff (`docs/codex/BUILD_HANDOFF.md`)](docs/codex/BUILD_HANDOFF.md)
- [M1 Program Preflight & Release Gates (`docs/acceptance/PROGRAM_PREFLIGHT.md`)](docs/acceptance/PROGRAM_PREFLIGHT.md)
- [Azure Kinect DK & Insta360 X4 Hardware Architecture (`docs/hardware/AZURE_KINECT_AND_INSTA360_X4.md`)](docs/hardware/AZURE_KINECT_AND_INSTA360_X4.md)
- [Knowledge Reference Shelf (`docs/knowledge/README.md`)](docs/knowledge/README.md)
