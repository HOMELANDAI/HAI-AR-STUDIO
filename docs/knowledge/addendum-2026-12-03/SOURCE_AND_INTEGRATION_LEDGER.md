# Source analysis, evidence ledger and integration decisions

Analyzed 2026-12-03. Primary source H01: user-pasted research, "HAI KNOWLEDGE - Modular Architecture and Spatial Calibration"; author/publication date unspecified. Text accessible in current conversation, not an attached archive. It describes HAI repository decisions and multiple technical sources but supplies no complete linked bibliography, commits or pinned SDK versions. Its reported repository state, source-code observations, NSDK API claims and paper references are not independently established by the handoff alone. No direct video observation. Retain H01's distinction between vendor statements, demonstrated behavior, synthesized architecture and proposals.

Existing references consulted: installed HAI ARcore v1.7 `CATALOG.md`, `SKILL_REGISTRY.json`, `SKILL_REGISTRY_ADDITIONS.json`, `ATOMIC_UNITS.jsonl`, `ATOMIC_UNITS_ADDITIONS.jsonl`, `AR_STUDIO_OPERATIONS_KB_V1_5.md`, `AR_MASK_WEB_PIPELINE.md`, `VERSION_CONFLICTS.md`, `OPEN_QUESTIONS.md`, `INGESTION_TEMPLATE.md`. Earlier conversation reports v1.9; complete later registry unavailable. No permanent registry writes or new global IDs. The source ledger below uses local references to avoid colliding with existing S numbers.

## Independently checked source records

| Local ID | Source / locator | Supported knowledge | Version/limitations |
|---|---|---|---|
| V01 | Google MediaPipe Face Landmarker, https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker | Synchronous Web VIDEO inference; optional canonical-to-observed face matrix; subject-relative blendshapes | Web task documentation, checked 2026-12-03; pinned package matrix storage/scale untested |
| V02 | MDN requestVideoFrameCallback, https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback | Media/presentation timestamps and presented frame counter | Browser compatibility and device exposure time not established by this API alone |
| V03 | MDN Transferable objects, https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects | Ownership transfer detaches sender ArrayBuffer | Actual frame transport performance not measured |
| V04 | MDN crossOriginIsolated, https://developer.mozilla.org/en-US/docs/Web/API/Window/crossOriginIsolated | SharedArrayBuffer isolation and header/policy prerequisites | Test deployment and asset access |
| V05 | Three.js Matrix4, https://threejs.org/docs/pages/Matrix4.html | Setter arguments row-major; elements column-major | Live documentation; actual project version not established |
| V06 | Google ARCore Pose, https://developers.google.com/ar/reference/java/com/google/ar/core/Pose | Local-to-world RH metric transforms; world estimates can shift each frame | Native Android reference; not desktop browser API |
| V07 | Microsoft Azure Kinect coordinate systems, https://learn.microsoft.com/en-us/previous-versions/azure/kinect-dk/coordinate-systems | Separate sensor coordinates; optical axes and millimeters | Archived vendor documentation, dated 2019-06-26; hardware not tested |
| V08 | Microsoft Azure Kinect image transformations, https://learn.microsoft.com/en-us/previous-versions/azure/kinect-dk/use-image-transformation | Mode-specific depth-to-color, custom image interpolation, point cloud, transformation handle lifecycle | Archived SDK guidance; target hardware performance unknown |
| V09 | OpenCV 4.13 ChArUco calibration, https://docs.opencv.org/4.13.0/da/d13/tutorial_aruco_calibration.html | CharucoDetector, matchImagePoints, calibrateCamera; partial viewpoints | Official version-specific tutorial; no HAI camera calibration run |
| V10 | OpenCV 4.13 Aruco API, https://docs.opencv.org/4.13.0/javadoc/org/opencv/aruco/Aruco.html | Legacy calibrateCameraCharuco deprecation | Java reference; use actual pinned C++/Python bindings when implementing |

Do not treat every claim in H01 as independently verified by these ten checks. W3C WebXR, Unity/AR Foundation, NSDK, Zhang, Umeyama and Tsai-Lenz references in H01 remain reported source context for this ingestion; exact versions/locators need reconciliation with original bibliography. Existing vendor-specific records should be reused rather than duplicated. No new source-demonstrated classification is claimed solely from the pasted report.

## Integration / deduplication

