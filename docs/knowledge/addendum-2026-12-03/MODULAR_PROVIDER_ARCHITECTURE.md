# HAI AR Studio - Modular Real-Time Provider Architecture

Scope: ports/adapters for real-time capture, inference, calibration, rendering, asset/preset management, producer controls and diagnostics. Primary outcome: replace or degrade a provider without rewriting the effects or corrupting live production. Environment: Windows 11, React/TypeScript/Vite, Three.js, MediaPipe Tasks Vision, optional Kinect native bridge, OBS. Mobile/XR providers are separate runtimes. Versions must come from the actual lockfile and native SDK inventory. Not a vendor SDK specification.

## Canonical architecture

```text
CaptureProvider -> frame acquisition -> bounded inference queue -> TrackingProvider
          |                                  |                         |
          +---------- camera image ----------+                         v
                                              CalibrationService -> render snapshot
                                                                     |
Asset Vault -> published asset + tracking profile + preset ----------+
                                                                     v
Producer UI -> effect controller ------------------------------> Three.js composite
     |                                                               |
     +-> authenticated local ProducerBridge -> OBS control            +-> OBS capture
Metrics / Diagnostics observe each stage and provider transition.
```

### MA-01 | Capability negotiation (SK-002, SK-012, SK-023)
**SYNTHESIZED / proposed:** distinguish supported, available, enabled and currently valid capabilities. A provider name is not a capability. Probe camera access, model initialization, depth availability and reference-space support before activation. Capabilities include RGB, face pose, face landmarks, body landmarks, depth, depth confidence, camera intrinsics/extrinsics, world tracking, anchors, meshing, segmentation and hardware synchronization. Avoid implying a browser webcam exposes Kinect depth. Native SDKs are optional, not browser dependencies.

### MA-02 | Timed data contracts (SK-002, SK-007, SK-023)
**SYNTHESIZED / proposed:** preserve provenance across stages; store source clock identity, source timestamp, host time, sequence, session/generation, calibration ID and optional presentation time. Browser `mediaTime` is media timeline seconds; `presentationTime`/`expectedDisplayTime` are high-resolution browser times, not sensor exposure time. `presentedFrames` measures submitted presentations, not all capture losses [V02]. Keep native timestamps and their units. A native clock-to-browser mapping must be estimated and validated, including drift and reconnect/reset. Compare timestamps only in a common timebase.

Illustrative TypeScript contract (not compiled; names and wire schema require approval):

```ts
type ClockStamp = { clockId: string; ticks: bigint; unit: 'ns' | 'us' };
interface TimedSample<T> {
  providerId: string;
  sessionId: string;
  sequence: bigint;
  sourceTime: ClockStamp | null;
  hostTimestampMs: number;
  hostClockId: string;
  presentationTimestampMs?: number;
  calibrationId: string | null;
  payload: T;
}
```

**Implementation refinement (proposed):** `bigint` is suitable for internal typed data; a JSON transport needs explicit string encoding/decoding or a binary schema. Do not serialize it directly with ordinary `JSON.stringify`. Null calibration means uncalibrated, not identity. Drop stale generation/calibration packets after provider switches. Retain input frame identity and validity in render snapshots.

### MA-03 | Bounded inference and rendering (SK-007, SK-014, SK-021)
**SOURCE-STATED:** Web MediaPipe video inference is synchronous [V01]. **INFERRED:** use a bounded latest-frame queue (candidate capacity 1 or 2, not a measured optimum); never create an unbounded queue of camera frames. Keep control/calibration/lifecycle events separate from discardable image payloads. Release displaced frames and measure acquired, processed, discarded and rendered counts individually. The tracking result should match the composited video frame or have an explicitly measured temporal association. A latest-frame policy alone does not guarantee low total latency.

Procedure: (1) capture new frames, (2) attach source identity/time, (3) enqueue latest frame, (4) infer in a worker if compatible with pinned SDK/GPU delegate, (5) normalize result, (6) publish coherent immutable render snapshot, (7) render independently, (8) report age, queue size and processing duration. Benchmark main-thread and worker paths; do not assume GPU worker support is universal. Keep producer controls responsive when inference is slow.

### MA-04 | Transport and memory ownership (SK-023, SK-007)
**SOURCE-STATED:** transferring an ArrayBuffer detaches the sender's buffer [V03]. SharedArrayBuffer access has security/isolation requirements [V04]. **PROPOSED:** use a small control/skeleton transport first; benchmark VideoFrame, ImageBitmap, ArrayBuffer and native transport for larger payloads. Release discarded frames and transferred resources in their owning context. Do not send unbounded base64 frames over JSON. Use shared memory only when profiling justifies it; test asset/CDN compatibility with isolation headers.

