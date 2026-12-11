# HOMELANDAI AR Studio - Technology Decision Record

**KB version:** v1.5; **analyzed:** 2026-11-15. **Target:** Windows 11 production workstation, Azure Kinect DK after physical acceptance, web/browser camera fallback, Face/Body/Hybrid effect inventory, producer-operated OBS live stream plus simultaneous record.
**Status:** Source-grounded design and vendor-pricing snapshot; no client build, no camera acceptance or benchmark performed.

## Scope

- **In scope:** Practical selection, implementation boundaries, licensing, asset ingest, runtime capture, recording/streaming, QR-triggered show control and acceptance test queue.
- **Out of scope:** Assuming PNG references are rigged 3D models; promising Kinect hardware works before unboxing; requiring paid Azure Speech/Vision services; implementing hosted audience-video streaming service before a local performance succeeds.

## Decisions by priority

| Priority | Capability | Chosen initial method | Reason and decision boundary |
|---|---|---|---|
| P0 | UI + controls | React, TypeScript, Vite; pin versions after clean dependency install | Provides asset manager and producer UI; report's React 19.3/Vite 8 versions are proposals, not a compiled lockfile [S93]. |
| P0 | Render | Three.js, optionally React Three Fiber and Drei | WebGL compositing. The 3D runtime must not depend on Kinect presence [S93]. |
| P0 | Rigid head masks | **MediaPipe Face Landmarker** `VIDEO`, `outputFacialTransformationMatrixes: true`, optionally `outputFaceBlendshapes: true` | Dedicated 4x4 canonical-to-observed face matrix is officially documented for this task [S90]. Do not assume equivalent output exists in Holistic. |
| P0 | Combined body + face + hands | MediaPipe Holistic Landmarker Web `VIDEO` + `detectForVideo(...)`, optional `outputFaceBlendshapes` and `outputPoseSegmentationMasks` | Google documents 478 face + 33 pose + 21 left hand + 21 right hand = **553** landmarks [S94]. Profiling and visual quality must decide whether one Holistic pipeline replaces separate tasks. |
| P0 | Body model preparation | Blender + GLB/glTF + glTF Validator + glTF Transform; optional Mixamo on compatible humanoid | Preserve editable masters; define rigs, animations and runtime derivatives [S93,S95]. |
| P0 | Live control/record | OBS Studio 28+ and built-in authenticated obs-websocket | OBS can control scenes/sources externally; actual simultaneous record + stream must be tested [S98]. |
| P0 | QR remote | QR payload resolves to **server-approved effect ID**; request -> authorized producer/queue -> effect switch | QR selects; it does NOT supply a 3D file, recognize a performer, or render a mask [S93]. |
| P1 | Spatial Kinect capture | Azure Kinect Sensor SDK 1.4.2 + Body Tracking 1.1.2 local native process | 1.4.2 is the listed Sensor SDK release; repository archived Aug. 2024 [S96]. Actual Windows 11 USB3/driver/performance must be verified. |
| P1 | Kinect -> app | One camera-owning native service; localhost control/skeleton messages with timestamps; RGB/depth transport chosen after profiling | Web getUserMedia cannot be assumed to expose calibrated depth/IMU data. Camera calibration and synchronization need explicit tests [S97]. |
| P2 | Web collaboration/cloud | Add secure server/remote producer only if required | Keep local performance functional with Internet disconnected [S93]. |

## Important corrected nuance: MediaPipe Holistic vs Face Landmarker

Official Google Holistic documentation [S94] lists 478 facial points, 33 pose points, 21 per hand, optional 52 face blendshape scores and optional pose segmentation. **It does not document the `facialTransformationMatrixes` field in the Holistic result schema.** Dedicated Face Landmarker [S90] does document `outputFacialTransformationMatrixes` and its 4x4 face transformation output.

**Implementation rule:** For the initial *HAI Verse Helmet* rigid head registration, start with Face Landmarker; test a Holistic-only head-transform derivation separately. For full-body and hybrid effects, evaluate Holistic as a combined inference path but do not claim it guarantees lower latency; measure quality, frame time and lost-tracking recovery on target hardware.

**Source conflict:** The same 2026-11-11 official Holistic page describes 553 landmarks in prose and tabulated breakdown while the demo subtitle says 543. Arithmetic 478+33+21+21=553, so 553 is the consistent total. Log the conflicting 543 demo label rather than silently copying it [S94].

## Paid and free candidate classification (research snapshot; re-check before purchase)

