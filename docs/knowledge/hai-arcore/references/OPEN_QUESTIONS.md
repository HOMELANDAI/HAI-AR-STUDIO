# HAI ARcore - Unresolved Knowledge and Research Queue

Use with `UNRESOLVED_KNOWLEDGE.md` (v1.2 original), `VERSION_CONFLICTS.md`, and latest source additions. Do not convert unknowns to facts because they seem plausible.

1. **Geospatial Creator altitude mismatch** - For the exact ARCore Extensions/Unity versions, how do `ARGeospatialCreatorAnchor.Altitude` and `AltitudeType.Terrain` or `.Rooftop` interact at runtime? What exactly is Editor-only? Evidence: Google programmatic API vs Geospatial Creator quickstart and class refs. Research: compile pinned build and compare World/Editor positions on device.
2. **Cloud Anchor Management API current version** - Is `v1beta2` still supported for target production project, and what are current quotas and IAM permissions for list/PATCH/delete? Source shows endpoint but no live calls. Research: official REST discovery/auth reference and staging tests.
3. **WebXR anchors on target browsers** - Does the intended browser support the Anchors feature, and what is the required feature/anchor lifecycle for stable content? Separate from hit-test and ARCore-native Cloud Anchors. Research: MDN/WebXR spec + device support checks.
4. **EIS landscape and camera configs** - Which actual supported device-camera combinations expose EIS in current SDK; what `transformCoordinates3d` mapping works for selected Vulkan/GL pipeline? Research: sample app + hardware matrix.
5. **Model viewer mode parity** - Which interactions continue when transitioning from embedded HTML to WebXR vs Scene Viewer vs iOS Quick Look? Test each mode independently.
6. **Unity Vulkan compatibility** - Verify actual Unity Editor, URP version, ARF6.1+ package set and renderer features on devices; legacy blanket unsupported warning is obsolete.
7. **Cesium/ARCore Extensions compatibility** - Quickstart pins old Cesium 1.1.0 while upstream releases have advanced. Need tested matrix and editor preview/height behavior.
8. **Android 1.56 dependency/target** - Validate Gradle, AGP, compile SDK, target SDK37 manifest merge and device deploy. Old example `com.google.ar:core:1.33.0` is not current guidance.
9. **Depth float API** - Verify format, units, coordinate transforms, missing pixels, confidence and lifecycle for `AcquireDepthImageMeters` / `AcquireRawDepthImageMeters` on a pinned NDK release.
10. **AR Foundation 6 Scene Semantics** - Confirm correct compile-time `out` vs `ref` signatures with installed package and target OS.
11. **Unknown videos** - Resolve titles/transcripts for `z9aQJR5duMU` and `UxBIon3GnXs`; obtain verifiable transcripts/demos for other three before extracting timestamped steps.
12. **Device QA** - Run anchor stability after tracking interruption, depth-based occlusion against complex geometry, geospatial altitude/accuracy, Cloud Anchor persistence with approved credentials and privacy review. Nothing is marked hardware-verified.

**Research target formatting:** `Need [exact behavior/API] on [specific SDK/Unity/device] under [conditions] to resolve [failure/decision].` Do not ask for generic tutorials.

## v1.4 MediaPipe AR Mask Studio gaps (2026-11-15)

13. **MediaPipe task/model pinning:** which exact `@mediapipe/tasks-vision` release, WASM artifacts and face/pose `.task` hashes pass on intended browsers? No package install or browser test in this ingestion.
14. **Face/pose alignment:** verify image-to-overlay camera crop, handedness, mirrored preview and canonical face transform matrix convention on actual device/browser.
15. **Mobile performance:** measure Face + Pose synchronous `detectForVideo` workload, model lite/full/heavy selection, frame skipping, power, GPU/CPU fallback and worker feasibility. No latency/fps claim is validated.
16. **Pose rig and segmentation:** map hip-centered metric joints to deformable full-body costume rig, calibrate scale/pose, manage segmentation mask timing/occlusion; quality and implementation unverified.
17. **Multi-person capacity and privacy:** test `numFaces/numPoses > 1`, subject association under occlusion, explicit camera permissions and consented local capture policies.

See `MEDIAPIPE_FACE_LANDMARKER_KB.md`, `MEDIAPIPE_POSE_LANDMARKER_KB.md`, `AR_MASK_WEB_PIPELINE.md` and `SOURCE_ANALYSIS_v1_4.md`.

## AR Studio v1.5 open questions (new focused research queue)

13. **Holistic head pose parity** - Can 3D head attachment calibrated from Holistic landmarks match Face Landmarker 4x4 matrix under rapid yaw/pitch? Verify pinned Web SDK and real camera; no face matrix field documented in Holistic result.
14. **Kinect Windows 11 compatibility** - On actual workstation, which firmware and USB controller, SDK 1.4.2, Body Tracking 1.1.2 and DirectML/CUDA/CPU modes function continuously with synchronized RGB/depth? Record logs and measured FPS.
15. **Native RGBD -> browser transport** - Which transport meets measured Kinect capture -> Three.js -> OBS latency under actual GPU and simultaneous recording load? Benchmark local WebSocket/WebRTC/shared texture choices.
16. **Glowhouse source rights and format** - Which recovered files are meshes vs images vs engine project, and which are licensed for commercial livestream/public distribution? Inventory one actual source package.
17. **Helmet/rig calibration** - What model rig axes, face calibration, scale, head geometry, camera FOV and mirroring produce stable attachment with no face reveal/clip artifacts? Needs sample GLB and video.
18. **Show capture** - Which OBS source/window captures final AR output at chosen vertical/landscape aspect ratio while excluding producer UI, and supports independent stream+MKV recording, audio synchronization and failover?
19. **Holistic count conflict** - Why official demo text says 543 while documentation/model breakdown says 553? Use output arrays and release evidence; 553 is internally consistent.
20. **Paid vendor licensing** - Before purchase, reconfirm Nuitrack perpetual price and compatible plugin rights, TouchDesigner commercial deployment terms, DeepAR MAU/watermark, Banuba quote, Mixamo redistribution permissions, and any Glowhouse source ownership.

## v1.6 8th Wall targeted research queue (2026-11-18)

21. **8th Wall Face Controller adapter** - On exact `@8thwall/engine` build, which face event/transform payload maps safely to HAI Face Landmarker and Three.js? Need camera coordinate conversion, handedness, mesh topology, and closed-loop helmet tracking QA.
22. **Sky/face simultaneous production** - Can the HAI Studio compositor combine independent MediaPipe face meshes with 8th Wall sky segmentation on a single camera feed and renderer without fighting device ownership, timing, or alpha? Official A-Frame `xrface` + `xrlayers` is prohibited; test separate components or keep separate modes.
23. **Sky robustness** - Benchmark outdoor skyline, buildings/trees, cloudy/dark sky, face silhouette and motion, plus OBS recording output and alpha. Sky segmentation does not imply green-screen indoor body extraction.
24. **8th Wall version/package/license** - Confirm pinned engine release, dependency compatibility in HAI Vite React and current permitted use/attribution for any binary. The examined engine README specifies 0.1.0 pre-release.
25. **Hand gestures** - Prototype MediaPipe Holistic hand poses/events (pinched fingertips, pointing, palm) with independent left/right confidence and false-trigger gate. 8th Wall open-source and distributed engines do not include Hand Tracking.

## v1.7 native mobile adoption questions

21. **iOS semantic support matrix:** Which actual iPhone/iPad hardware and OS with ARCore 1.57.1 support `GARSession.isSemanticModeSupported(.enabled)` and deliver sky labels at acceptable latency? Needs physical iOS Release-build test.
22. **Cross-platform sky matte parity:** For Android Scene Semantics, iOS SemanticImage and 8th Wall sky layer, compare labels, crop/orientation, mask soft edges and foreground occlusion in identical outdoor frames. No comparative benchmark exists.
23. **Native mask mesh retargeting:** How do 468-vertex native Android/iOS face coordinates convert to HAI Face Landmarker pose and helmet attachment metadata? Need matching face model and test camera.
24. **Native mobile streaming bridge:** Whether a future Android/iOS app should feed OBS via capture card/WebRTC/NDI, and how to preserve audio/video sync; native AR SDK samples do not implement HAI OBS integration.
25. **Mobile SDK licensing and auth:** Confirm app privacy, ARCore cloud quotas, API-key restrictions, regional support and exact release ABI/packaging before public deployment.
26. **iOS SwiftPM v1.57.1 build:** Compile product `ARCoreSemantics` and `ARCoreCloudAnchors` under Xcode and evaluate fixed checksum; repository read does not replace Xcode test.