| Canonical capability | Operation | Additive outcome |
|---|---|---|
| SK-002 device tracking | EXPAND / CONNECT | Clocked frame contract, explicit frame identity, transform conventions |
| SK-007 diagnostics | EXPAND / OPTIMIZE | Queue policy, generation validity, geometric error and temporal metrics, benchmark plan |
| SK-012 depth | REFINE / CONNECT | Explicit depth meaning, units, validity, optical basis; registration interfaces |
| SK-014 face | REFINE / CONNECT | Matrix import/pose authority, face-to-asset calibration, projection and OBS validation |
| SK-018 WebXR | CONNECT / KEEP | Reference-space identity, optional runtime; no new WebXR API claims |
| SK-021 body | REFINE / CONNECT | Root placement, semantic retargeting and body-relative/world distinction |
| SK-022 assets | REFINE | Pin calibration/profile/asset revision; no duplicate inventory entities |
| SK-023 Kinect bridge | EXPAND / METHOD | Mode-specific calibration packet, device/host clock mapping, static inter-camera procedure |
| SK-024 production | REFINE / CONNECT | Failure isolation, authorized bridge, recorded-output calibration and state readback |

Cross-cutting modules are retained without new canonical SK IDs pending comparison with v1.9. Existing KU-128 (face matrix), KU-140 (hip-centered landmarks), KU-150 (same-frame inference), KU-158/160 (asset versions and hybrid reuse), KU-162 (Kinect projection), KU-165/166 (skeleton separation and replaceable camera), KU-169 (approved QR effect), KU-198 (raw depth/confidence/timing) are foundations, not new skills. Only additive rules should be merged into them.

## Corrections / proposed refinements for Codex review

- OpenCV: use modern ChArUco correspondence + calibrateCamera path for new code; old calibrateCameraCharuco remains historical guidance, not mandatory.
- HAI convention proposal is an axes/unit contract, not a universal world origin. Optical +Z-forward image equations need explicit conversion from the -Z-forward HAI camera.
- Preserve raw provider frames before normalization. A single handedness flag cannot encode all source/target frame conventions. Keep image reflection and asset scale separate from SE(3).
- Three.js matrix layout differs from transform direction; parent-relative local vs world transforms need explicit handling.
- MediaPipe facial matrix output is documented, but pinned JS serialization, scale and projection geometry require tests. Dedicated Face Landmarker remains the first rigid helmet pathway; no assumption of direct pose compatibility.
- Clock contract: label each clock, preserve source time and session, define transport encoding for bigint; media presentation timestamps do not establish physical sensor exposure times. Drop stale generations.
- Queue policy: capacity 1 or 2 remains an untested candidate. Track dropped acquisitions separately from missed presentation callbacks. Latest-frame results need coherent video association.
- Static multi-camera calibration uses ChArUco detection in both camera images, not MediaPipe face/body landmark detection. Use held-out views.
- Native bridge and local OBS security: local origin alone is not authorization. Keep explicit authentication, origin/action validation and no browser secrets.
- No numerical spatial/latency budgets accepted without measured production baseline.

## Prioritized research queue

| Priority | Question / test | Why it matters |
|---|---|---|
| P0 | Approve canonical named-frame, serialization, unit, session and clock contracts against actual repo | Prevent incompatible adapters |
| P0 | Inspect pinned MediaPipe JS matrix storage/scale/virtual-camera assumptions; synthetic and live head-axis fixtures | First helmet registration |
| P0 | Measure webcam image/crop/mirror and viewport projection; calibrate known target | Eliminate screen edge and selfie errors |
| P0 | Benchmark main-thread vs worker inference, transferable frame lifetime and queue behavior | Responsiveness and motion latency |
| P0 | Measure final camera-to-composite-to-OBS timing and recording integrity | Preview does not prove production quality |
| P1 | Unbox and qualify Kinect modes/SDK/driver on Windows 11; export factory calibration | Physical capture readiness |
| P1 | Map Kinect native clock to browser host clock with offset/drift and restart handling | RGBD/skeleton synchronization |
| P1 | Estimate static webcam/Kinect extrinsics from shared ChArUco target, held-out validation | Hybrid provider alignment |
| P1 | Choose measured IPC/media transport and GPU budgets | Avoid needless complexity and copy cost |
| P1 | Establish versioned spatial error, jitter, frame age and recording acceptance limits | Publish with evidence |
| P2 | Recover v1.9 complete registry and exact NSDK/Unity/WebXR/paper source references | Canonical source merge and version checks |

Revision: initial additive architecture/calibration modules, 2026-12-03. No repository changes, installations, application compilation or physical tests.
