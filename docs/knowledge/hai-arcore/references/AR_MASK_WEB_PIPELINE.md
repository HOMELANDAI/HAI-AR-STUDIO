# HAI AR Mask Studio - Combined Face + Body Tracking Architecture

**Cross-skill recipe:** SK-014 (Face Landmarker method), SK-021 (Pose Landmarker), SK-018 (WebXR only if needed for world AR). **Status:** SYNTHESIZED architecture supported by [S90,S92]; not a delivered app, not compile- or device-tested. **Use when:** a website needs live camera AR selfie masks, avatars, body costumes, expression-reactive effects, or combined face and pose overlays.

## Choose the right runtime

- **Selfie face filter / body costume in a normal mobile web page:** use MediaPipe Face/Pose Tasks on a user-permission camera stream, render overlay with Canvas/WebGL/Three.js. This does not depend on ARCore Augmented Faces or browser immersive WebXR.
- **Immersive world-fixed placement:** consider WebXR SK-018 separately; do not assume WebXR provides Face Landmarker or native ARCore Cloud Anchor functionality.
- **Native Android ARCore front-camera face mesh:** SK-014's `AUGMENTED_FACES_KB.md` documents a separate 468-vertex ARCore interface, not a drop-in 478-point MediaPipe face output.

## Execution plan (SYNTHESIZED, requires tests)

1. Show a consent and privacy screen; start a secure-context (`HTTPS` or localhost) `getUserMedia` camera feed only when approved.
2. Load version-pinned `@mediapipe/tasks-vision`, matching WASM assets and compatible face/pose `.task` files.
3. Create both tasks in Web `runningMode:'VIDEO'`; start with `numFaces:1`, `numPoses:1`; enable face blendshapes/matrices if needed; leave pose segmentation off until compositing requires it.
4. Process the same new video frame through the active tasks, passing monotonic timestamps. Because both `detectForVideo` calls are synchronous on Web, measure combined latency and consider alternating rates or worker offload before promising 30/60 FPS.
5. Keep source image dimensions and aspect/crop; align the render overlay and any mirrored selfie preview with the actual source landmarks. Do not mirror the pixels without accounting for subject-relative left/right blendshapes.
6. Face-attach cosmetic masks to face landmarks/transform matrices; body-attach shoulder/hip/limb effects to pose landmarks. For deforming clothes/helmets, use actual rigged 3D meshes, a fit/scale map and visibility gating. Neither model automatically rigs a 3D costume.
7. If optional pose segmentation is enabled, composite behind/in-front of detected silhouette with properly timed mask frames; distinguish this from scene-depth occlusion.
8. Update UI on lost face/pose tracking, permission revocation, camera switch, page background and device resource pressure. Stop camera tracks and free ML/GPU resources when done.
9. Add photo/video capture only as a separate consented feature. Default to local inference with no frames or biometric-like observations transmitted to a server.

## Dependencies / decision rules

| Need | Use | Avoid assuming |
|---|---|---|
| Expression animations | Face Landmarker 52 blendshape scores | Expressions are biometric identity or clinical emotion detection |
| Rigid face mask/headgear | 478 face landmarks + optional facial matrix | Matrix maps directly into arbitrary scene coordinates without calibration |
| Body-attached glowing armor | 33 pose joints, visibility gate and app rig | 33 joints are a detailed body shape mesh |
| Person-background compositing | Pose segmentation confidence mask | Mask equals true depth or physical collision geometry |
| World-fixed AR object | Browser WebXR hit-tests/anchors (support-gated) | Face/Pose Tasks provide ARCore world anchors |
| Reliable mobile experience | Version pinning + profile on physical devices | Demo performance matches production phone/browser |

## Acceptance tests (proposed)

- One face: jaw open/close, wink L/R, smile and head yaw/pitch/roll correctly drive mask; mirror mapping verified.
- One body: arms up/down, legs stepping, occluded wrist, partial body outside frame; absent joints do not generate extreme costume glitches.
- Combined mode: simultaneously render face and shoulder effect with same camera-frame context, record render/inference times and thermal behavior.
- Dynamic viewport: portrait/landscape orientation, front-camera preview mirroring and aspect crop preserve landmark alignment.
- Privacy: permission denied/withdrawn, capture disabled until clicked, camera LED/track stops on exit; no automatic upload of camera frames.

**Evidence:** Google Face Landmarker [S90] and Pose Landmarker [S92] provide task outputs, APIs and running modes. Combined rigging/render strategy is SYNTHESIZED and has not been compiled, launched or profiled.
