# HAI KNOWLEDGE — Niantic Spatial SDK (NSDK): Depth, Occlusion, Meshing, Warping and Model Preloading

**Source analysis reviewed:** 2026-12-01.  
**Intended KB:** Spatial reconstruction and real-world compositing.  
**Platform:** Niantic Spatial SDK (NSDK), primarily Unity + AR Foundation; native Swift and Kotlin depth/occlusion have different rendering responsibilities.  
**Version evidence:** Current Niantic feature/occlusion/meshing pages display **4.5.0**; the detailed *Interpolated Depth* tutorial displays **4.1.0**, the model-preloading guide examined displays **4.4.0**, and other pages may display distinct release labels. The **SDK is not installed here**; compatibility of the specific scripts with a pinned project remains to be established.  
**Runtime verification:** None. Source review and API-reference lookup only; no Unity compilation, physical device, camera, or performance benchmark.  
**Role:** An individual SOURCE ANALYSIS and candidate SK/KU delta, **not** a claim that HAI ARcore's installed canonical registries have been modified.

## 1. Source record / provenance

Treat the user's 2026-12-01 pasted multi-document collection as input text. Reconcile its distinct topic-specific official Niantic source pages, not as one undifferentiated SDK feature:

| Local source label | Official source / URL | Content | Version context and limitation |
|---|---|---|---|
| NSDK-SRC-01 | https://www.nianticspatial.com/docs/nsdk/features/depth/ | LiDAR vs neural depth, float32 meters, temporal warp | Current feature documentation; exact API values and metric geometric semantics must be checked for target platform |
| NSDK-SRC-02 | https://www.nianticspatial.com/docs/nsdk/features/occlusion/ | Dynamic / mesh / blended occlusion and playback comparisons | Feature page 4.5.0 when reviewed; approximate outdoor range is vendor guidance, not measured guarantee |
| NSDK-SRC-03 | https://www.nianticspatial.com/docs/nsdk/features/meshing/ | Triangle mesh, chunk update flags, semantic filtering, experimental LOD | Feature page 4.5.0; chunk management API signatures unspecified in pasted text |
| NSDK-SRC-04 | https://www.nianticspatial.com/docs/nsdk/how-to/ar/depth/adding_depth/ | Unity AROcclusionManager setup and Environment Depth Mode | Page 4.5.0; Unity project/provider versions unpinned |
| NSDK-SRC-05 | https://www.nianticspatial.com/docs/nsdk/how-to/ar/depth/display_depth/ | Unity RawImage + FitDepth shader, display matrix | Retrieved via vendor indexed page; some URL variants have moved; exact shader is not duplicated here |
| NSDK-SRC-06 | https://www.nianticspatial.com/docs/nsdk/how-to/ar/depth/interpolated_depth/ | NsdkOcclusionExtension.DepthTexture and DepthTransform, projective UVs | Detailed page displays 4.1.0; verify the API in pinned NSDK |
| NSDK-SRC-07 | https://www.nianticspatial.com/docs/nsdk/how-to/ar/adding_occlusion/ | Unity AROcclusionManager/ARMeshManager setup, extension stabilization | Current 4.5.0 page; actual graphics pipeline and supported mode must be tested |
| NSDK-SRC-08 | https://www.nianticspatial.com/docs/nsdk/how-to/ar/meshing/adding_meshing/ | ARMeshManager, Nsdk Meshing Extension, and mesh tuning | Some indexed tutorial revisions 4.1.0; numbers in tuning examples are not defaults |
| NSDK-SRC-09 | https://www.nianticspatial.com/docs/nsdk/how-to/ar/use_model_preloading/ | IModelPreloader, model caching/registering and loader order | Reviewed page 4.4.0; API may differ in future versions |
| NSDK-SRC-10 | https://www.nianticspatial.com/docs/api/unity/NianticSpatial.NSDK.AR.Occlusion.NsdkOcclusionExtension/ | DepthTexture, DepthTransform, TargetFrameRate and stabilization API properties | Direct class reference, signatures still require package-version compilation |
| NSDK-SRC-11 | https://www.nianticspatial.com/docs/api/unity/NianticSpatial.NSDK.AR.Utilities.Preloading.IModelPreloader/ | Cache status, DownloadModel, CurrentProgress, RegisterModel, Dispose | Official API class reference; no local binary test |