| Resource | Type / approximate published price | Use decision | Verification |
|---|---|---|---|
| Mixamo | Free Adobe ID; no Creative Cloud subscription | Use for eligible biped humanoid rigs/animations; save source downloads locally. Not for animal/prop-only meshes. | Adobe FAQ [S95]. |
| Nuitrack AI | $49.99/year per sensor in current website view; creative $199/year. Perpetual license offered, pricing varies | Evaluate *after* Kinect SDK acceptance, especially if future camera substitution or TouchDesigner integration. Subscription vs sensor-bound perpetual has different portability/offline rules. | Nuitrack site + FAQ [S99,S100]. |
| TouchDesigner Commercial | $600 perpetual commercial key; 1 year updates; next year updates $300 | **Optional** highest-value creative compositor for in-venue VFX (Spout/shared texture), not MVP dependency. Free edition is noncommercial. | Derivative official [S101]. |
| DeepAR Web | 10 MAU free/watermark; $25/month at 1,000 MAU; $100/month at 5,000 MAU | Turnkey fallback if custom face filters cost too much engineering time. Pricing is MAU based, not 'one-time key'. | DeepAR pricing [S102]. |
| Banuba Face AR | 14-day trial, quote per platforms/features/MAU | Enterprise fallback, no public production price; do not budget without quote. | Banuba official [S103]. |
| LiveKit | Self-hostable and cloud plans | Remote-producer feature only if justified, not required for local recording. | User research [S93]; hosted quota/prices not independently verified here. |
| Unity / Unreal / Godot | Alternative runtime/render engines | Defer unless recovered Glowhouse assets are engine-native and conversion is inferior; don't introduce second render stack without an objective need. | User research [S93]; exact 2026 price thresholds not independently verified in this ingestion. |

A project API **key** is generally an authorization credential, not a paid perpetual license. Distinguish free-key activation, free MAU quota, subscription, sensor-bound perpetual license, and one-time authoring-tool license.

## Initial performance and production constraints

1. **Do not double-open Kinect** from browser and native SDK if the selected device cannot service both safely. Prefer native acquisition as capture owner, then forward calibrated streams to the renderer.
2. **Treat 32 Kinect joints and 33 MediaPipe pose landmarks as different skeleton topologies**; map semantic joints and coordinate frames, verify axes/units/timebase, and separately fit rig proportions.
3. **Image-only helmet concept PNGs are not runtime rigged GLB helmets.** Store these as source concept references until 3D geometry/material/attachments exist.
4. **Protect OBS control endpoints.** OBS WebSocket is built into OBS 28+; enable password, bind locally and expose no raw password to public client or QR URL [S98].
5. **Record and stream independently.** Record master output to MKV; confirm audio route, media clock, stream resilience, local file integrity and OBS status on target PC. Proposed requirement, not vendor FPS guarantee.
6. **Offline-first show mode:** cached approved assets, presets, producer control and local capture must continue without a cloud database if possible.
7. **Commercial checks:** Mixamo commercial use is stated [S95]; check source rights of recovered Glowhouse assets, texture/audio licenses, and whether a package permits redistributing raw editable models. Free/OSS licensing alone is not a blanket content-rights grant.

## First release decision

Build a $0 incremental-software-cost prototype using existing camera, OBS, MediaPipe, Three.js, Blender and Mixamo. Spend nothing on TouchDesigner, Nuitrack, DeepAR or Banuba until: (a) a camera test passes, (b) a **rigged** head mask follows movement and appears in OBS, (c) a Glowhouse full-body asset is inspected/imported, and (d) we have measured compositor performance. One-time TouchDesigner Commercial is an optional deliberate upgrade for elaborate live shows, not a prerequisite.

## Sources

[S93] User-supplied market/development research excerpt (conversation, 2026-11-15); includes unresolvable footnote numbers that are NOT themselves usable citations.
[S94] https://developers.google.com/edge/mediapipe/solutions/vision/holistic_landmarker (last updated 2026-11-11 as displayed)
[S95] https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html (Adobe FAQ updated 2021-09-14)
[S96] https://github.com/microsoft/Azure-Kinect-Sensor-SDK (archived 2024-08-22); https://github.com/microsoft/Azure-Kinect-Sensor-SDK/blob/develop/docs/usage.md
[S97] https://github.com/microsoft/Azure-Kinect-Samples/blob/master/body-tracking-samples/camera_space_transform_sample/main.cpp
[S98] https://obsproject.com/kb/remote-control-guide
[S99] https://nuitrack.com/
[S100] https://nuitrack.com/faq
[S101] https://derivative.ca/product/touchdesigner-commercial/34
[S102] https://docs.deepar.ai/deepar-sdk/pricing/
[S103] https://www.banuba.com/faq/banuba-sdk-pricing
