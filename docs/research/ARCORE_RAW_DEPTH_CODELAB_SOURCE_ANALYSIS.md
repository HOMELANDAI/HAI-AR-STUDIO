# HAI ARcore - Raw Depth Geometry Analysis Codelab

**Review date:** 2026-11-29  
**Canonical KB:** **SK-012 - Access Depth for Occlusion and Spatial Interaction** (existing skill; no new SK ID). Related: SK-001 session readiness, SK-002 camera/world pose, SK-003 plane detection, SK-005 anchor lifetime, SK-007 troubleshooting.  
**Source record (candidate, not formally allocated):** S131; check source registry before actual allocation. Source S130 was proposed for the Cloud Anchors codelab in a separate pending GitHub research PR.  
**Google codelab:** https://codelabs.developers.google.com/codelabs/arcore-rawdepthapi  
**Official source repository:** https://github.com/google-ar/codelab-raw-depth-api (archived; older \`googlecodelabs/arcore-rawdepthapi\` URL redirects to this repository)  
**Inspected files:** \`part3_completed/src/main/java/com/google/ar/core/codelab/rawdepth/{RawDepthCodelabActivity.java,DepthData.java}\`, \`common/helpers/{PointClusteringHelper.java,AABB.java}\`, \`common/rendering/DepthRenderer.java\`, \`assets/shaders/depth_point_cloud.vert\`, \`part3_completed/build.gradle\`; upstream README; Google developer API pages.  
**Historical environment:** Android Java/Android Studio; source \`com.google.ar:core:1.31.0\`; \`compileSdkVersion 28\`, \`targetSdkVersion 28\`, \`minSdkVersion 24\`, old \`com.android.support\` libraries. Publication date is **not established** by this review (README states copyright 2021).  
**Evidence:** SOURCE-STATED by the codelab and inspected sample source; static bug analysis marked INFERRED/STATIC-VERIFIED as appropriate. No app compiled, no physical camera/device, no SDK API executed.

## Objective and scope

Teach reproducible Android raw-depth acquisition, camera-to-world point-cloud unprojection, visual point rendering, confidence/range/planarity filtering, and demonstration-grade voxel-based 3D cluster bounding boxes. The result is **geometric candidate segmentation**, not semantic object labeling, production-grade reconstruction, or automatically guaranteed measurement accuracy. Sparse Raw Depth differs from full/smoothed Depth and from MediaPipe person segmentation.

**Architecture boundary:** This Android Java code **does not run inside** HAI AR Studio's Windows 11 React/Three.js browser runtime. Browser MediaPipe face/pose, Azure Kinect RGBD via a later native bridge, and mobile ARCore are distinct providers. Any future Android spatial app must be approved/tested as an optional adapter; **do not add ARCore Android or Android Gradle packages to the existing Vite web dependencies**. OBS recording is also separate from ARCore depth frame analysis.

## Canonical deduplication

The HAI ARcore v1.7 KB already records SK-012, raw Depth+confidence (KU-056), frame lifecycle/acquisition (KU-053), depth camera-axis Z (KU-054), timebase (KU-057), Android raw-depth method (KU-198), and v1.56 C float-meter API (KU-199). KEEP those units. The new codelab provides **METHOD/EXPAND** details for 3D point-cloud generation, sample thresholds, infinite-plane suppression, depth-cloud visualization, voxel AABBs and concrete static-code pitfalls. Do not allocate duplicate skills for \`PointClusteringHelper\`, \`DepthRenderer\`, or \`RAW_DEPTH_ONLY\`.

## Reproducible historical workflow (source-stated, not executed)

### DEP-RAW-01: Confirm runtime support and configure

1. Connect a supported Android device with USB debugging; \`adb devices\` should show the intended device.
2. Open the \`part0_work\` Android Studio module; compare \`part1\`, \`part2\`, \`part3_completed\` with the corresponding exercise milestones. Sample assumes Android SDK platform 28 and legacy Gradle dependencies.
3. Obtain camera runtime permission and an ARCore \`Session\`. Use \`session.isDepthModeSupported(Config.DepthMode.RAW_DEPTH_ONLY)\` **before attempting depth configuration**; surface an unsupported state rather than continuing.
4. For the demonstrated method, set \`Config.DepthMode.RAW_DEPTH_ONLY\`, optionally \`Config.FocusMode.AUTO\`, configure the session, then resume. The alternative \`AUTOMATIC\` mode also exposes raw depth on supported devices, but additionally computes full depth. **Do not infer every ARCore-compatible device supports Depth.**

\`\`\`java
if (!session.isDepthModeSupported(Config.DepthMode.RAW_DEPTH_ONLY)) {
    // Disable this feature / display a compatibility message.
    return;
}
Config config = session.getConfig();
config.setDepthMode(Config.DepthMode.RAW_DEPTH_ONLY);
config.setFocusMode(Config.FocusMode.AUTO);
session.configure(config);
// Continue normal session lifecycle, e.g. session.resume().
\`\`\`

### DEP-RAW-02: Acquire 16-bit depth and confidence safely

For a tracking \`Frame\`, acquire \`frame.acquireRawDepthImage16Bits()\` and \`frame.acquireRawDepthConfidenceImage()\`. Java Raw Depth returns sparse little-endian \`HardwareBuffer.D_16\` depth in **millimeters** and a matching Y8 confidence image. A zero depth sample means invalid/unavailable. Confidence values run 0 to 255; normalized confidence is \`(confidenceByte & 0xff) / 255.0f\`. \`NotYetAvailableException\` is normal early in a session/without enough depth observations. Both \`Image\` resources must be closed on all paths, including if the second acquisition fails. \`RAW_DEPTH_ONLY\` is the exact mode illustrated by this codelab. Selected image timestamps and camera frame timing must be kept explicit when integrating observations over time.

\`\`\`java
Image depth = null;
Image confidence = null;
try {
    depth = frame.acquireRawDepthImage16Bits();
    confidence = frame.acquireRawDepthConfidenceImage();
    // Decode and unproject within this scope.
} catch (NotYetAvailableException e) {
    // Retain a non-fatal waiting/fallback UI state.
} finally {
    if (confidence != null) confidence.close();
    if (depth != null) depth.close();
}
\`\`\`

### DEP-RAW-03: Unproject to camera and world coordinates

The source scales \`camera.getTextureIntrinsics()\` to depth resolution (focal lengths \`fx, fy\`, principal point \`cx, cy\`). This is sample-specific alignment: validate aspect, orientation, crop and per-frame timebase on actual device before generalizing.

For depth pixel \`(x,y)\`, \`d = unsigned_uint16_mm / 1000.0f\`, convert camera image into right-handed OpenGL-like camera coordinates:

\`\`\`text
Xcamera = d * (x - cx) / fx
Ycamera = d * (cy - y) / fy
Zcamera = -d
Pworld = T_world_from_camera * vec4(Xcamera, Ycamera, Zcamera, 1)
\`\`\`

**Geometric meaning:** \`d\` is the magnitude of depth along **camera Z**, not radial Euclidean camera-to-point distance. The old codelab derives \`T_world_from_camera\` from \`cameraPoseAnchor.getPose().toMatrix\`. For ephemeral per-frame reprojection use a same-frame camera \`Pose\` matrix instead of allocating a new tracked \`Anchor\`; if accumulating world geometry across frames, implement deliberate anchor/relocalization and coordinate-frame management.

### DEP-RAW-04: Visualize 3D points (Part 2)

The source stores four \`float\` fields per point: \`x, y, z, confidence\`. \`DepthRenderer\` initializes an OpenGL ES \`GL_ARRAY_BUFFER\`, reallocates on growth with \`glBufferData(..., GL_DYNAMIC_DRAW)\`, uploads using \`glBufferSubData\`, and draws \`GL_POINTS\` with a model-view-projection matrix. The sample's point size is \`5.0f\` pixels; \`glUniform1f(pointSizeUniform, 5.0f)\`. It colors points by **world-space Y HEIGHT**, normalizing Y from **-2.0 to +2.0 meters**, not by radial camera distance. The tutorial's illustrative captions that call it a depth/distance colormap must not override the actual \`depth_point_cloud.vert\` code.

**Optimization:** If the goal is only a screen-space depth overlay, avoid unnecessary depth->world->screen roundtrip. The world-space conversion is justified here because later processing compares points to ARCore world-space planes and computes clusters.

### DEP-RAW-05: Filter confidence, depth-Z, and planes (Part 3)

Source-specific demonstration parameters:

| Parameter | Value | Scope / meaning |
|---|---|---|
| \`DepthMode\` | \`RAW_DEPTH_ONLY\` | Native Android session |
| Source raw depth unit | millimeters, unsigned 16-bit; \`0\` invalid | Java \`acquireRawDepthImage16Bits\` |
| Confidence | uint8 \`0..255\`, normalized \`0..1\` | \`acquireRawDepthConfidenceImage\` |
| Confidence gate | \`confidenceNormalized >= 0.3\` | Illustrative threshold, not Google universal default |
| Depth limit | \`depthMeters <= 1.5\` | Camera-axis Z magnitude, not full Euclidean radius |
| Approx. sample cap | \`20,000\` | Uniform XY subsampling target; algorithm needs capacity correction |
| Plane threshold | \`abs(signedDistance) <= 0.03\` m invalidates | Infinite-plane distance, not actual bounded polygon |
| Grid cell size | \`0.02\` m | Voxel size for sample connected-component clustering |
| Min cluster occupied cells | \`1\` | Sample constant; very susceptible to noise |
| OpenGL point size | \`5.0f\` px | Sample viewport rendering |
| Height shader range | \`[-2,+2]\` m | Colors by world-space Y, not camera distance |
| Suggested scan | >=10 seconds | Instructional device-test suggestion |

For tracked, unsubsumed planes, get \`plane.getCenterPose()\` and normal \`planePose.getTransformedAxis(1, 1.0f, normal, 0)\`. For world point \`p\`, signed distance to plane point \`p0\` is \`n · (p-p0)\`. Invalidate samples with absolute distance <=0.03 m by zeroing x/y/z/confidence. **Limitation:** This treats each tracked plane as mathematically infinite. Points near the extension beyond a physical plane can be removed; constrain to plane polygons/extent if correctness matters.

### DEP-RAW-06: Detect candidate clusters

\`PointClusteringHelper\` creates a 3D occupancy grid with 0.02 m cells over the valid pointcloud bounding box, marks occupied cells, then runs a recursive six-connected-neighbor depth-first search. Each connected cluster becomes an axis-aligned bounding box (\`AABB\`); \`BoxRenderer\` draws it. This is a **toy geometry segmentation**, not object recognition or robust object tracking. It contains no learned labels, semantic classes or stable object association.

The codelab explicitly suggests DBSCAN, GMM and Mean Shift as more sophisticated alternatives. Do not imply those alternatives are already implemented.

## Source-verified code issues and correction decisions

The checks below were made against the **archived \`part3_completed\` repository source**, not by compiling Android. Mark defects as static/source-code-reviewed with a proposed correction, not device-verified.

**ISSUE-01 - New tracked Anchor on every frame.** \`RawDepthCodelabActivity.onDrawFrame()\` calls \`DepthData.create(frame, session.createAnchor(camera.getPose()))\` every frame and does not \`detach()\` the temporary anchor. Google's Session/Anchor API documents ongoing processing costs and resource exhaustion from unneeded anchors. **CORRECT:** for same-frame reprojection, use \`camera.getPose().toMatrix(...)\` directly; create long-lived anchors only when persistent stability is required and detach on teardown. World coordinates across frames are not directly immutable.

**ISSUE-02 - Unsigned depth read via signed Java short.** Source \`int depthMillimeters = depthBuffer.get(y * depthWidth + x);\` sign-extends Java's signed \`short\`. D_16 is **unsigned**, so values >=32768 mm would become negative and corrupted. **CORRECT** \`int depthMillimeters = depthBuffer.get(index) & 0xFFFF;\`, then handle zero. Existing source's 1.5 m gate hides most manifestations, but it remains a correctness defect.

**ISSUE-03 - Subsample destination undersized.** The source allocates \`(width / step) * (height / step) * 4\` floats using integer floor division, while loops sample x/y with \`x += step; y += step\`, taking **ceiling** counts. Static arithmetic example: \`321x241\` pixels, \`step=2\` -> allocated **19,200** points, potential **19,481** sample positions, a shortfall of **281** points. If enough source pixels are valid, a \`BufferOverflowException\` is possible. **CORRECT:** allocate using \`ceil(width/step)*ceil(height/step)*4\` or a dynamically sized buffer.

**ISSUE-04 - FloatBuffer limit not set to actual written count.** After \`FloatBuffer.allocate(capacity)\`, \`points.rewind()\` resets the position but does **not** reduce \`limit\` to used sample count. The \`DepthRenderer\` therefore reads potentially unwritten trailing entries as zero-valued points and uploads them. **CORRECT:** after all \`put\` calls, invoke \`points.flip()\`, not only \`rewind()\`, so remaining=actual written length.

**ISSUE-05 - Image resources not exception-safe.** The sample closes \`depthImage\` and \`confidenceImage\` after conversion; exceptions while acquiring the second image or during conversion bypass closes. **CORRECT:** try/finally or try-with-resources for both images, including partial acquisitions.

**ISSUE-06 - Camera/timebase/intrinsics assumptions.** Sample copies little-endian buffers and indexes raw D_16 as \`y*depthWidth+x\`, assuming tight packing; it scales texture intrinsics to depth width/height. **VALIDATE:** per-plane row/pixel stride, crop, rotation and aspect on target devices; use platform-documented coordinate transforms. Any raw depth image can be reprojected from an earlier observation; do not treat each \`Frame\` as independent geometry evidence. Preserve \`getTimestamp()\` checks when accumulating.

**ISSUE-07 - Inconsistent shader description.** The source says variously that points are colored by proximity/depth, while \`depth_point_cloud.vert\` explicitly sets \`normalizedHeight=(a_Position.y - (-2.0)) / 4.0\`. **REFINE:** document the shader as world-height colorization.

**ISSUE-08 - Dense occupancy grid and recursion risks.** \`PointClusteringHelper\` allocates \`boolean[][][]\` spanning all point bounds, uses a six-neighbor recursive DFS, and sets \`MIN_CLUSTER_ELEMENTS=1\`. A few outlier points can inflate memory; large connected clusters can exhaust the call stack; single cells become false-positive objects. **CORRECT for production:** bounded sparse voxel hash or spatial index, iterative component search, minimum occupied-cell count and temporal consistency.

**ISSUE-09 - Grid max-bound indexing.** Grid counts are \`ceil((max-min)/0.02)\` but direct voxel index is \`floor((value-min)/0.02)\`. A point exactly on the maximum extent at a whole number of cells can map to index==count (out of bounds). **CORRECT:** allocate inclusive end cell or clamp the index and handle floating-point epsilon. Test synthetic exact-bound points.

**ISSUE-10 - Unbounded plane suppression.** The plane filter tests signed distance to a plane's supporting infinite surface but does not use polygon/extent limits. **REFINE:** plane-polygon checks or spatial clipping for production segmentation. Existing points are invalidated by zeroing confidence; do not mistake this for a physical measurement of absent geometry.

**ISSUE-11 - Object identification overclaim.** Cluster AABBs can highlight connected 3D geometry, but the sample does not identify cups, microphones, or pillows by category. **KEEP** the sample's intended outcome as \`candidate object-of-interest segmentation\`.

## Version and technical conflicts

- **Old Java 16-bit vs v1.56 NDK float meters:** Google's ARCore v1.56 release notes add C/NDK \`AcquireDepthImageMeters\` and \`AcquireRawDepthImageMeters\` float-meter representations. These are **not** substitutes for the Java 1.31 source's \`acquireRawDepthImage16Bits\`, and compiled API signatures/format ownership require independent verification. Never mix millimeters and float meters.
- **Raw vs Full:** \`RAW_DEPTH_ONLY\` yields sparse raw depth with confidence, while \`AUTOMATIC\` can provide full smoothed/interpolated depth AND raw. Full depth is useful for continuous screen-space occlusion; raw is preferred for sample geometry analysis where valid and sufficiently confident.
- **Android SDK 28 target:** \`compileSdkVersion 28\`/\`targetSdkVersion 28\` and \`com.android.support:*\` reflect historical code. For a new app, choose and pin a current Android/ARCore Gradle compatibility matrix, inspect merged manifest and test device support. Do not bump all dependencies blindly.
- **Color labels:** codelab descriptive image captions conflict with shader. Preserve the code-level height mechanism instead of repeating the caption as technical truth.

## Atomic KB changes (proposed, not yet written to skill registries)

| Decision | Intended addition/revision | Parent |
|---|---|---|
| KEEP | Raw 16-bit depth, confidence, camera-axis Z, close/NotYetAvailable, timestamps | Existing SK-012 KU-053/054/056/057/198 |
| METHOD | 16-bit depth -> camera intrinsics -> world-space XYZ+confidence cloud | SK-012 |
| METHOD | GPU GL_POINTS visualization with world-height colormap | SK-012 |
| METHOD | 0.3 confidence + 1.5m Z + 0.03m plane suppression | SK-012 |
| METHOD | 0.02m 6-connected voxel components -> AABBs | SK-012 |
| CORRECT | Unsigned short; ceil point-count allocation; flip buffer; exception-safe images | SK-012 |
| OPTIMIZE | No per-frame camera anchor leak; avoid extra image/world/screen conversions | SK-012, CONNECT SK-005 |
| VERSION | ARCore 1.31, SDK 28/support libs vs 2026 ARCore and NDK float depth additions | SK-012, CONNECT SDK release delta |
| REFINE | Shader actually colors world-height, not distance | SK-012 |
| QUESTION | Current Android API pin, packing/strides, timebase, plane-polygon boundaries, voxel QA | SK-012 research queue |

The **separate packaged HAI ARcore canonical source/skill/atomic registries were read but not edited**; that integration requires migration and \`scripts/validate_kb.py\`. The GitHub document is the per-source analysis layer, not a duplicate canonical KB.

## Proposed hardware / engineering acceptance tests (not executed)

1. Pin an actual compatible Android Studio/Gradle/JDK/ARCore dependency set; install and run on a Depth-capable Android device. Explicitly gate unsupported devices.
2. Verify raw image format, each plane's row/pixel stride, little-endian unsigned depth and confidence alignment for portrait and landscape.
3. Verify \`0\` depth pixels produce invalid points; >32767 mm synthetic values are decoded as unsigned correctly; inspect actual physical depth in 0.5–5 m range.
4. Use synthetic \`321x241\` image with step=2; ensure point buffer allocates at least 19,481 point positions and \`flip()\` limits used output.
5. Verify \`NotYetAvailableException\` and second-acquisition failure close all images; no lingering camera anchors across a 10-minute scan.
6. Visualize 3D point cloud from successive frames; compare camera-space/world-space alignment against a reference plane in multiple orientations.
7. Sweep threshold values 0.1/0.3/0.5/0.7/0.9, distance limit and 3cm planarity gate; record retained-point counts and detection stability, not just screenshots.
8. Use synthetic voxel edge coordinates exactly at min and max, empty samples, isolated single voxels and large continuous clusters; verify no out-of-bounds, stack overflow, or unbounded memory.
9. Validate object AABBs on floor, table, wall and patterned/blank surface. Measure false positive and negative rates. Compare at least one production-grade clustering approach if application requires it.
10. Profile CPU/GPU frame time and allocations under long repeated scans; record device, firmware/OS, ARCore version, display orientation, temperatures and test evidence.
11. Preserve camera permission/privacy controls. Any extension for Azure Kinect RGBD requires a **separately specified** native Windows provider; this Android source is not a Kinect driver.

## Provenance (original and live official docs)

- Primary Google codelab: https://codelabs.developers.google.com/codelabs/arcore-rawdepthapi
- Archived source: https://github.com/google-ar/codelab-raw-depth-api
- Sample DepthData: https://github.com/google-ar/codelab-raw-depth-api/blob/main/part3_completed/src/main/java/com/google/ar/core/codelab/rawdepth/DepthData.java
- Sample activity: https://github.com/google-ar/codelab-raw-depth-api/blob/main/part3_completed/src/main/java/com/google/ar/core/codelab/rawdepth/RawDepthCodelabActivity.java
- Sample cluster helper: https://github.com/google-ar/codelab-raw-depth-api/blob/main/part3_completed/src/main/java/com/google/ar/core/codelab/common/helpers/PointClusteringHelper.java
- Sample vertex shader: https://github.com/google-ar/codelab-raw-depth-api/blob/main/part3_completed/src/main/assets/shaders/depth_point_cloud.vert
- Current Java Raw Depth guide: https://developers.google.com/ar/develop/java/depth/raw-depth
- Java Frame API: https://developers.google.com/ar/reference/java/com/google/ar/core/Frame
- Java DepthMode API: https://developers.google.com/ar/reference/java/com/google/ar/core/Config.DepthMode
- Anchors and tracking costs: https://developers.google.com/ar/develop/anchors
- ARCore release deltas: https://developers.google.com/ar/whatsnew-arcore

**Verification boundary:** all code has been source-inspected and the sample count example arithmetic was exercised offline. The Android sample has **not** been compiled, installed, run or tested against real depth/plane observations; no HAI AR Studio browser dependency or behavior is changed.
