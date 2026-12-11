# HOMELANDAI AR Studio - Asset Vault, Camera Bridge and Broadcast Operations

**Scope:** Windows 11 local AR studio; asset inventory, source preservation, profile/preset management, Azure Kinect bridge, QR show control and simultaneous OBS stream+record. Applies after hardware acceptance. **Status:** design only; NO compiled runnable app, physical Kinect test or livestream performed.

## Asset inventory / content lifecycle (SK-022)

**Goal:** Existing HAI Verse Helmet and other helmet concept images plus recovered Glowhouse costumes are independently archived, then conditionally transformed into realtime AR experiences.

### Canonical entities

- **OriginalAsset** `{id, source_uri, sha256, creator, rights, original_format, imported_at}` is immutable after ingest. Preserve PNG, native project, FBX, textures, animation, etc.
- **RuntimeVariant** `{id, original_id, format, file_uri, checksum, tool_versions, import_settings}` is a derivative, e.g. optimized GLB, optional VRM.
- **TrackingProfile** `{id, tracker_type, joint_mapping, attachment_offsets, mirror_policy, calibration_version}` defines transform mapping, not the asset artwork.
- **EffectPreset** `{id, asset_variant_ids, tracking_profile_ids, exposed_parameters, cue_map}` contains user-configured color, emissive values, animation, text and sound reactions.
- **PublishedEffect** `{id, version, preset_id, approved_runtime_uri, status, published_by}` binds a specific approved revision and supports rollback.
- **ShowEvent** `{when, producer_id, action, effect_id, preset_version, obs_scene, success}` supports audit without retaining biometric frames by default.

**Dedup:** Hybrid effects reference existing face/body runtime variants; don't duplicate original model or artwork. Record provenance and commercial permissions for each recovered asset.

### Asset procedure (source-guided, unexecuted)

1. Import one source file; compute SHA-256 and attach ownership/license notes; keep immutable original.
2. Inspect whether it is a concept image, static mesh, skinned model, or already-rigged scene. A PNG is not a GLB or an animation rig.
3. If humanoid and compatible, use Blender or Adobe Mixamo for rigging; verify Adobe's humanoid shape/neutral pose restrictions [S95].
4. Export optimized GLB and check it with Khronos glTF Validator; retain material references, animations and skin weights; store conversion/version log. Exact optimization parameters require asset-specific test.
5. Define face/head/body/hand attachment points and smoothing rules in TrackingProfile; camera mirror direction and performer orientation must be verified.
6. Save customization to EffectPreset; publish only a pinned, test-passed RuntimeVariant + TrackingProfile combination.
7. QR or producer button looks up a published Effect ID, applies the preset, and logs the switch. Never permit public QR payloads to reference arbitrary URLs, shell commands or OBS credentials.

**Validation:** Show a rigged helmet and a full-body character in gallery; alter a color parameter; rollback to previous preset; verify imported originals remain byte-identical.

## Camera bridge (SK-023)

**Goal:** Bridge Kinect's SDK RGB/depth/calibration/skeleton into the web studio. Native Kinect body tracking is **not** the same API as browser MediaPipe.

1. Hardware acceptance: plug camera power and direct USB 3; test RGB, depth, IR, IMU and firmware with `k4aviewer.exe`; then test 32-joint body viewer using Kinect Body Tracking SDK 1.1.2. Pin Sensor SDK 1.4.2 from archived Microsoft repo [S96].
2. Native process owns Kinect device and synchronizes color/depth captures. If capture mode changes, recalculate or retrieve appropriate calibration.
3. Acquire 3D Kinect skeletons in depth coordinates. Microsoft sample [S97] projects joints to RGB image coordinates using `k4a_calibration_3d_to_2d` with DEPTH and COLOR camera types.
4. If person matte required, align `body_index_map` to color with the corresponding depth image, `k4a_transformation_depth_image_to_color_camera_custom` and `K4A_TRANSFORMATION_INTERPOLATION_TYPE_NEAREST`. Empty/invalid regions need defined handling [S97].
5. Send timestamped small tracking payloads via localhost transport; stream RGB/depth by measured efficient media strategy, not naive unbounded base64 JSON. Track `captureTimestamp`, coordinate_space and model version per packet.
6. Map Kinect's 32 joints to semantic costume joints; MediaPipe Pose has 33 joints and requires separate mappings/visibility policy. Do not present coordinates from Kinect in millimeters or camera axes as MediaPipe world meters without explicit conversion.
7. On native process disconnect, show tracked overlay as unavailable, optionally revert to browser MediaPipe and preserve recording/streaming of unfiltered camera if authorized.

**Warnings:** Sensor SDK repository archived Aug 2024 [S96]. The Microsoft sample [S97] needs production code review for native-handle lifetime (it releases `sensor_capture` before later calls that refer to that handle); do not copy blindly. Hardware and driver results unknown. Standalone Kinect tracking frame rate and RGB/depth stream rate are different benchmark metrics.

## Broadcast + QR control (SK-024)

### Objective

A performance can independently `StartStreaming`, `StartRecording`, `StopStreaming`, `StopRecording`, and use face/body/hybrid effects while OBS captures the finished AR composite.

### Dependencies / interface

- OBS 28+ includes obs-websocket. Enable auth in **Tools > obs-websocket Settings**; keep server on localhost or behind a trusted bridge. Do not embed OBS password in any public React bundle [S98].
- Capture fully composited output: native app/window output or OBS Browser Source. Confirm alpha, aspect ratio and producer-only UI is excluded from broadcast.
- Queue effect switching locally; map a QR code to a fixed approved effect/preset ID and a short-lived signed request. QR carries an action request, NOT a camera video feed or full 3D asset.
- Implement hard buttons: **Go Live**, **Record**, **Live + Record**, **Stop Live**, **Stop Record**, **Disable AR**, **Restore Camera Only**.
- Status MUST be read back from OBS, not inferred from one successful button press. Show streaming state, recording file, duration, dropped frames and audio levels; recover from OBS disconnect.

### Ordered workflow (not yet run)

1. Start local asset catalog and camera/tracker; verify scene/render ready before offering 'Live'.
2. Select published face, body or hybrid preset; preview and calibrate.
3. Connect to authenticated OBS control service, validate profile destination and appropriate recording path.
4. Start recording (prefer MKV while live); verify actual recording started and file path exists.
5. Start livestream independently; verify OBS state and audio routing.
6. Scan QR on authorized producer controller -> validate signed effect ID/expiry -> queue or apply effect switch -> render updated AR composite -> verify OBS displays it without exposing control UI.
7. During camera loss, stop effect rendering or switch to clean camera; do not automatically end local recording unless explicitly requested.
8. End stream and recording separately; verify recording file duration/audio tracks and link recorded show to effect/preset revision.

### Failure matrix

| Symptom | Test | Mitigation |
|---|---|---|
| OBS not changing scene | Check authenticated connection, local port and OBS actual scene | Reconnect local control backend; do not send password to public client |
| Recorded clip has no AR | Inspect captured source and which window/DOM subtree is recorded | Capture final composite output, not raw camera-only preview |
| User QR causes arbitrary effect | Validate fixed published ID allow-list, role and expiry | Reject untrusted request; producer approval |
| Body suit jumps with limb | Inspect skeleton confidence, timebase, unit mapping, calibrated RGB projection | Hide weak limbs, retarget correct joint semantics; do not assume fixed FPS |
| Live still works but recording stopped | Query OBS record status/file path and available disk | Expose independent failure state; do not imply both operations succeed together |

## Acceptance gates

- AT-038 source video camera permission denied/revoked -> no lingering camera stream.
- AT-039 Holistic output and tracked hands/face/body -> all coordinate mappings correct; record actual inference frame time.
- AT-040 Face Landmarker helmet pose matrix -> rigid 3D visor follows head rotation; check mirror.
- AT-041 Import Glowhouse asset -> source sha256 preserved, optimized GLB loads, animation/skin validated.
- AT-042 Kinect RGB/depth/IMU viewer -> measured successful streams after unboxing.
- AT-043 Body tracking 32-joint orientation, projection, segmentation -> match RGB camera.
- AT-044 Sensor disconnect -> safe fallback and clean-camera broadcast.
- AT-045 OBS simultaneous record+stream -> both confirmed by readback and complete local file.
- AT-046 Authorized QR effect switch -> only allow-listed preset selected; reject expiry/replay.
- AT-047 Production resilience -> perform prolonged capture, test OBS disconnection and effect disable; collect logs and media evidence.

All AT-038..AT-047 currently **NOT EXECUTED**. No numeric thresholds are assumed; set product acceptance criteria after first measured baseline.