Do not allocate permanent numbered source IDs until checking the full canonical source registry; this analysis may be associated with multiple independently registered source IDs because the supplied text contains multiple distinct documents.

## 2. Canonical deduplication and skill boundaries

- **SK-012 KEEP/EXPAND:** depth acquisition, formats, camera mapping, use for occlusion, diagnosis, NSDK-specific methods. Existing Google Raw Depth and Geospatial Depth remain separate provider implementations and units; do not merge their native pixel formats.
- **SK-007 CONNECT:** depth display overlay, pose/UV misalignment, missing models, runtime performance, failure recovery.
- **SK-010 CONNECT:** semantic segmentation used to include/exclude regions in a mesh; existing Google outdoor Scene Semantics does NOT establish NSDK semantic class parity.
- **SK-011 CONNECT:** NSDK Playback is a vendor-specific playback path, not proof of compatibility with Google ARCore's Recording/Playback dataset formats or OBS audiovisual files.
- **Candidate **new skill**:** "Reconstruct and Maintain Dynamic Environment Mesh" (provisionally **SK-026**, subject to registry collision/approval). A live triangle mesh with chunk updates/colliders is a materially different output than retrieving a depth image or detecting planes. Do not silently claim that SK-026 was added to the existing packaged skill.
- **METHOD under SK-012:** NSDK neural-awareness model preloading, since it changes the readiness/lifecycle of depth/occlusion/semantics; for reusable cross-feature infrastructure it could later become a separate operational skill if the canonical architecture warrants it.
- **HAI AR Studio boundary:** Windows 11 browser React/Three.js/MediaPipe/Kinect/OBS does not execute Niantic Unity or native iOS/Android SDK code. An optional mobile/Unity scene provider must have its own approval, build, licensing and device benchmarks. No new NPM or Gradle dependencies are authorized by this research note.

## 3. Operational concepts, decisions and values

### 3.1 Depth source and data representation

Niantic states it can use device LiDAR when supported/configured; otherwise NSDK infers depth through an on-demand neural model. NSDK depth may be lower resolution than RGB. It provides CPU-accessible **float32** depth values in **meters**, with orientation-agnostic image layout requiring image-to-display mapping. Associated inference-time camera pose is used for temporal warping/reprojection.

**Format caveat:** this is not Google's historical Android Java Raw Depth (unsigned **uint16 millimeters** plus Y8 confidence). Google's later C/NDK depth float-meter APIs are also distinct from NSDK's provider/API; do not swap their buffers or assume identical image layout, invalid-pixel conventions, Z-vs-radial depth semantics, or timebases.

**Not established by these current sources:** exactly whether the NSDK metric value means optical-axis Z or Euclidean ray length in every native platform, invalid/NaN pixel encoding, per-platform CPU buffer ownership, row stride/pixel stride, conversion between inferred/physical depth, confidence availability, and frame synchronization guarantees. Test/document before geometry computations.

### 3.2 Occlusion mode rule

| Mode | Source-stated advantage | Drawback | Correct use |
|---|---|---|---|
| Instant Dynamic | Responsive to moving people and pets | Noisy and may over/under-occlude mesh geometry | Fast movement and simple scenes |
| Mesh-based | Stable geometry averaged across multiple depth/pose frames | Updates more slowly, weak for moving objects | Stationary furniture, architecture, static props |
| Instant + mesh-blended stabilization | Combines current depth and rendered mesh-depth texture, suppresses flickering and Z-fighting | Extra render/compute load | Higher-quality Unity scenes after profiling |

Niantic claims useful outdoor occlusion around **12–15 m** in certain conditions vs typical LiDAR degradation beyond **~8 m**. This is **SOURCE-STATED vendor guidance, not a validated range guarantee**. Depth quality depends on lighting, scene geometry, device, camera and inference mode. For purely LiDAR Apple live AR, built-in AR Foundation may suffice. Niantic claims Unity and native Swift/Kotlin availability; **Unity** ships built-in occlusion components, whereas Swift/Kotlin apps must integrate returned depth into their renderers.

### 3.3 Unity Environment Depth Mode is not identical to AR Foundation naming

- **Medium:** Niantic MultiDepth balance of speed and quality.
- **Best:** modified MultiDepth Anti-Flicker, uses prior depth frame for more stable inference.
- **Fastest:** smaller/faster model, possible quality reduction.
- **Temporal Smoothing** control: **not supported** as a standard AR Foundation toggle under NSDK, because the Best model has its own internal history; that does NOT eliminate NSDK **DepthTransform** reprojection or meshing stabilization, which are separate.
- **Human Segmentation:** unused in this integration; use NSDK Scene Segmentation when semantically classifying scene regions, but no assumption that this substitutes for MediaPipe person matting.
- **Occlusion Preference Mode:** choose No Occlusion to disable depth-based occlusion, within the context described by Niantic.

### 3.4 Environment meshing mechanism

Depth + tracked poses are integrated into dynamically updated triangle geometry. A mesh comprises vertices, triangle indices (3 per face) and normals. NSDK partitions volume into spatial blocks and returns chunk IDs plus changed/updated flags; fetch/rebuild only changed chunks to avoid reuploading all geometry. Unity AR Foundation uses **ARMeshManager** and the optional **Nsdk Meshing Extension**. A mesh collider requires correct generated mesh/collider setup (not automatically guaranteed merely by enabling depth).

**Mesh filtering:** use NSDK Scene Segmentation (with appropriate AR Semantic Segmentation Manager in the Unity guide) and allow/block lists (e.g. only ground; suppress sky). Semantic labels and confidence are SDK-specific; avoid conflating with Google ARCore's 11 outdoor classes.

**Experimental LOD:** more distant spatial blocks may use coarser levels and nearby ones finer detail. Preserve version and experimental status; do not claim the topology/mesh object IDs remain stable without testing.

### 3.5 Preload dependencies and model lifecycle

Neural awareness features may download model data at first activation. Cache it in an initialized NSDK runtime **before enabling the managers/features** that need it.

Source sequence:
1. Initialize Unity AR Foundation/NSDK loader; inspect `XRGeneralSettings.Instance.Manager.isInitializationComplete`.
2. Avoid an already-active AR awareness Manager that automatically starts model download.
3. Call `ModelPreloaderFactory.Create()` when available; if null, defer until loader/session is ready.
4. For the chosen exact model mode, `ExistsInCache(DepthMode.Medium)`.
5. If absent, call `DownloadModel(DepthMode.Medium)`; this is asynchronous and **must** be paired with `CurrentProgress(mode, out progress)` and status handling.
6. Only once model caching succeeded, activate the related awareness feature. Decryption/model initialization latency may remain.
7. For a controlled local model: `RegisterModel(DepthMode.Medium, filepath)`; maintain readable file path for the session and re-register on each new session. SDK model overrides are not persisted between sessions.
8. Own and release `IModelPreloader` resources according to its documented `IDisposable` lifecycle.

**Version nuance / unresolved:** the page says preload after XR/loader initialization **and before awareness managers start**, but also says its APIs are available after Niantic Spatial AR session has started. Do not equate "XR loader ready", "session initialized" and "awareness manager active". Validate a staged scene on the pinned NSDK version and verify whether manager activation pre-empts the cache operation.

## 4. Reproducible Unity procedures (source-derived; not compiled)

### NSDK-DEP-01: Native NSDK depth via AROcclusionManager

1. Create a Unity AR Foundation project with the target NSDK XR loader/provider correctly enabled.
2. Add `AROcclusionManager` to the AR Camera; set `Environment Depth Mode` as Medium, Best or Fastest based on the desired inference behavior.
3. Confirm camera permissions and an operational AR session; on device check whether depth is actually provided rather than assuming support from installation.
4. Read `_occlusionManager.environmentDepthTexture` and check for null. CPU depths are also vendor-documented, but the provided tutorial's property is a Unity texture path; do not equate it with a directly writable CPU float32 array.
5. Align source depth to the viewport orientation/crop using the correct display transform; maintain a display-only fallback while textures are absent.
6. For debugging, use `UI > Raw Image`, material using `Unlit/DepthFit`, and camera-compatible shader. Assign component references and update the view-specific transform each frame.
7. Verify camera/depth edge alignment in portrait/landscape and orientation changes. This **does not automatically enable real-object occlusion** for virtual scene materials.

