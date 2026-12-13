# Architecture and ADR Log

## Intended module graph
```text
React Producer UI
    |-- Asset Vault / revisioned presets
    |-- Camera / TrackingProvider (MediaPipe; optional Kinect bridge)
    |-- Three.js Scene + GLB renderer
    |-- ShowController -> authenticated localhost ProducerBridge -> OBS WebSocket
    |-- QR scanner -> authorization -> published preset ID only
    |-- Metrics / error handling / fallback
```

## ADR-001 (accepted): browser-first + native adapters
React/Three.js runs on Windows 11; hardware APIs unavailable in the browser are accessed via narrowly scoped local native services. Benefits: development portability, separable Kinect acceptance, no lock-in.

## ADR-002 (accepted): tracking-independent effects
Each renderer effect consumes a normalized, timestamped tracking result. Provider-specific face matrices, joint mappings, mirroring and calibration remain in adapters; never silently reinterpret coordinates.

## ADR-003 (accepted): separate draft and published preset
User editing must not mutate the show-active revision. Producer input can only reference allowed published identifiers and cannot execute code.

## ADR-004 (accepted): OBS is separate from preview
The preview is not evidence of OBS, livestream or recording. OBS state must come from the server bridge and readback/recorded file verification, including both outputs at once.

## ADR-005 (accepted): incremental optional integrations
No required NVIDIA, 8th Wall, WebXR, mobile ARCore or ViroReact dependency for the Windows application MVP. Add only after a comparative benchmark or a native mobile deliverable.

## ADR-006 (accepted): graphics prototype is not AR tracking
The M0 helmet is procedural Three.js geometry. It cannot be advertised as a Glowhouse 3D asset or a working webcam-tracked mask.

## Future decision points
- Persistent Asset Vault schema/storage choice and migration plan.
- Native bridge protocol, sampling and clock synchronization.
- Production capture compositing technique and OBS source strategy.
- Multi-person face/body tracking, calibration, quality thresholds.
- Runtime licensing, hardware constraints and deployment strategy.

## ADR-007 (proposed for acceptance): one opaque program renderer
A dedicated `/program` route owns webcam RGB capture and renders the exact owned camera snapshot and its matching face result into one WebGL output. The Studio route does not open a second camera. OBS Browser Source is the preferred candidate after CEF camera, graphics and sustained dual-output testing. Keep opaque Window Capture of the same route as fallback; consider Spout2 only after native-renderer justification. No automatic OBS upgrade or permission bypass. If tracking is lost, render camera only; on camera failure use a safe slate. External source stall detection is still required.

## ADR-008 (proposed for acceptance): explicit canonical geometry and frame identity
Pinned MediaPipe 0.10.21 task pose is column-major, canonical centimeters to estimated virtual camera centimeters; use meter-domain basis conversion and the source 63-degree vertical-FOV candidate. Preserve aspect and reject mismatched frame generation/sequence or stale result. This is not a calibrated physical depth pose. Additional filtering and worker/GPU selection require measured benchmarks; do not infer hand occlusion from binary person segmentation.

## ADR-009 (proposed for acceptance): observed production state and authenticated revision selection
Use obs-websocket v5 independent StartStream/StartRecord requests, events plus polled progress, unknown on disconnect or stale evidence. The program output and encoder activity are separate. Bridge listens loopback with validated Origin/Host, authenticated session and role; firewall OBS itself, since connecting to localhost is not binding it. Signed QR selects only an approved immutable revision; durable atomic nonce/revocation enforcement required. No OBS secrets in browsers. Admission/readback/QR helpers are testable primitives, not a running service.

See [outside review disposition](research/OUTSIDE_REVIEW_INTEGRATION_2026-12-04.md), [program preflight](acceptance/PROGRAM_PREFLIGHT.md), and [architecture & calibration addendum](knowledge/addendum-2026-12-03/README.md). These ADRs are candidate implementation decisions; no hardware acceptance or production certification is implied.

## ADR-010 (proposed for acceptance): unified timed contracts, pinned revisions, pose filter, and offline GLB inspection
- **Provider contracts (`MA-01`, `MA-02`, `MA-05`, `ADR-004`):** `src/contracts/providers.ts` defines capability states (`supported`, `available`, `enabled`, `valid`), `TimedSample<T>` provenance with explicit clock identity and session generation, and independent `stream` / `record` output views backed by `obsOutputState.ts` (replacing any conflated `'both'` state).
- **Published revision isolation (`ADR-003`, `MA-08`):** Mutable Studio drafts (`hai-studio.helmet-draft.v1`) remain isolated from immutable SHA-256-pinned published revisions (`src/domain/revisions.ts`). `/program` consumes only the active published revision and synchronizes non-biometric telemetry over `BroadcastChannel`.
- **Optional pose filter and canonical occluder (`ADR-008`, `G4`, `G6`):** `src/features/tracking/poseFilter.ts` provides a benchmark-toggleable `raw` vs. `one-euro` (One-Euro translation + velocity-adaptive quaternion SLERP) SE(3) filter that resets on tracking gaps, paired with a toggleable depth-only canonical head ellipsoid occluder.
- **Offline GLB structural inspection (`F-06`, `R-E1`):** `src/features/vault/glbInspector.ts` validates local `.glb` headers, chunk alignment, SHA-256 digest, meter-scale bounds, triangle estimates, and named anchor/occluder nodes offline in the browser without claiming production asset approval.

