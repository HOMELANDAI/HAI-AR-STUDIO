# Proposed acceptance tests | Architecture and calibration

Status: all cases below NOT EXECUTED against HAI software or hardware. IDs are local to this addendum, not replacements for existing AT identifiers. Adopt quantitative production thresholds only after measured baseline and explicit approval. Save app commit, lockfile, model/SDK versions, browser/OS, hardware configuration, calibration IDs, test data and results. Report pass/fail/blocked separately for synthetic, software, physical-device and OBS-recorded tests.

## Architecture tests

| ID | Test | Expected evidence |
|---|---|---|
| MA-T01 | Replace MediaPipe with a deterministic fake provider | Same renderer/effect code consumes normalized samples; source changes only in adapter selection |
| MA-T02 | Remove depth capability and invalidate previously valid depth | No depth occlusion, no fabricated geometry, truthful UI |
| MA-T03 | Make inference slower than capture | Bounded queue, logged dropped frames, disposed displaced frames, no steadily increasing backlog latency |
| MA-T04 | Trace a composited sample through timestamps and session generation | Source/host/presentation provenance where available; explicit clock domains; no invalid cross-domain subtraction |
| MA-T05 | Cancel initialization, stop, dispose, restart | Camera tracks, workers, frame resources, GPU ownership and native/OBS connections released as appropriate |
| MA-T06 | Disconnect and reconnect Kinect bridge | Browser fallback only when authorized and valid; stale generation rejected |
| MA-T07 | Scan front-end build; send unauthorized/replayed producer request | No privileged secrets; request rejected; OBS state reflects actual readback |
| MA-T08 | Rebuild clean checkout from lockfile | npm ci, typecheck, tests and build reproducible on documented toolchain |
| MA-T09 | Export diagnostics after switches | Versions, frame age, queue, errors, calibration IDs, confirmed OBS states |
| MA-T10 | Switch approved effects and calibration revisions during test performance | Pinned asset/profile revision, valid samples only, explicit fake vs real evidence, independent stream/record controls |

## Spatial tests

| ID | Test | Expected evidence |
|---|---|---|
| SC-T01 | Origin plus unit basis axes through each adapter | Declared axes, units and storage order match expected transform |
| SC-T02 | Compose known synthetic transforms | Direct and composed mapping agree within numerical tolerance |
| SC-T03 | Rigid inverse round trip | T times inverse T approaches identity; reject invalid rotation |
| SC-T04 | Physical known-length target, e.g. 0.5 m | Measured metric scale preserved within approved tolerance |
| SC-T05 | Principal point ray | Optical axis recovered in declared camera frame |
| SC-T06 | Undistorted pixel -> point at Z -> pixel | Round trip residual recorded; range and Z tested separately |
| SC-T07 | Raise physical left hand in mirrored/unmirrored modes | Labels, overlay, preview and recording consistent with declared policy |
| SC-T08 | Test supported orientation, crop, resolution, zoom | Intrinsics and display mapping consistent; invalidated profiles not silently reused |
| SC-T09 | Head yaw, pitch and roll; near/far movement | Correct attachment axes, scale and recorded fit |
| SC-T10 | Static rigid target | Pose jitter distributions, invalid samples and reprojection residuals recorded |
| SC-T11 | Periodic motion | Temporal lag measured between captured target and overlay; smoothing delay identified |
| SC-T12 | Kinect depth/color target with static and moving views | Registered geometry and edge residuals; invalid regions and timestamp offsets logged |
| SC-T13 | Two cameras view same ChArUco board | Estimate and validate inter-camera extrinsic with held-out board poses; not MediaPipe landmark detection |
| SC-T14 | Restart, lose tracking, unplug/reconnect | Valid persistent calibration restored; session-origin transforms recomputed, stale pose rejected |
| SC-T15 | Record the final composition with OBS | Repeat spatial and timing checks against actual program file, not only preview; record audio/video sync and capture state |

## Order of execution

1. Synthetic transform and fake-provider tests (MA-T01, MA-T02, MA-T03, SC-T01..03, SC-T05..06).
2. Real webcam, pinned MediaPipe, known physical target and first suitable helmet asset (SC-T04, SC-T07..11, SC-T14; software lifecycle and diagnostics tests).
3. OBS preview and recorded-output qualification, with independent streaming/record controls tested in an authorized environment (MA-T07..10, SC-T15).
4. Kinect hardware acceptance, mode-specific RGB/depth calibration, native clocks and two-camera registration (MA-T06, SC-T12..13), then repeat relevant recorded-output tests.
5. Optional provider comparison only against the established measured baseline.

## Required metrics

Report reprojection RMS and per-view/region residuals, translation and angular residuals, frame age, capture/inference/render/OBS timing with correct clock mapping, dropped inputs vs missed presentations, tracking availability, recovery duration, jitter, memory/GPU pressure, and recording integrity. Report sample sizes, units, median and tail behavior when applicable. Establish product-specific thresholds from actual measurements; do not import unrelated thresholds as facts.