### NSDK-DEP-02: Display latest depth with affine display transform

`FitDepth` obtains the current `environmentDepthTexture`, assigns it to a fullscreen `RawImage`, and supplies `_DisplayMatrix` composed of translate/scale/rotate/translate based on texture dimensions, `Screen.width`, `Screen.height` and `Screen.orientation`. In the source's nonwarped shader, the matrix transforms UVs via `.xy`; sample uses a depth color ramp from **0 to 8 meters**. **Always verify** image rotation, camera background crop, mirror state, and provider-specific display transforms; the formula in the example is not universal across camera platforms or mixed AR Foundation versions.

**Visual debug safety:** The example shader uses `fixed depth = tex2D(...).r`, but fixed precision may quantize/truncate meter data on some shader targets. **INFERRED—requires verification:** prefer `float depthMeters = tex2D(_MainTex, uv).r` for meaningful metric range, keep clamp/invalid handling explicit and test on actual GPU.

### NSDK-DEP-03: Display temporally warped depth (projective mapping)

1. Add `NsdkOcclusionExtension` to the AR Camera (version-specific).
2. Set `FitDepth._occlusionExtension` from the scene. In `Update()`, read `DepthTexture` and `DepthTransform`; if no texture, skip rendering or show diagnostic state.
3. Assign `RawImage.texture = DepthTexture`, then `material.SetMatrix(Shader.PropertyToID("_DisplayMatrix"), DepthTransform)`.
4. Shader vertex pass computes `float3 uvw = mul(_DisplayMatrix, float4(v.uv, 1, 1)).xyz`.
5. Shader fragment pass derives `float2 uv = uvw.xy / uvw.z`, **with validity handling** for very small or zero `uvw.z` and out-of-range UV. Sample the depth texture once with the combined display+warp transform.
6. The source suggests a **1 FPS inference target only to reveal interpolation visually**, not for shipped experiences. Do not assume that warping creates new measured geometry or fixes newly revealed occluded surfaces.

**Distinguish three mechanisms:** Best-mode anti-flicker inference = network/model temporal stabilization; `DepthTransform` = camera-pose-space reprojection; Mesh-Blended Occlusion = compositing current depth and mesh-rendered depth. They are not interchangeable toggles.

### NSDK-OCC-01: Select dynamic, mesh, or stabilization

- Dynamic: use `AROcclusionManager` depth-based occlusion.
- Mesh-only: use an `ARMeshManager` and an `AROcclusionManager` with Occlusion Preference Mode = No Occlusion per vendor instructions; assign an invisible/depth-only occluding mesh material/renderer strategy. **Caution:** vendor example suggests disabling component or using shader to hide meshes. Disabling an entire update manager may stop mesh updates; confirm behavior and prefer a verified renderer-only visibility method when updates are required.
- Blended (Unity only): attach `NsdkOcclusionExtension` and enable Occlusion Stabilization; profile GPU extra passes, alignment, static/dynamic edge artifacts and playback.
- When available, choose `Preferred Occlusion Technique` Automatic, Z Buffer, or Occlusion Mesh by platform-specific pass-through architecture; do not hard-code an unsupported technique.

### NSDK-MESH-01: Create and consume environment mesh

1. Add `ARMeshManager` and its chosen Mesh Prefab (renderer/collider), under the correct XR Origin hierarchy for the pinned AR Foundation release.
2. With NSDK provider enabled, verify dynamic mesh generation and real-world geometry alignment while moving.
3. Iterate changed mesh chunks only. Rebuild the appropriate mesh/collider from its updated vertices, triangle index arrays and normals. Track identity, remove stale blocks and avoid updating every mesh unconditionally.
4. Optional: attach `Nsdk Meshing Extension` alongside `ARMeshManager` for frame rate, fusion/voxel, distance, decimation, cleanup, semantics and LOD controls.
5. For semantic filtering enable associated segmentation manager, then allowlist/blocklist desired classes; test unsupported/low-confidence classes.
6. Experimental LOD should be tested for holes/cracks/collider discontinuities when moving between near/far levels.

