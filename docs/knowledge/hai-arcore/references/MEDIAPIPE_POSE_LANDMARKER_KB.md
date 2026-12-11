# MP-POSE-001 | MediaPipe Pose Landmarker for Body-Tracked AR Effects

**Canonical skill:** SK-021 (ADD, new outcome: articulated body pose rather than face mesh). **Analyzed:** 2026-11-15. **Evidence:** SOURCE-STATED from the supplied Pose Landmarker excerpt [S91] and Google official task [S92]. Integration recipes marked SYNTHESIZED are proposed, not runtime verified. No build/device performance measurements recorded.

## Goal and applicability

Identify person body joints, classify movement through app-defined logic and attach visual effects to an estimated articulated pose in images or videos. Outputs 33 normalized camera-image landmarks per detected pose, 33 3D hip-centered world landmarks per pose (meters), plus optional person segmentation mask. This is *pose estimation*, not a complete skeletal motion-capture rig, volumetric body scan or automatic 3D clothing fit.

**Dependencies:** MediaPipe Tasks model + `@mediapipe/tasks-vision` on Web, camera and user permission, body-visible framing; optional `SK-014` face landmarks for hybrid masks and `SK-018` browser AR only if world-fixed objects are required. Use `AR_MASK_WEB_PIPELINE.md` for combined rendering.

## Output and coordinate model

| API | Exact source-stated contract | Why it matters |
|---|---|---|
| `landmarks` | `NormalizedLandmark[][]`; each pose has 33 points. `x/y` in [0,1], normalized by image width/height; `z` depth relative to midpoint of hips; landmarks may include `visibility`/`presence` [0,1] | 2D video overlay, screen-space limb positions; not metric world position |
| `worldLandmarks` | `Landmark[][]`; 33 points per pose; `x/y/z` expressed in **meters** with **midpoint of hips as origin** | Relative articulated 3D pose; not ARCore world/geospatial coordinate and not directly the AR camera's origin |
| `segmentationMasks` | Optional `MPMask[]` with float32 confidence [0,1] per pixel (source also describes Flutter `ConfidenceMask`) | User silhouette segmentation, compositing/partial occlusion if rendering pipeline implements it |
| `numPoses` | Integer >0, default 1 | Begin with one performer; test multitarget separately |
| `outputSegmentationMasks` | Boolean, default false | Enable only if silhouette processing is needed |
| `minPoseDetectionConfidence` | [0,1], default 0.5 | Control detection sensitivity |
| `minPosePresenceConfidence` | [0,1], default 0.5 | Detect whether pose is present |
| `minTrackingConfidence` | [0,1], default 0.5 | Track continuity threshold |

**Coordinate caution:** Google describes real-world meter units for hip-centered `worldLandmarks`; this does not mean an arbitrary `worldLandmarks` joint can be placed directly into a Three.js/ARCore world without mapping, scale/orientation registration and camera calibration (SYNTHESIZED). Do not equate screen-mirrored landmarks with unmirrored source model input.

## 33 pose keypoints (source table)

| ID | Name | ID | Name |
|---:|---|---:|---|
| 0 | nose | 17 | left_pinky |
| 1 | left_eye_inner | 18 | right_pinky |
| 2 | left_eye | 19 | left_index |
| 3 | left_eye_outer | 20 | right_index |
| 4 | right_eye_inner | 21 | left_thumb |
| 5 | right_eye | 22 | right_thumb |
| 6 | right_eye_outer | 23 | left_hip |
| 7 | left_ear | 24 | right_hip |
| 8 | right_ear | 25 | left_knee |
| 9 | mouth_left | 26 | right_knee |
| 10 | mouth_right | 27 | left_ankle |
| 11 | left_shoulder | 28 | right_ankle |
| 12 | right_shoulder | 29 | left_heel |
| 13 | left_elbow | 30 | right_heel |
| 14 | right_elbow | 31 | left_foot_index |
| 15 | left_wrist | 32 | right_foot_index |
| 16 | right_wrist | | |

These names and indices enable upper-body overlays, pose-to-bone retargeting, limb-angle calculations and activity-specific gesture logic. They are estimates, and confidence/visibility should gate effects.

## Running mode matrix

| Platform | Image / recorded video | Live stream |
|---|---|---|
| Web JS / TS | `runningMode:'IMAGE'` with synchronous `detect`; `runningMode:'VIDEO'` with synchronous `detectForVideo(frame,timestampMs)` | **`VIDEO` plus `requestAnimationFrame`**, skip duplicate `video.currentTime` |
| Android Kotlin / Java | `RunningMode.IMAGE` / `.VIDEO`, synchronous `detect`/`detectForVideo` | `.LIVE_STREAM` async `detectAsync` + listener, may drop incoming frames when busy |
| iOS Swift | `.image` / `.video`, synchronous methods | `.liveStream` asynchronous delegate |
| Python | `IMAGE`/`VIDEO`, synchronous `detect`/`detect_for_video` | `LIVE_STREAM`, `detect_async` + result callback |
| Flutter | `RunningMode.image`/`.video` with `detect`/`detectForVideo` | `.liveStream`, `detectAsync` + `results` stream |

