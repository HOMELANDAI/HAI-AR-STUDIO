# MP-FACE-001 | MediaPipe Face Landmarker for AR Masks and Facial Expressions

**Canonical skill:** SK-014 (EXPAND / METHOD). **Analyzed:** 2026-11-15. **Evidence:** SOURCE-STATED official Google Face Landmarker task [S90], reinforced by the user-provided source excerpt [S89]. The web camera/3D integration notes marked SYNTHESIZED below are engineering guidance, not device-tested code. **Status:** no browser, Android, iOS, Python, Flutter or model-bundle runtime execution.

## Scope and critical distinction

Implement facial tracking for browser and cross-platform applications using `@mediapipe/tasks-vision` / MediaPipe Tasks. Outputs: 478 estimated 3D facial landmarks, optional 52 expression blendshape coefficients, and optional 4x4 canonical-to-observed facial transform matrices. Use for masks, face filters, face-fitting 3D objects and expression-reactive avatars.

**Do NOT conflate with ARCore native Augmented Faces:** existing `AUGMENTED_FACES_KB.md` documents an ARCore-specific **468-point face mesh** on a front-camera ARCore Session; MediaPipe Face Landmarker documents **478** landmarks and additional expression/transformation outputs. Vertex indices, UV conventions, coordinate frames and transforms are not interchangeable. A web face-tracking filter does not intrinsically require an ARCore session or WebXR.

**Related:** SK-021 MediaPipe Pose Landmarker `MEDIAPIPE_POSE_LANDMARKER_KB.md`; `AR_MASK_WEB_PIPELINE.md`; SK-018 WebXR for immersive *world* AR. Browser camera overlays are a separate rendering path from native-world AR anchoring.

## Task output contract

| API result / option | Exact documented meaning | Decision |
|---|---|---|
| `faceLandmarks` | `NormalizedLandmark[][]`; 478 landmarks per face; `x,y` normalized by image dimensions to [0,1], `z` scaled similarly to x relative to head center | Facial contours and attachment point estimation; not geospatial meters |
| `faceBlendshapes` | `Classifications[]`, 52 coefficients with `score` in [0,1], e.g. `jawOpen`, `eyeBlinkRight`, `browDownLeft` | Enable `outputFaceBlendshapes:true`; drive expression-reactive effects |
| `facialTransformationMatrixes` | Optional 4x4 canonical-face-to-detected-face transformation | Enable `outputFacialTransformationMatrixes:true`; transform 3D attached assets after confirming library's matrix layout |
| `numFaces` | Maximum faces, integer >0; default 1; temporal smoothing applies when value is 1 | Use 1 for single-person AR selfie MVP and smoothing |
| Detection threshold | `minFaceDetectionConfidence`, default 0.5, range [0,1] | Tune with device data, not invented universal threshold |
| Face-presence threshold | `minFacePresenceConfidence`, default 0.5, range [0,1] | Suppress weak landmark estimates |
| Tracking threshold | `minTrackingConfidence`, default 0.5, range [0,1] | Handle lost tracking without leaving mask frozen on stale frame |
| Blendshape output | `outputFaceBlendshapes`: false by default | Enable only when facial expressions needed |
| Pose matrix output | `outputFacialTransformationMatrixes`: false by default | Enable for canonical 3D mask attachment |

**Mirroring warning:** expression coefficients suffixed `Left`/`Right` name the SUBJECT'S side, not the observer's. The source states that supplying horizontally mirrored image pixels inverts these outputs. Separate display mirroring (CSS/canvas) from pixels passed to the model; test left/right mappings end to end.

## Running mode decision table (do not transpose modes across platforms)

| Platform | Image | Recorded video | Live camera |
|---|---|---|---|
| Web/TypeScript | `runningMode:'IMAGE'`, `detect(image)` | `runningMode:'VIDEO'`, synchronous `detectForVideo(frame,timestampMs)` on every decoded frame | **`VIDEO` plus `requestAnimationFrame`**, synchronous `detectForVideo(video,performance.now())` on latest available frame, skip duplicates with `video.currentTime` |
| Android Kotlin/Java | `RunningMode.IMAGE`, `detect(MPImage)` | `RunningMode.VIDEO`, `detectForVideo(MPImage, timestampMs)` | `RunningMode.LIVE_STREAM`, **asynchronous** `detectAsync` with required result listener; drops frames when busy |
| iOS Swift | `.image`, `detect(image:)` | `.video`, `detect(videoFrame:timestampInMilliseconds:)` | `.liveStream`, `detectAsync(image:timestampInMilliseconds:)`, callback delegate on background queue |
| Python | `IMAGE`, `detect(mp.Image)` | `VIDEO`, `detect_for_video(mp.Image,timestamp_ms)` | `LIVE_STREAM`, `detect_async(...,timestamp_ms)` with `result_callback` |
| Flutter MediaPipe Vision | `RunningMode.image`, `detect()` | `.video`, `detectForVideo()` | `.liveStream`, `detectAsync()` with results stream; source describes replacement of a waiting frame |

**Why important:** MediaPipe Tasks Web does not expose the native `LIVE_STREAM` mode in the supplied documentation. `VIDEO` is the correct Web mode for live camera; the sample pairs it with a browser `requestAnimationFrame` render loop. Each decoded recorded-video frame can be processed sequentially if that is the goal, but a real-time camera UI should minimize backlog instead.

