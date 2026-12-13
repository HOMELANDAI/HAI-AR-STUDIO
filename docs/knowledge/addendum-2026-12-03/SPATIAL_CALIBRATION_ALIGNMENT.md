# HAI AR Studio - Spatial Calibration, Coordinate Frames & Alignment

Scope: pixels, camera intrinsics/distortion, depth, rigid transformations, provider landmarks/poses, RGB-depth registration, asset attachment and temporal alignment. Outcome: consistently align a face mask or body rig to camera imagery and correctly composite it into recorded output. Provider-specific details remain in their own KBs; this module owns common conversion rules. Initial target: MediaPipe helmet; later Kinect body/hybrid and optional mobile XR. Status: mathematical definitions + source-backed procedures + HAI proposals; not runtime tested.

## SC-01 | Frame notation and canonical proposal (SK-002, SK-014, SK-021, SK-023)
Let `^A T_B` map a column vector expressed in B into A. Then `p_A = ^A T_B * p_B`, `^A T_C = ^A T_B * ^B T_C`. For a rigid transform `T = [R t; 0 1]`, `R^T R = I`, `det(R)=+1`, and `T^-1 = [R^T -R^T t; 0 1]`.

**Proposed HAI canonical:** right-handed, +X right, +Y up, -Z camera forward; meters for metric geometry. Declare camera-relative, world-relative, body-relative and asset-local frames separately. A canonical axis convention is not a claim that the provider knows the HAI world origin. Define frame identity and session epoch. Use column-vector math. Choose a single explicit serialized layout (proposed column-major for Three.js compatibility), and test import/export independently from transform direction.

## SC-02 | Provider coordinate ledger (SK-002, SK-012, SK-014, SK-018, SK-021, SK-023)

| Provider/data | Frame / semantics | Conversion rule |
|---|---|---|
| Three.js | Camera looks down -Z; Matrix4 setter row-major, elements column-major [V05] | Explicit local/world and storage layout |
| WebXR | Poses relative to a named reference/base space; RH, meters, -Z forward (supplied research; see W3C candidate) | Keep reference-space/session/reset identity |
| ARCore | RH local-to-world pose, meters, evolving frame-specific world estimate [V06] | Use current pose and anchors for persistence |
| Azure Kinect RGB/depth | Each camera has its own focal origin; +X right, +Y down, +Z forward; millimeters [V07] | Convert axes and units; apply calibrated RGB/depth extrinsic |
| MediaPipe Face | Normalized image landmarks plus optional canonical-to-observed matrix [V01] | Verify matrix layout, metric scale, virtual camera and direction with pinned SDK; do not read normalized z as meter depth |
| MediaPipe Pose | 33 hip-centered world landmarks in meters (source and existing KU-140) | Do not equate with camera/world tracking origin; calibrate rig and root placement separately |
| Unity/AR Foundation | LH scene +Z forward; tracking space mapped by XROrigin; camera-space convention differs (supplied research) | Runtime-specific basis conversion; no direct browser reuse |
| Niantic Spatial SDK | AR/session, map and global frames; projective depth mapping (supplied research, exact source/version not provided) | Optional independent runtime; verify pinned docs/API before adoption |

**Derived example:** Kinect optical point conversion to a matching HAI camera origin: `p_HAI_m = 0.001 * diag(1,-1,-1) * p_Kinect_mm`. This changes axes and units, not physical camera origin. RGB/depth extrinsics are still required. The basis rotation has determinant +1. If converting a pose between conventions use basis changes on both ends: `T_new = C_target T_old C_source^-1` with consistent unit handling. A handedness reflection is a basis change, not a valid rotation in SE(3). Never encode display mirror as a quaternion. Separate rigid pose, scale, affine/projective image mapping and nonmetric landmarks; reject or classify transforms with unexpected shear/scale/reflection.

## SC-03 | Camera model and display geometry (SK-012, SK-014, SK-021)
For an optical +Z-forward, +Y-down camera, with intrinsic matrix `K = [[fx,0,cx],[0,fy,cy],[0,0,1]]`, ideal pinhole projection is `u = fx*X/Z + cx`, `v = fy*Y/Z + cy` for `Z>0`. Unproject an undistorted pixel at optical Z: `X=(u-cx)*Z/fx`, `Y=(v-cy)*Z/fy`. In HAI -Z-forward camera space positive depth is `-z`; apply the optical basis conversion before these formulas. Distorted pixels must first be undistorted with the correct camera model; do not apply pinhole formulas directly to arbitrary distorted pixels.

Display mapping is separate: `p_screen = H_display_from_image * project(K,D,p_camera)`, with homogeneous division where appropriate. Include actual video resolution, CSS object-fit, aspect crop, rotation, mirror, viewport and device-pixel ratio. For an aspect-fill viewport, scale by `max(viewWidth/imageWidth, viewHeight/imageHeight)` and apply the crop offset; exact pixel-center convention must be declared. Apply mirror coherently to video and overlay display (or normalize model input explicitly); subject-relative left/right labels must remain meaningful. If renderer outputs an undistorted view, rectify background or account for distortion consistently; matching a nominal FOV alone does not prove edge alignment.

## SC-04 | Depth semantics and registration (SK-012, SK-023)
For optical-axis depth Z, Euclidean range is `sqrt(X^2+Y^2+Z^2)`. For a measured ray range r, unproject using `p = r*d_hat`, where d_hat is the normalized undistorted ray. Depth payload must carry units, meaning, validity, confidence if provided, image dimensions/stride, pixel frame, intrinsics ID and timestamp. Missing depth is invalid, never zero-distance geometry by default. Segmentation is not metric depth. ARCore full/raw/geospatial depth remain distinct existing methods. Confirm actual image geometry and coordinate mapping rather than assuming same dimensions as RGB.

Kinect factory registration workflow [V07,V08]: obtain calibration for actual modes; create transformation handle with `k4a_transformation_create`; register depth using `k4a_transformation_depth_image_to_color_camera`; align categorical body indices with `k4a_transformation_depth_image_to_color_camera_custom` and nearest-neighbor interpolation; use calibration 2D/3D mapping for skeleton projections, including `k4a_calibration_3d_to_2d`; use `k4a_transformation_depth_image_to_point_cloud` when appropriate. Match image dimensions and valid timestamps; account for occluded/missing pixels. Destroy transformation handles when finished. Factory calibration is authoritative for device geometry, not proof that every captured frame is synchronized or perfectly registered.

Proposed calibration packet: `calibrationId`, physical device pseudonymous ID, color/depth intrinsics and dimensions, distortion model/coefficients, depth-to-color transform with direction/units, modes, SDK/firmware version, revision and validity. Maintain a separate clock mapping and host/session ID.

## SC-05 | Intrinsic and target pose calibration (SK-007, SK-023)
**SYNTHESIZED procedure, not executed.** Fix camera modes, optics, focus, crop and resolution. Use a known checkerboard or ChArUco target; physically measure target dimensions and document board definition/dictionary. Capture diverse viewpoints, tilts, scales and image regions. Detect correspondences and calibrate with a supported OpenCV release. Record K, distortion coefficients, image dimensions, camera configuration, target geometry, per-view errors, excluded-view reasons and independent validation images. Do not use training error alone. Recalibrate when optical/image geometry changes or derive an explicitly validated scaled/cropped intrinsics model.

**Version correction [V09,V10]:** legacy `calibrateCameraCharuco()` is deprecated in OpenCV 4.13 documentation. Current tutorial uses `CharucoDetector.detectBoard`, `CharucoBoard.matchImagePoints` and `cv::calibrateCamera()` for intrinsics. For target pose, use matched object/image points with `solvePnP` or `solvePnPRansac` for outlier handling. `solvePnP` estimates object-to-camera pose; invert only when camera-to-object is needed. Keep target dimensions in meters for metric translations. Select PnP method and planar ambiguity handling for the pinned implementation; verify physically plausible positive optical depth. Source research also references Zhang planar calibration; exact paper not supplied.

## SC-06 | Multi-camera rigid alignment (SK-002, SK-007, SK-023)
For static cameras observing a common board, independently estimate `^A T_board` and `^B T_board`, then compute `^A T_B = ^A T_board * inverse(^B T_board)` from matched board observations. Use synchronized observations if board moves. Repeat across target poses, estimate/validate robustly, record residuals on held-out views; avoid treating one noisy result as final. `stereoCalibrate` or joint optimization is a candidate when supported by the actual camera arrangement and observations. Do not confuse this with comparing MediaPipe human landmarks: a standard Face/Pose Landmarker does not detect ChArUco targets. Use camera images and an appropriate calibration detector for both cameras.