Do not invent a Web `LIVE_STREAM` enum. Native async callbacks/results streams are different from browser synchronous inference.

## Procedure MPP-01 | Run pose detection on live browser camera

**Requirements:** supported browser, consented camera, MediaPipe Tasks Vision WASM files matched to installed version, a hosted `.task` model, 2D/3D renderer. **Status:** source-adapted code sketch, not an executed site.

1. `npm install @mediapipe/tasks-vision`. Pin package version for a real build; host corresponding WASM and task model.
2. Initialize `FilesetResolver.forVisionTasks('/mediapipe/wasm')` using matching files.
3. Create `PoseLandmarker` using `runningMode:'VIDEO'`, `numPoses:1`, `outputSegmentationMasks` only if needed, `delegate:'GPU'` if available.
4. Acquire camera `getUserMedia` after user interaction, `await video.play()`, check ready state.
5. In rAF, process only new camera frames using `detectForVideo(video,performance.now())`. Render landmarks or pose-bound effects; hide or smoothly recover effects when the person is not detected.
6. Shut down camera tracks, renderer and landmarker on exit.

```ts
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
const pose = await PoseLandmarker.createFromOptions(vision, {
  baseOptions: { modelAssetPath: '/models/pose_landmarker_lite.task', delegate:'GPU' },
  runningMode:'VIDEO', numPoses:1, outputSegmentationMasks:false,
});
const video = document.querySelector<HTMLVideoElement>('#webcam')!;
let lastTime = -1;
function tick() {
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.currentTime !== lastTime) {
    lastTime = video.currentTime;
    const result = pose.detectForVideo(video, performance.now());
    // result.landmarks, result.worldLandmarks, optional result.segmentationMasks
    // Update costume/skeleton overlay using confidences and selected coordinate frame.
  }
  requestAnimationFrame(tick);
}
// Start only after getUserMedia() and video.play() have succeeded.
tick();
```

**Verification:** with a full or adequately framed body, shoulder/elbow/wrist and hip/knee/ankle positions follow movement; `worldLandmarks` represent hip-centered motion; any requested person mask aligns with video; no stale skeleton after subject departs. Test portrait/landscape and mirrored previews independently.

## Procedure MPP-02 | Draw/diagnose pose skeleton

Use `DrawingUtils(ctx).drawConnectors(landmarks, PoseLandmarker.POSE_CONNECTIONS)` plus `drawLandmarks(landmarks)` from the Web package. Render to a canvas with the same video crop/aspect, otherwise the skeleton may appear offset. For a wearable effect, choose selected 33 landmarks as attachments and drive a separate rig; per-limb joint visibility, skinning and costume occlusion are application tasks, not Pose Landmarker outputs (SYNTHESIZED).

## Model variants and model card

All bundles use float16. Pose detector input shape: 224 x 224 x 3. Pose landmark input: 256 x 256 x 3. Variants supplied:

- **lite:** `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task`
- **full:** `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task`
- **heavy:** `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task`

Google describes a MobileNetV2-like CNN optimized for on-device real-time pose applications, with BlazePose/GHUM-related modeling. No numeric device latency or accuracy by model variant is established in the supplied excerpt. Select by measured quality/frame time/thermal budget, not by an unverified FPS promise.

## Failure / recovery

| Symptom | Test | Action |
|---|---|---|
| Skeleton absent | Camera permission, body visibility, model URL/creation | Display helpful framing guidance; verify full-body view where required |
| Missing limb or jitter | Per-landmark visibility/presence and frame timing | Hide weak-confidence joints, smooth pose, adjust framing/light |
| Costume offset | Video CSS crop, canvas pixel ratio and mirror parity | Calibrate source image to overlay coordinates before retargeting |
| Incorrect depth/scale | Check `landmarks` vs `worldLandmarks` | Do not use normalized `z` as meters or hip-centered world points as room coordinates |
| Segmentation not returned | `outputSegmentationMasks` setting; provider support | Explicitly request; implement mask lifecycle/renderer carefully |
| Frame stalls | Web processing synchronous; model size and number of tasks | Profile lite/full/heavy, reduce inference cadence, evaluate a worker design |
| Face+body desynchronized | Compare video frame/time presented to both tasks | Drive both from one camera frame/time; synchronize on common render frame (SYNTHESIZED) |

## Open research

- Version-pinned performance/accuracy and GPU compatibility across target Android/iOS browsers.
- Multi-person pose identity persistence, segmentation mask compositing semantics and memory lifecycle by version.
- Exact mapping from hip-centered pose coordinates to user-specific costume armature, joints/skin weights and occlusion.
- Whether Face Landmarker and Pose Landmarker should run sequentially, alternately or inside workers for the target device class.

**Sources:** [S91,S92]. Official guide: https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker .
