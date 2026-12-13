export type EvidenceLevel =
  | 'working-local-runtime'
  | 'typecheck-build-tested'
  | 'source-stated'
  | 'planned-hardware-pending'

export type KnowledgeTrackId = 'all' | 'obs' | 'tracking' | 'mediapipe' | 'kinect' | 'assets' | 'security'

export type KnowledgeEntry = Readonly<{
  id: string
  track: Exclude<KnowledgeTrackId, 'all'>
  code: string
  title: string
  evidence: EvidenceLevel
  summary: string
  artifacts: readonly string[]
}>

export const EVIDENCE_LABELS: Readonly<Record<EvidenceLevel, string>> = {
  'working-local-runtime': 'Working Local Runtime',
  'typecheck-build-tested': 'Typecheck & Unit Tested',
  'source-stated': 'Source-Stated Spec',
  'planned-hardware-pending': 'Hardware Qualification Pending',
}

export const KNOWLEDGE_ENTRIES: readonly KnowledgeEntry[] = Object.freeze([
  {
    id: 'kb-obs-opaque',
    track: 'obs',
    code: 'TRACK A · ADR-007',
    title: 'Single Opaque WebGL Composite for OBS 33.0.3 (CEF 150)',
    evidence: 'typecheck-build-tested',
    summary:
      'Dedicated /program route owns camera capture, draws the RGB snapshot plate and matching 3D pose in one opaque sRGB WebGL frame, and eliminates inter-process alpha drift. Opaque Window Capture is fallback #1; Spout2 1.15.0 is reserved only if a native renderer is justified.',
    artifacts: ['src/features/program/ProgramRuntime.ts', 'docs/acceptance/PROGRAM_PREFLIGHT.md'],
  },
  {
    id: 'kb-obs-readback',
    track: 'obs',
    code: 'TRACK A · ADR-004 / ADR-009',
    title: 'Independent Stream & Record Observed Readback State Machine',
    evidence: 'working-local-runtime',
    summary:
      'Stream and record use independent obs-websocket v5 StartStream/StartRecord lifecycles with connection epoch and event-revision guards. An output promotes to active only after monotonic byte and duration progress; stalls or disconnects fail closed to stalled/unknown.',
    artifacts: ['src/features/production/obsOutputState.ts', 'tests/review-contracts.node.mjs'],
  },
  {
    id: 'kb-pose-smoothing',
    track: 'tracking',
    code: 'TRACK B · ADR-010 / G6',
    title: 'One-Euro Translation + Velocity-Adaptive Quaternion SLERP',
    evidence: 'working-local-runtime',
    summary:
      'Toggleable raw vs. 1-Euro SE(3) pose filter attenuates stationary micro-jitter in meters while ramping cutoff frequency and SLERP alpha during rapid head turns. Automatically resets after >250 ms dropouts so stale poses never drag across frames.',
    artifacts: ['src/features/tracking/poseFilter.ts', 'src/features/tracking/poseFilter.test.ts'],
  },
  {
    id: 'kb-head-occluder',
    track: 'tracking',
    code: 'TRACK B & E · G4',
    title: 'Canonical & Embedded GLB Depth-Only Head Occluders',
    evidence: 'working-local-runtime',
    summary:
      'Renders an invisible depth-writing canonical head volume (colorWrite=false, depthWrite=true, renderOrder=-1) or automatically converts embedded *occluder* meshes inside imported GLBs so rear collar and ear-pod geometry clip realistically behind the performer head.',
    artifacts: ['src/features/vault/glbRuntimeLoader.ts', 'src/features/program/ProgramRuntime.ts'],
  },
  {
    id: 'kb-mediapipe-01021',
    track: 'mediapipe',
    code: 'TRACK C · ADR-008 / SC-02',
    title: 'Pinned MediaPipe 0.10.21 Column-Major Matrix & 63° Virtual Camera',
    evidence: 'working-local-runtime',
    summary:
      'MediaPipe 0.10.21 FaceGeometry outputs column-major 4x4 transforms in canonical centimeters under a 63° vertical FOV virtual camera. canonicalPoseMeters validates rigid orthogonality (det=+1), rejects reflected/transposed/behind-camera matrices, and conjugates translation to meters (×0.01) without scaling mesh vertices ×100.',
    artifacts: ['src/features/tracking/canonicalPose.ts', 'scripts/setup-vision.mjs'],
  },
  {
    id: 'kb-frame-coherence',
    track: 'mediapipe',
    code: 'MA-02 / MA-03 · G3',
    title: 'Bounded Snapshot Ownership & Generation/Sequence Frame Coherence',
    evidence: 'working-local-runtime',
    summary:
      'Captures into one owned 2D snapshot canvas per tick for synchronous inference and GPU plate upload. usableResult rejects mismatched session generation, sequence number, frame dimensions, future clocks, or samples older than 250 ms.',
    artifacts: ['src/features/camera/frameCoherence.ts', 'src/features/camera/BrowserRgbProvider.ts'],
  },
  {
    id: 'kb-insta360-x4',
    track: 'kinect',
    code: 'TRACK D2 · ADR-011 / G11',
    title: 'Insta360 X4 USB Webcam Mode & 2880×1440 (2:1) Virtual-PTZ Rectifier',
    evidence: 'working-local-runtime',
    summary:
      'Insta360 X4 (dual 1/2" CMOS, f/1.9, fw v1.2.21+) exposes USB UVC Webcam Mode: standard 16:9 single-lens streams and 2880×1440@30fps Panoramic 2:1 stitched equirectangular output (no HDMI switcher out). EquirectVirtualPtz rectifies 2:1 panoramic frames into distortion-free 63° VFOV pinhole views with arrow-key pan/tilt before MediaPipe inference.',
    artifacts: ['src/features/camera/equirectRectifier.ts', 'docs/hardware/AZURE_KINECT_AND_INSTA360_X4.md'],
  },
  {
    id: 'kb-kinect-contract',
    track: 'kinect',
    code: 'TRACK D · SC-02 / SC-04 / G10',
    title: 'Azure Kinect DK Native C++17 Probe (1.4.2) & Dual-Camera Registration',
    evidence: 'planned-hardware-pending',
    summary:
      'Portable capture_contract (14/14 C++ checks) + RAII src/probe.cpp acquire synchronized 720p BGRA32 + 640×576 NFOV_UNBINNED DEPTH16 (0 mm = invalid, diag(0.001,-0.001,-0.001) optical-to-HAI meters). BrowserRgbProvider warns against opening Kinect 4K UVC in browser while native K4A owns the sensor; Kinect-to-X4 alignment uses shared ChArUco extrinsics.',
    artifacts: ['native/camera-host/src/probe.cpp', 'native/camera-host/src/capture_contract.hpp', 'docs/hardware/AZURE_KINECT_AND_INSTA360_X4.md'],
  },
  {
    id: 'kb-asset-vault',
    track: 'assets',
    code: 'TRACK E · ADR-003 / ADR-011 / MA-08',
    title: 'SHA-256 IndexedDB GLB Vault, Runtime GLTFLoader & Immutable Revisions',
    evidence: 'working-local-runtime',
    summary:
      'Local .glb files are validated offline, stored by SHA-256 in IndexedDB, verified before GLTFLoader.parse, and rendered in both Studio and /program with deterministic GPU disposal. Clearly distinguishes procedural schematics from locally validated GLBs until owner 3-performer Gate G4 sign-off.',
    artifacts: ['src/features/vault/localGlbStore.ts', 'src/features/vault/glbRuntimeLoader.ts', 'src/domain/revisions.ts'],
  },
  {
    id: 'kb-body-retargeter',
    track: 'tracking',
    code: 'SK-021 · R-D2 / ADR-012',
    title: 'Explicit 33-MediaPipe vs. 32-Kinect Semantic Body Retargeter',
    evidence: 'working-local-runtime',
    summary:
      'Separates 33 MediaPipe hip-centered worldLandmarks (hai-hip-centered-meters, no native bone twist) from 32 Azure Kinect Body Tracking 1.1.2 joints (hai-kinect-depth-camera-meters with B = diag(1,-1,-1) conjugated quaternions and MEDIUM confidence gating). Never equates joint indices or claims hip-centered pose is metric camera position.',
    artifacts: ['src/features/tracking/bodyRetargeter.ts', 'src/features/tracking/bodyRetargeter.test.ts'],
  },
  {
    id: 'kb-security-qr',
    track: 'security',
    code: 'TRACK F · ADR-009 / ADR-012 / G7–G9',
    title: 'Loopback OBS v5 Producer Bridge, Durable Nonce Store & Ed25519 QR',
    evidence: 'working-local-runtime',
    summary:
      'server.mjs binds strictly to 127.0.0.1, enforces Origin/Host + 43-char role bearer tokens, authenticates to obs-websocket v5 via salted SHA-256 (obsV5Client.mjs), and persists approved revisions + single-use (aud, jti) Ed25519 QR nonces across restarts via fsync + atomic rename (durableStore.mjs). OBS passwords never leave the server.',
    artifacts: ['services/producer-bridge/server.mjs', 'services/producer-bridge/obsV5Client.mjs', 'services/producer-bridge/durableStore.mjs'],
  },
  {
    id: 'kb-nvidia-amd-phase-a',
    track: 'assets',
    code: 'PHASE A–E · ADR-013 / M1C–M3N',
    title: 'Vendor-Neutral NVIDIA/AMD Telemetry, Audio2Face-3D Arbitrator & Kimodo SOMA v1.2 BVH Pipeline',
    evidence: 'working-local-runtime',
    summary:
      'Keeps core browser bundle vendor-SDK-free while providing WebGL NVENC/AMF probing, 64-bit Windows VRAM inventory import, portable C++17 NVML/DXGI & Audio2Face-3D contracts (2.5 GiB emotionExecutor cap + dropout decay), pinned offline Kimodo-SOMA-RP-v1.2 (somaskel77, TEXT_ENCODER_DEVICE=cpu <3 GiB VRAM, SMPL-X rejected) BVH-to-HAI retargeting, and Phase E single-authority channel profiles.',
    artifacts: ['src/contracts/gpu-capabilities.ts', 'src/features/motion-studio/bvhSomaRetargeter.ts', 'services/kimodo-worker/jobPolicy.mjs', 'docs/hardware/NVIDIA_AMD_INTEGRATION_ROADMAP.md'],
  },
])