Corresponding 3D points: let `Sigma = mean((y_i-mu_y)(x_i-mu_x)^T) = U D V^T`. For rigid fit `S=diag(1,1,det(UV^T))`, `R=U S V^T`, `t=mu_y-R mu_x`. Check nondegenerate correspondences and residuals. Similarity scale in Umeyama is `c=trace(D S)/variance_x`; then `t=mu_y-c R mu_x`. Force c=1 for calibrated metric extrinsics unless scale estimation is explicitly justified. Fit scale separately for a nonmetric asset. Hand-eye `A_i X = X B_i` is for coupled motion/rig relationships, not a default static two-camera procedure. Zhang, Umeyama, Tsai-Lenz are named in the supplied research; exact source records not independently retrieved here.

## SC-07 | Helmet, body and hybrid profiles (SK-014, SK-021, SK-022)
The desired chain is `^HAIWorld T_asset = ^HAIWorld T_provider * ^provider T_tracked * ^tracked T_asset`. For webcam-only mode use a defined HAI camera-relative frame rather than claim world tracking. Store asset scale separately when the chain is rigid. For HAI Verse Helmet: (1) capture unmirrored input, (2) enable dedicated Face Landmarker matrix, (3) inspect actual matrix serialization/units and model virtual camera, (4) calibrate provider-camera basis and projection, (5) establish face-to-helmet attachment offset, rotation and fit scale in the asset profile, (6) apply consistent display mapping, (7) test yaw/pitch/roll and near/far movement, (8) validate OBS capture. No GLB/rig is assumed available. Face geometry, Kinect joints and MediaPipe body landmarks are not interchangeable. Body rigs need semantic joint mappings, scale, reference pose, root placement, confidence and recovery behavior; hybrid providers need cross-camera/exposure alignment and association of the same performer. Treat tracking loss and stale samples explicitly.

## SC-08 | Timing and temporal alignment (SK-007, SK-023, SK-024)
Store source time, native clock identity, host receipt time and display/OBS markers separately. Estimate offset/drift when crossing clock domains; re-establish on restart and record uncertainty. Pair depth, RGB, skeleton and mask by compatible frame identity/time; reject samples outside an approved age/skew policy. A static-perfect fit that lags motion is a timing problem until ruled out. Test periodic motion or observable sync event in the recorded composite. Separate capture-to-inference, inference-to-render, render-to-composite and OBS timing. Report distributions, not just average; measure before defining production thresholds.

## SC-09 | Error measures and failure isolation (SK-007, SK-024)
Reprojection residual `e_i = norm(p_i - p_hat_i)`; RMS `sqrt(sum(e_i^2)/N)` in pixels. 3D residual `norm(y_i - (R*x_i + t))` in meters. Rotation error `acos(clamp((trace(R_ref^T R_est)-1)/2,-1,1))` in radians; validate both rotations are proper before use. Report per-joint/region errors, invalid samples, tracking dropouts, confidence, static jitter and temporal delay. No arbitrary HAI thresholds yet.

| Symptom | Test | Correction |
|---|---|---|
| Opposite rotation | Isolate yaw/pitch/roll and transform axes | Inspect sign/basis/direction, not arbitrary Euler negation |
| Center aligned, edge wrong | Target at corners | Verify K/distortion and image crop |
| Portrait or selfie mismatch | Rotate viewport; compare physical left/right | Correct display mapping and declared mirror policy |
| Depth silhouette shift | Static target then moving target | Verify registration, modes, timestamps and validity |
| Wrong scale | Measured physical length | Correct unit conversion; distinguish nonmetric estimate |
| Room drift | Revisit reference after tracking loss | Relocalize/reanchor as appropriate to provider |
| Static good, motion bad | Periodic motion and recorded composite | Measure clock offset, sample age, smoothing delay |
| Matrix transposed | Origin and unit-axis fixtures | Fix serialized layout conversion |
| Helmet moves but rotates wrong | Isolated head axis tests | Fix face-to-asset basis and attachment profile |

## Verification boundary
SC-T01..SC-T15 are proposed in `ACCEPTANCE_TESTS.md`. Camera optics, actual matrix layout/scale, coordinate sign, clock mapping, segmentation edges, Kinect hardware and OBS output remain untested. The original research's formula transcription omitted some equals signs; mathematical definitions above restore the intended notation without asserting measured results.
