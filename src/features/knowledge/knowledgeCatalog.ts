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
      'Dedicated /program route owns webcam capture, draws the RGB snapshot plate and matching 3D pose in one opaque sRGB WebGL frame, and eliminates inter-process alpha drift. Opaque Window Capture is fallback #1; Spout2 1.15.0 is reserved only if a native renderer is justified.',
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
    title: 'Canonical Depth-Only Head Ellipsoid Occluder',
    evidence: 'working-local-runtime',
    summary:
      'Renders an invisible depth-writing canonical head volume (colorWrite=false, depthWrite=true, renderOrder=-1) before helmet meshes so rear collar and ear-pod geometry clip realistically behind the performer head. Binary person segmentation is never used to infer front/back hand depth.',
    artifacts: ['src/features/helmet/HelmetScene.tsx', 'src/features/program/ProgramRuntime.ts'],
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
    id: 'kb-kinect-contract',
    track: 'kinect',
    code: 'TRACK D · SC-02 / SC-04 / G10',
    title: 'Native Kinect Sensor 1.4.2 Contract & 32-vs-33 Skeleton Boundary',
    evidence: 'planned-hardware-pending',
    summary:
      'Portable C++17 capture_contract validates uint16 depth mm (0 = invalid), stride padding, separate color/depth device clocks, and optical-to-HAI basis diag(0.001, -0.001, -0.001). Azure Kinect DK is discontinued (Body Tracking 1.1.2 requires NVIDIA GPU); Orbbec Femto Bolt K4A Wrapper 2.0.12 is evaluated only if DK hardware fails qualification.',
    artifacts: ['native/camera-host/src/capture_contract.hpp', 'docs/knowledge/addendum-2026-12-03/SPATIAL_CALIBRATION_ALIGNMENT.md'],
  },
  {
    id: 'kb-asset-vault',
    track: 'assets',
    code: 'TRACK E · ADR-003 / MA-08',
    title: 'Immutable SHA-256 Revisions & Offline Binary GLB Inspector',
    evidence: 'working-local-runtime',
    summary:
      'Separates mutable Studio drafts from SHA-256-pinned published revisions synced to /program via BroadcastChannel. Local .glb inspector verifies glTF 2.0 binary magic, 4-byte chunk alignment, meter bounding spans (0.12–0.65 m), 60k-triangle hypothesis targets, KTX2/Meshopt extensions, and anchor/occluder nodes offline.',
    artifacts: ['src/domain/revisions.ts', 'src/features/vault/glbInspector.ts'],
  },
  {
    id: 'kb-security-qr',
    track: 'security',
    code: 'TRACK F · ADR-009 / MA-09 / G8–G9',
    title: 'Loopback Admission, Ed25519 Single-Use QR & Biometric Privacy',
    evidence: 'working-local-runtime',
    summary:
      'OBS WebSocket binds wildcard by default and requires Windows Firewall restriction + loopback authenticated bridge (Origin/Host + constant-time token + role allowlist). HAI-EFFECT-QR-v1 tokens use fixed Ed25519 JWS signatures, <=300s TTL, approved SHA-256 lookup, and single-use (aud, jti) nonces—never URLs. Face geometry remains transient in RAM with explicit performer consent.',
    artifacts: ['services/producer-bridge/admission.mjs', 'services/producer-bridge/effectQr.mjs', 'src/features/production/contractVerifier.ts'],
  },
])