## ADR-011 (proposed for acceptance): offline SHA-256 GLB runtime vault and dual-camera Azure Kinect DK + Insta360 X4 pipeline
- **Content-addressed local GLB runtime (`F-02`, `F-06`, `MA-04`, `MA-08`):** Validated `.glb` files imported into the Studio are stored offline in IndexedDB by SHA-256 (`src/features/vault/localGlbStore.ts`), re-verified by SHA-256 prior to `GLTFLoader.parse` (`src/features/vault/glbRuntimeLoader.ts`), automatically convert embedded `*occluder*` nodes into depth-only meshes (`colorWrite = false`, `renderOrder = -1`), and dispose GPU geometries/materials/textures deterministically on switch. UI labels distinguish `PROCEDURAL SCHEMATIC` from `LOCAL VALIDATED GLB` (`ADR-006`).
- **Insta360 X4 USB Webcam & `2:1` Virtual-PTZ rectification (`SC-03`):** `BrowserRgbProvider` classifies `Insta360 X4`, `Azure Kinect` UVC (emitting an `MA-05` native-K4A contention warning), and standard UVC inputs, and exposes `1280×720`, `1920×1080`, and `2880×1440` (`2:1` Panoramic) profiles. When a `2:1` equirectangular frame arrives, `EquirectVirtualPtz` (`src/features/camera/equirectRectifier.ts`) rectifies a distortion-free `1280×720` pinhole plate at exact `63°` vertical FOV *before* MediaPipe inference and Three.js compositing.
- **Azure Kinect DK native C++17 probe (`SC-02`, `SC-04`, `G10`):** `native/camera-host/src/probe.cpp` implements the finite RAII `k4a 1.4.2` synchronized `720p BGRA32` + `640×576 NFOV_UNBINNED DEPTH16` probe behind `-DHAI_WITH_KINECT=ON`, completely independent of the browser bundle. See [dual-camera specification](hardware/AZURE_KINECT_AND_INSTA360_X4.md).

## ADR-012 (proposed for acceptance): zero-dependency loopback obs-websocket v5 Producer Bridge, durable QR nonce store, and 33-vs-32 semantic body retargeter
- **Loopback Producer Bridge & durable nonce store (`ADR-004`, `ADR-009`, `R-F1`, `R-F2`, `G7–G8`):** `services/producer-bridge/server.mjs` binds exclusively to `127.0.0.1`, enforces `Origin`/`Host` + constant-time 43-char role bearer tokens (`admission.mjs`), persists approved revisions and single-use `(aud, jti)` QR nonces across restarts via atomic `fsync` + `rename` (`durableStore.mjs`), and drives `obs-websocket` v5 (`StartStream`, `StopStream`, `GetStreamStatus`, `StartRecord`, `StopRecord`, `GetRecordStatus`, `SetCurrentProgramScene`) via salted SHA-256 challenge-response (`obsV5Client.mjs`) using Node 22 built-ins without exposing OBS credentials to the browser (`ProducerBridgeClient.ts`).
- **Explicit 33-MediaPipe vs. 32-Kinect semantic body retargeter (`AGENTS.md` Rule 4, `R-D2`, `SK-021`):** `src/features/tracking/bodyRetargeter.ts` maps 33 MediaPipe hip-centered `worldLandmarks` into `hai-hip-centered-meters` and 32 Azure Kinect Body Tracking `1.1.2` joints (`mm` + `wxyz` quaternions) into `hai-kinect-depth-camera-meters` (`B = diag(1, -1, -1)` conjugation) without index equivalence or faking metric camera position.

## ADR-013 (proposed for acceptance): vendor-neutral NVIDIA & AMD GPU telemetry, isolated Audio2Face-3D & Kimodo SOMA v1.2 pipelines, and Phase E channel authority
- **Zero vendor SDKs in core browser bundle (`ADR-001`, `ADR-005`):** NVIDIA is preferred for CUDA/TensorRT generative inference and `NVENC`, while AMD is first-class supported for WebGL rendering, OBS `AMF` encoding, Windows `DXGI` VRAM telemetry, and `DirectML`/`CPU` fallbacks. No CUDA, TensorRT, PyTorch, or AMF package is added to `package.json`.
- **64-bit VRAM inventory & live-broadcast exclusion (`native/gpu-monitor`, `src/contracts/gpu-capabilities.ts`, `scripts/inventory-windows-hardware.ps1`):** Browser WebGL probing (`gpuProbe.ts`) reports `vramTotalBytes: null` honestly unless a 64-bit workstation inventory JSON (`HardwareInformation.qwMemorySize` / `nvidia-smi`, avoiding `Win32_VideoController.AdapterRAM` 4 GiB `uint32` wraparound) or native `NVML`/`DXGI` snapshot is loaded. Background generative AI jobs are strictly blocked whenever OBS stream, OBS record, or `/program` is active.
- **Process-isolated Audio2Face-3D & offline Kimodo `v1.2` (`native/audio2face-host`, `services/kimodo-worker`, `src/features/motion-studio/bvhSomaRetargeter.ts`):** `native/audio2face-host` enforces a `2.5 GiB` `emotionExecutor` VRAM cap and 52-blendshape clamping, paired with smooth browser dropout decay (`facialChannelArbitrator.ts`). `services/kimodo-worker` pins `Kimodo-SOMA-RP-v1.2` (`somaskel77`, `TEXT_ENCODER_DEVICE=cpu` `< 3 GiB` VRAM), rejects non-commercial `SMPL-X` and `v1.1`, and requires offline `.bvh` SOMA-to-HAI retargeting + SHA-256 producer approval (`assetManifest.ts`) prior to broadcast under explicit `ChannelOwnershipProfile` rules (`MA-06`). See [NVIDIA & AMD roadmap](hardware/NVIDIA_AMD_INTEGRATION_ROADMAP.md).