## Procedure MPF-01 | Initialize browser face landmarks

**Requirements:** HTTPS or localhost, camera permission, `@mediapipe/tasks-vision` package, working WASM assets, downloaded model `face_landmarker.task`, compatible browser, render canvas. For production, pin the npm package, WASM asset release and model artifact rather than relying on `@latest` across incompatible asset versions. **Example below is a source-adapted integration snippet, not a complete production app.**

1. Install `npm install @mediapipe/tasks-vision`; host an appropriate `.task` bundle in your public assets.
2. Import `FilesetResolver` and `FaceLandmarker`.
3. Resolve WASM files with `FilesetResolver.forVisionTasks('/mediapipe/wasm')` after copying matching WASM files to that path (or use a matching pinned CDN URL).
4. Create `FaceLandmarker` with `runningMode:'VIDEO'`, `numFaces:1`, `delegate:'GPU'` if supported, and `outputFaceBlendshapes`/`outputFacialTransformationMatrixes` if your mask needs them.
5. Acquire the camera via `navigator.mediaDevices.getUserMedia({video:{facingMode:'user'}, audio:false})` only after an explicit consent action; start the HTML video element and ensure nonzero dimensions.
6. On animation frames, call `detectForVideo(video,performance.now())` only on a new decoded video frame. Treat missing face results as lost tracking. Update the renderer and stop tracks on teardown.

```ts
import { FilesetResolver, FaceLandmarker } from '@mediapipe/tasks-vision';

const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
const face = await FaceLandmarker.createFromOptions(vision, {
  baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate: 'GPU' },
  runningMode: 'VIDEO',
  numFaces: 1,
  outputFaceBlendshapes: true,
  outputFacialTransformationMatrixes: true,
});
const video = document.querySelector<HTMLVideoElement>('#webcam')!;
video.srcObject = await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false});
await video.play();
let previousTime = -1;
let active = true;
function tick() {
  if (!active) return;
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.currentTime !== previousTime) {
    previousTime = video.currentTime;
    const result = face.detectForVideo(video, performance.now());
    // Read result.faceLandmarks, result.faceBlendshapes and result.facialTransformationMatrixes.
    // Map source camera coordinates to the actual overlay canvas and render mask.
  }
  requestAnimationFrame(tick);
}
tick();
// On teardown: active=false; face.close(); stop each MediaStreamTrack; release GPU assets.
```

**Verification:** detect tracked landmarks while moving face; one `jawOpen` expression visibly responds; 3D mask orientation follows head yaw/pitch/roll; right/left test behaves correctly with front-camera preview mirror; no stale mask when face exits frame. Browser model asset paths and rendering transform require actual project configuration.

## Procedure MPF-02 | Draw debugging landmarks

On Web, `DrawingUtils(ctx).drawConnectors(landmarks, FaceLandmarker.FACE_LANDMARKS_TESSELATION)` draws the facial mesh; additional connection constants include `FACE_LANDMARKS_RIGHT_EYE`, `FACE_LANDMARKS_LEFT_EYE`, and `FACE_LANDMARKS_FACE_OVAL`. Ensure canvas is calibrated to the video's rendered aspect ratio, `object-fit`, any cropping, and user-visible mirroring. This is a diagnostic overlay; 3D face masks additionally require correctly transformed 3D assets and render camera calibration (SYNTHESIZED).

## Model architecture / reference

Google's float16 Face Landmarker `.task` bundle packages: (1) short-range BlazeFace face detection (input 192 x 192); (2) FaceLandmarker-V2 landmark inference (256 x 256); (3) blendshape prediction (shape 1 x 146 x 2). Official model path (version-unpinned URL): `https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task`. Preserve exact model checksum and release used by a real build.

## Failure / recovery

| Symptom | Diagnostic | Recovery |
|---|---|---|
| No camera preview | HTTPS/localhost, secure context, permission, device selected, page visibility | Require user gesture; display permission error; stop existing streams before switching |
| Model initialization fails | URL/HTTP status, WASM package-model version and GPU availability | Host actual `.task` + matching WASM; test CPU delegate where compatible |
| Inference repeatedly on same frame | Compare `video.currentTime` / camera frame state | Skip duplicate frame and keep monotonic timestamp |
| Mask flipped or eye effect on wrong side | Input pixels versus mirrored display; subject left/right contract | Mirror display only or explicitly transform indices/coefficients, test both eyes |
| Mask drifts or floats | Canvas crop/size, pose-to-3D transform, frame timing | Calibrate render projection and anchor transform to video; smooth judiciously |
| UI freezes | `detectForVideo` is synchronous on Web | Lower inference workload or move inference to supported worker architecture after testing; avoid assuming asynchronous browser method |
| Face disappears | Inspect `faceLandmarks.length` | Hide/recover mask rather than continuing with stale transform |

## Unresolved for production

- Exact model/task and WASM version-pair; browser GPU delegate compatibility; worker topology and latency by iOS/Android devices.
- Canonical 3D mask asset origin, facial transform handedness and matrix layout for installed JS library; calibration across camera crops and aspect ratios.
- Behavior with `numFaces > 1`, face identity continuity and performance; user consent and no-upload policy.

**Sources:** [S89,S90]. Official guide: https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker .
