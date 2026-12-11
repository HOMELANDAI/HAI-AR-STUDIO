# ARCore Version and Source-Conflict Decision Matrix

**Reviewed:** 2026-11-10. This is a decision matrix, not a guarantee of build compatibility. Check release notes and exact installed package versions before applying API instructions.

| Technical issue | Earlier/source-stated guidance | Correct handling / current limit | Evidence |
|---|---|---|---|
| ARCore Android target SDK | v1.50 -> API36; older SDK targets differ | v1.56.0 release notes state manifest `targetSdkVersion` updates to API37; an app's explicit target overrides merged manifest | https://developers.google.com/ar/whatsnew-arcore |
| Java Gradle dependency | Generic enable-AR page illustrates `com.google.ar:core:1.33.0` | An old example is not proof of latest library. Pin available artifact version verified in build/dependency metadata | https://developers.google.com/ar/develop/java/enable-arcore |
| Unity AR Foundation 6 | v1.47 beta; v1.48 full support | Select matching Unity Editor, AR Foundation 6 and ARCore XR Plugin; ARCore Extensions `arf6` branch/release for this family | https://developers.google.com/ar/whatsnew-arcore |
| Unity XR hierarchy | ARF4 uses `AR Session Origin` | ARF5/6 uses `XR Origin`; migration instructions and Editor UI may differ | https://developers.google.com/ar/develop/unity-arf/getting-started-ar-foundation |
| Unity + Vulkan | Older page says remove Vulkan from Android graphics API | Dedicated newer docs support Vulkan on compatible ARF6.1.0-pre.2+ + ARCore XR Plugin 6.1.0-pre.2+, Android API29+, with URP renderer feature; require build verification | https://developers.google.com/ar/develop/unity-arf/vulkan-rendering |
| iOS deployment | Old Unity guide suggests iOS11 | ARCore v1.48 release notes no longer support iOS deployment targets <13.0; pinned ARKit/Unity requirements may be stricter | https://developers.google.com/ar/whatsnew-arcore |
| AR Foundation 6 migration | Legacy scripts/packages still build in 4/5 | Sample upgrade guide asks for Input System + `Both` Active Input Handling for legacy samples and Android Activity (not GameActivity), context-specific | https://developers.google.com/ar/develop/unity-arf/upgrade-to-ar-foundation-6 |
| Geospatial Creator + Cesium | Quickstart still cites Cesium for Unity 1.1.0 | Cesium versions have advanced; test pinned Unity/ARCore extensions/Cesium compatibility. Do NOT blindly substitute latest | https://developers.google.com/ar/geospatialcreator/unity/quickstart ; https://github.com/CesiumGS/cesium-unity/releases |
| Geospatial Creator Terrain/Rooftop altitude | Tutorial claims `Altitude` is offset; API docs have conflicting semantics across properties | Do not silently generalize. Verify exact class/property and runtime resolution in pinned release, distinguish Editor-only `EditorAltitudeOverride` | https://developers.google.com/ar/geospatialcreator/unity/api |
| Geospatial Creator tiles & Places | Map Tiles API vs runtime ARCore Geospatial API | Editor preview needs Map Tiles; runtime VPS uses ARCore authorization; Places Search requires same Map Tiles API key in Creator UI according to guide | https://developers.google.com/ar/geospatialcreator/unity/search |
| Raw Depth vs meters API | Older images can be 16-bit depth units | v1.56 introduces `AcquireDepthImageMeters` / `AcquireRawDepthImageMeters`; do not mix image format units or values across SDK paths | https://developers.google.com/ar/whatsnew-arcore |
| Unity Scene Semantics API | Guide vs class reference may differ (`out`/`ref`) | Compile against actual package and verify API signature; no unsupported inferred code | https://developers.google.com/ar/develop/unity-arf/scene-semantics |
| EIS orientation/availability | Some historic guides mention portrait-only transition | Runtime feature support and selected camera config rule; test chosen portrait/landscape combination | https://developers.google.com/ar/reference/java/com/google/ar/core/Config.ImageStabilizationMode |
| WebXR/three.js tutorial | Uses three.js 0.126.0 | Historical tutorial version, not recommended latest. Confirm WebXR API and renderer integration with pinned current library | https://developers.google.com/ar/develop/webxr/hello-webxr |
| Cloud Anchor management snippet | Guide examples include malformed shell substitution and nonstrict JSON | Use valid shell command substitution/JSON; test against staging Cloud project before PATCH/DELETE | https://developers.google.com/ar/develop/cloud-anchors/management-api |

**Global rule:** when a page is version-specific, preserve the exact platform, date, release and context. Prefer current official API references or verified runtime behavior; do not assume docs updated all historical code samples. Treat unexecuted code as a starting implementation recipe, not certification.

## v1.4 MediaPipe task distinctions

| Technical issue | Source/context A | Correct handling | Evidence |
|---|---|---|---|
| MediaPipe versus ARCore face meshes | Native ARCore Augmented Faces 468 vertices versus MediaPipe Face Landmarker 478 landmarks | Different task/API, not a numerical contradiction; do not reuse mesh indices/transforms interchangeably | https://developers.google.com/ar/develop/augmented-faces ; https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker |
| MediaPipe browser streaming mode | Native Android/iOS/Python `LIVE_STREAM` is asynchronous | Web live is `runningMode: VIDEO` plus synchronous `detectForVideo` in rAF; Flutter has its own results-stream interface | https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker ; https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker |
| Pose world coordinates | `worldLandmarks` are in meters | Origin is hip midpoint, NOT ARCore world origin, geolocation or metric camera frame; camera-to-avatar transform must be established | https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker |
| Camera mirroring for face filters | Left/Right blendshapes follow the subject's sides | Mirroring input video pixels reverses those outputs; test source model pixels versus mirrored display | https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker |

## AR Studio cross-provider version / capability conflicts (v1.5)

| Issue | Distinct facts | Decision | Source |
|---|---|---|---|
| MediaPipe Holistic total count | Official page's demo says 543; technical breakdown says 478 + 33 + 21 + 21 = 553 | Use 553 for documented output and flag demo label; runtime inspect arrays | S94 |
| Rigid helmet pose | Face Landmarker documents optional 4x4 facial transform, Holistic output does not list it | Keep dedicated Face Landmarker for 3D helmet; evaluate head transform inference separately | S90,S94 |
| Kinect vs MediaPipe skeleton | Kinect body tracking has 32 joints, MediaPipe Pose 33; different coordinate references | Map semantic joints explicitly; never join index-to-index | S93,S92 |
| Kinect SDK longevity | 1.4.2 Sensor SDK installed from archived repository | Isolate behind replaceable local bridge; hardware test before dependency commitment | S96 |
| OBS vs ARCore recording | OBS records finished audiovisual output, ARCore Record/Playback captures session datasets for AR QA | Different data, purpose and file lifecycle; do not share API | S93,S98 |
| Paid licensing classes | Adobe Mixamo free; TouchDesigner regular commercial perpetual; Nuitrack offline perpetual sensor-bound; DeepAR MAU monthly; Banuba custom MAU/feature quote | Track as separate license/business models, not 'one-time API key' | S95,S99,S100,S101,S102,S103 |

## v1.6 8th Wall source and compatibility differences (2026-11-18)

| Issue | Historical/source A | Verified newer position | Decision |
|---|---|---|---|
| Hand Tracking | Archived `8thwall/web` README lists Hand Tracking [S104] | New open-source engine README explicitly does not include it [S105], and vendor license page excludes it [S111] | Do not adopt legacy Hand Tracking; keep MediaPipe hand pipeline |
| Face + Sky combination | Independent A-Frame `xrface` and `xrlayers` components | Official docs prohibit their coexistence in one A-Frame scene [S107][S110] | Separate mode or independent compositor proof-of-concept; no guarantee |
| Source license | Current `@8thwall/engine` MIT [S105] | Optional SLAM binary has separate limited-use terms [S111] | Track actual package/license and attribution; no automatic MIT rights on binary |
| Engine maturity | Old hosted app-key examples | New engine README says v0.1.0 pre-release and A-Frame examples use distinct SDK scripts [S104][S105] | Port and pin, then compile and test |

## v1.7 native SDK version decisions (2026-11-18)

| Conflict | Evidence | Required handling |
|---|---|---|
| iOS Scene Semantics previously unavailable | Older v1.42 text versus current `SemanticsExample` + `ARCoreSemantics` product [S121,S122] | CORRECT: current iOS SDK supports it on runtime-qualified devices; check `isSemanticModeSupported(.enabled)`; do not apply old blanket exclusion. |
| iOS deployment minimum | Root README says >=11; v1.48 notes drop <13; current 1.57.1 `Package.swift` sets `.iOS(.v15)` [S121,S126] | For SwiftPM pin >=iOS15 and inspect actual release requirements; stale README is not authoritative. |
| iOS 1.57.0 SwiftPM CloudAnchors checksum | 1.57.1 release fixes checksum mismatch [S128] | Pin 1.57.1 or later and compile with Xcode before publishing. |
| 8th Wall sky vs Google semantic sky | 8th Wall `xrlayers` mask vs Google `GARSession.semanticImage`/`Frame.acquireSemanticImage` [S116,S122] | Alternate implementations, not interoperable APIs. Normalize mask only at compositor boundary. |
| ARCore desktop compatibility | Native Android Java/C and iOS Swift/ObjC SDKs [S113,S121] | Do not embed directly in Windows React/Three.js, Kinect capture or OBS. |
| Raw depth image format | Java sample uses 16-bit raw depth; new v1.56 C APIs return float meters [S115,S126] | Preserve per-API units and version; no silent conversion. |