### MA-05 | Lifecycle and resource ownership (SK-001, SK-007, SK-023, SK-024)
**PROPOSED:** `describe() -> probe() -> initialize() -> start() -> pause()/stop() -> dispose()` with explicit state transitions, error state and cancellation. A descriptor exposes version, capabilities, coordinate semantics and clock. Separate permission state from ready/tracking state. Capture owns camera tracks; tracker owns model/worker; calibration owns provider conversion; renderer owns scene/GPU resources; registry owns immutable metadata; local bridge owns privileged OBS connection. React UI requests operations and observes state, rather than owning native handles. Ensure one process owns physical Kinect capture; do not assume independent color/depth streams align. Stop/dispose should be safe on partial initialization and repeated calls; release listeners, timers, workers, video tracks, textures/geometries/materials and native handles subject to shared-asset reference ownership.

### MA-06 | Render authority (SK-014, SK-021)
**SOURCE-STATED + SYNTHESIZED:** Three.js Matrix4 has row-major setter arguments and column-major elements [V05]. Explicit matrix-controlled objects must have a single update authority. Decide whether the renderer consumes a complete local transform (`matrixAutoUpdate = false`, world-matrix invalidation/update as appropriate) or a validated TRS decomposition. If the input pose is world-space but object has a parent, compute local pose relative to parent; don't write the world matrix into a local property. Keep raw provider transforms and display mirror out of effect-specific code. See SC-01..SC-06.

### MA-07 | Graceful degradation (SK-007, SK-012, SK-014, SK-023, SK-024)
**SYNTHESIZED:** missing face matrix -> validated landmark fallback or explicitly untracked preview; missing depth -> disable depth-dependent occlusion; Kinect loss -> browser fallback if available, authorized and calibrated; OBS loss -> local preview remains usable and production state is unknown/disconnected until readback. On invalid or stale samples, expire/hide the affected effect according to an approved policy rather than freezing an old pose indefinitely. No pretend connected status. Preserve independent streaming and recording state; do not automatically stop both on a tracking failure. Record transitions.

### MA-08 | Immutable assets and presets (SK-022)
**REFINE existing KU-158/KU-160:** originals, runtime derivatives, tracking profiles, calibration revisions and published effects remain distinct. Pin the revision of each during a live show. Hybrid effects reference existing face/body derivatives rather than copy originals. Calibration may have camera-specific and asset-specific factors; a preset must reference the relevant verified profile, not overwrite original geometry. An update becomes a new approved revision. Log activated effect/preset/calibration IDs with show events; avoid storing camera or landmark data by default.

### MA-09 | Producer security (SK-024)
**REFINE existing OBS/QR rules:** keep OBS credentials and privileged commands in the authenticated local bridge. Validate caller origin, role, allow-listed action and effect ID, replay/expiry and rate limits. Localhost alone is not an authorization boundary. Keep independent state readback for start/stop stream and record; log confirmed results, not just request dispatch. No secrets in front-end artifacts or diagnostics. Do not expose camera feeds or native bridge controls to arbitrary public QR requests.

### MA-10 | Reproducible build and observability (SK-007, SK-024)
**PROPOSED:** commit dependency lockfiles; clean `npm ci`, typecheck, tests and build. Pin the task/WASM/model versions and native SDK/bridge versions; record hashes where practical. Report provider version, calibration/session ID, queue/age, inference time, render time, missed presentations, resource pressure, OBS state and recorded-output timing. Separate fake-provider tests, software integration, hardware capture and actual program recordings. No numerical production thresholds have been established.

## Decision rules and failure recovery
- UI freezes -> inspect inference thread/time and queue; benchmark worker transfer and bound queue, not merely increase FPS.
- Mask changes after provider switch -> inspect capabilities, calibration/session IDs and provider-to-canonical normalization; reject old generation.
- OBS controls report connected but operation fails -> query authenticated OBS state and expose exact error; retain local preview.
- Memory increases after effect switching -> inspect asset/GPU ownership, workers, pending frame objects and listener cleanup; dispose only after final shared reference.
- Native bridge fails -> offer permitted camera-only or MediaPipe fallback; preserve truthful status and avoid stale skeletons.

## Verification
Acceptance tests MA-T01..MA-T10 in `ACCEPTANCE_TESTS.md` are proposed. Worker/GPU compatibility, IPC transport, frame age limits and end-to-end OBS latency require empirical tests. See source ledger. No application compiled or hardware tested.