**Tuning example (Niantic's optional guide, NOT defaults):** Target Frame Rate **20**, Maximum Integration Distance **40**, Voxel Size **0.05**, Mesh Block Size **1.4**, Mesh Culling Distance **40**, Enable Mesh Decimation **true**; the guide warns that a larger ARMeshManager Concurrent Queue Size may be required, adding CPU/GPU demand. Do not treat these numbers as universal targets.

## 5. Major version/platform conflicts and safety caveats

| Issue | Evidence position | Decision |
|---|---|---|
| NSDK current 4.5 vs 4.1/4.4 tutorial pages | Feature docs show 4.5.0, Interpolated Depth tutorial 4.1.0, Preloading tutorial 4.4.0 | Version-tag and compile each script against selected package; no blanket API compatibility assumed |
| NSDK depth vs ARCore Java Raw Depth | NSDK float32 meters vs ARCore uint16 millimeters | Separate provider-specific formats and coordinate/timebase adapters |
| NSDK neural depth vs ARCore Depth | Different vendors, models, configurations | Compare only verified outputs; no drop-in algorithm/API equivalence |
| NSDK depth vs LiDAR | Vendor supports both paths where available | Device/runtime-dependent quality, not unconditional hardware availability |
| Native Swift/Kotlin vs Unity | Vendor says Swift/Kotlin receive depth and implement their own renderer occlusion | Do not copy Unity component recipes into native implementations |
| NSDK Playback vs Google ARCore dataset playback vs OBS | Different vendor formats and goals | Do not imply interchangeability; OBS captures finalized production audiovisual output |
| NSDK mesh semantic filtering vs ARCore Scene Semantics | Different category sets/payloads | Normalize only via explicit provider mapping |
| `DepthFit` shader precision | The user's sample uses `fixed` for metric depth | Measure numeric precision; use float in corrected production prototype when appropriate |
| `DepthTransform` singularities | Homogeneous divide by z can fail if z≈0 | Add clip/validity gate and out-of-range sampling policy |
| Preloading init order | Loader ready, session begun, managers inactive are distinct states | Prototype staged loader lifecycle on device before declaring a universal sequence |
| Model package/license/account | Vendor download page says a Scaniverse business account is required for NSDK access | Check account rights, project authentication, model redistribution, data privacy and deployment terms before adopting |

## 6. Troubleshooting playbook

| Symptom | Likely cause / test | Corrective action |
|---|---|---|
| Black depth overlay | Null texture, manager/provider not active, failed model download | Check XR initialization, `environmentDepthTexture`, camera permission and model cache |
| Depth flipped/offset after rotation | Display transform/crop/mirror incorrect | Recheck aspect, orientation and vendor `DepthTransform` or display matrix |
| Warped depth flickers or slides | Stale inference pose/time, shader UV mapping or disocclusions | Compare depth pose/timestamps, verify homogeneous normalization, examine invalid edges |
| Metric depth looks saturated | `fixed` shader precision and 0–8 m normalization | Sample as float; histogram raw depth; adjust visualization range |
| Static object edges shimmer | Instant depth noise | Try Best/mesh/stabilization after frame-time measurement |
| Moving person poorly occludes | Mesh updates too slowly | Prefer instant depth, handle dynamic agent mask separately if needed |
| Geometry suddenly disappears | Semantic filters, LOD transition, chunk deletion or culling | Inspect chunk IDs/update flags, semantics allow/block and culling |
| Mesh is a memory hog | Large block integration range, dense voxels, full mesh uploads | Use chunk deltas, decimation, LOD, bounded integration and profile |
| First launch stalls | Neural weights downloaded at first activation | Preload before awareness start; show progress, retry and offline fallback |
| Preloading `Create()` returns null | XR/NSDK loader or native session not ready | Defer initialization; log lifecycle state; don't activate managers prematurely |
| Local model override missing next launch | Registrations are session-scoped | Register again for each new session and keep file accessible |

## 7. Proposed atomic units for canonical KB migration

Do not assign permanent KU IDs here. These names/actions are **candidate delta items**, not duplicates of existing ARcore raw-depth or geospatial entries.

| Unit | Category / action | Evidence | Target |
|---|---|---|---|
| NSDK-D01 | depth method: float32 meters, LiDAR/neural, CPU buffer and display transform | SOURCE-STATED | SK-012 |
| NSDK-D02 | method: DepthTransform display+projective interpolation with homogeneous divide | SOURCE-STATED | SK-012 |
| NSDK-D03 | decision: Medium/Best/Fastest and lack of separate temporal smoothing | SOURCE-STATED | SK-012 |
| NSDK-O01 | decision: dynamic/mesh/stabilized occlusion and platform scope | SOURCE-STATED | SK-012 |
| NSDK-O02 | workflow: AROcclusionManager, extension, ARMeshManager modes | SOURCE-STATED | SK-012 + candidate SK-026 |
| NSDK-M01 | outcome: reconstructed triangle meshes with chunk delta IDs/flags | SOURCE-STATED | candidate SK-026 |
| NSDK-M02 | method: semantic mesh filtering allow/block lists | SOURCE-STATED | candidate SK-026; CONNECT SK-010 |
| NSDK-M03 | method: experimental distance-based mesh LOD | SOURCE-STATED | candidate SK-026 |
| NSDK-M04 | optimization: only changed chunk geometry/colliders updated | SYNTHESIZED | candidate SK-026 |
| NSDK-P01 | workflow: cache model, poll CurrentProgress, register per-session | SOURCE-STATED | SK-012 (readiness method) |
| NSDK-Q01 | warning: shader metric precision and singular projective coordinate guards | INFERRED; requires tests | SK-007/SK-012 |
| NSDK-Q02 | question: signed depth convention, NaN handling, warp consistency, SDK pin | Not established | Research queue |

## 8. Acceptance tests / required research before claiming production readiness

1. Pin NSDK Unity package **and** Unity Editor/AR Foundation/XR Plugin/URP rendering version, supported Android/iOS phone and NSDK account/license requirements.
2. With explicit camera permission, verify LiDAR mode where hardware supports it and neural fallback on a non-LiDAR device. Inspect float32 depth values, buffer shape, crop, unit and invalid handling.
3. Render a raw depth overlay in all four display orientations, check RGB alignment at near/far edges and under rotation.
4. Render warped `DepthTexture` via `DepthTransform` while camera moves between inference frames; compare to nonwarped baseline; test when projective denominator is near zero.
5. Compare Fastest/Medium/Best inference performance and quality using repeated scene clips. Record median and p95 latency, GPU time, thermal and memory behavior.
6. Test dynamic people/pets vs static chair/table/wall with Instant, Mesh, and Stabilized modes; quantify edge flicker, over/under-occlusion, and behavior when objects newly enter view.
7. Build meshing with collision at multiple scales. Verify chunk create/update/delete lifecycle, normals, coordinate conventions, mesh memory footprint, and distance threshold behaviors.
8. Turn on semantic ground-only / sky blocklists; test class confidence and missing labels; test LOD and decimation transitions.
9. Preload models without active awareness Managers: cold cache, warm cache, failed network, cancelled download, session restart, `RegisterModel` override and disposal. Check the exact initialization-window contradiction in the chosen version.
10. Repeat using playback if supported; never infer native NSDK frame playback compatibility with Google or OBS files.
11. Preserve privacy/security, device-specific licensing and publishing checks. Only migrate confirmed KB claims to verified production procedures after actual device reports are retained.

## 9. Source-to-knowledge decisions

KEEP existing depth units and ARCore source provenance. EXPAND SK-012 with the NSDK implementation methods. CONNECT semantics, tracking, and QA skills. PROPOSE a distinct environment-meshing skill as a new *candidate*, pending canonical registry review. VERSION the 4.1/4.4 tutorials separately from current 4.5 feature docs. QUESTION depth signed semantics, shader and preloader life-cycle assumptions. No packages installed and no direct edit to packaged HAI ARcore skill references was possible or claimed.

**Important:** Source statements are not device benchmarks or proof of a deployed AR application. This file records expert extraction, verification provenance and an implementation test plan only.
