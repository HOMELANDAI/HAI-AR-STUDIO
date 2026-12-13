# HOMELANDAI Dual-Camera Workstation Architecture: Azure Kinect DK & Insta360 X4

**Status:** Browser UVC profiles, Insta360 X4 `2:1` Virtual-PTZ `63°` rectifier, Azure Kinect UVC contention guards, and native C++17 `hai-camera-host` capture probe (`src/probe.cpp`) are implemented and unit-tested. Physical USB3 / UVC qualification on the Windows 11 workstation remains gated on **G10** (Azure Kinect DK) and **G11** (Insta360 X4).

---

## 1. Designated HOMELANDAI Camera Roles

| Device | Transport & SDK | Primary Role in HAI AR Studio | Coordinate / Optical Semantics |
|---|---|---|---|
| **Insta360 X4** | USB-C UVC (`Webcam Mode`, firmware `v1.2.21+`; no clean HDMI switcher output) | Primary high-dynamic-range (`1/2"` dual CMOS, `f/1.9`) RGB performance plate and `360°` Virtual-PTZ stage camera for `/program` + MediaPipe `0.10.21` face/pose tracking | Single-lens `16:9` (`1920×1080` / `1280×720` @ `30 fps`) OR `2880×1440` @ `30 fps` Panoramic `2:1` stitched equirectangular (`360°×180°`) rectified to an exact `63°` VFOV pinhole plate via `EquirectVirtualPtz` |
| **Azure Kinect DK** | Direct USB 3.0 + External Barrel Power · Native Windows x64 C++17 `hai-camera-host` (`Sensor SDK 1.4.2`, optional `Body Tracking SDK 1.1.2`) | Synchronized metric RGB-D (`1280×720 BGRA32` + `640×576 NFOV_UNBINNED DEPTH16` @ `30 fps`), real-world millimeter depth occlusion, and 32-joint skeletal tracking for Glowhouse full-body/hybrid creations | Separate color & depth focal origins; optical `+X` right, `+Y` down, `+Z` forward in millimeters (`0 mm` = invalid); optical-to-HAI canonical meter basis `diag(0.001, -0.001, -0.001)` (`SC-02`) |

---

## 2. Critical Device Ownership & Optical Rules

### 2.1 Never open Azure Kinect 4K UVC in the browser while native K4A is active (`MA-05`)
- Windows 11 enumerates the Azure Kinect DK's color sensor as a standard UVC webcam (`Azure Kinect 4K Camera`) alongside the native K4A depth/IMU composite interface.
- Opening `Azure Kinect 4K Camera` via browser `getUserMedia` provides **zero depth, IR, IMU, or factory depth-to-color registration** and can block or destabilize `k4a::device::open()` in `native/camera-host`.
- `BrowserRgbProvider` (`classifyCameraHardware`) detects `Azure Kinect` UVC labels and displays an explicit `MA-05` contention warning on `/program`.

### 2.2 Insta360 X4 USB Webcam Mode & `2880×1440` (`2:1`) Equirectangular Rectification (`SC-03`)
- Per official Insta360 X4 documentation (`onlinemanual.insta360.com/x4/en-us/camera/appuse/obs`), connecting the X4 via USB-C and choosing **Webcam Mode** on the touchscreen exposes UVC video to Windows 11.
- When `2880×1440` (`30 fps`) is requested, the X4 automatically outputs **Panoramic Webcam 2:1** — an in-camera stitched, FlowState-stabilized `360°` `2:1` equirectangular stream.
- **Do not feed raw `2:1` equirectangular pixels directly into MediaPipe Face Landmarker:** MediaPipe `0.10.21` `FaceGeometry` assumes a rectilinear pinhole virtual camera with a `63°` vertical FOV (`VIRTUAL_FACE_FOV_DEG`). Spherical equirectangular distortion warps landmarks and invalidates rigid `4×4` pose matrices.
- **Implemented pipeline (`src/features/camera/equirectRectifier.ts`):** When `/program` detects a `2:1` frame (`isEquirectangular2x1(width, height)`), `ProgramRuntime.acquirePlateSnapshot` reprojects the `2880×1440` panorama through `EquirectVirtualPtz` into a `1280×720` rectilinear pinhole snapshot at **exact `63°` vertical FOV** (with live keyboard arrow-key Virtual-PTZ pan/tilt aiming: `←` `→` `↑` `↓`, `0` reset) *before* running synchronous `FaceLandmarker.detectForVideo` and uploading the `CanvasTexture` plate. Both plate and pose therefore share the exact same `63°` pinhole geometry and frame identity (`G2`, `G3`).
- When the X4 is operated in `16:9` single-lens UVC mode (`1920×1080` or `1280×720`), frames pass directly through the standard rectilinear snapshot path; wide-angle radial lens distortion should be measured with a physical ChArUco target (`cv::fisheye` vs. Brown-Conrady pinhole model, `SC-05`). Also test with **removable lens guards off** in controlled studio environments if optical flare or seam artifacts appear.

### 2.3 Multi-Camera Registration (`^X4 T_Kinect`) and Independent Clocks (`SC-06`, `SC-08`)
- Unlike multi-Kinect arrays, the Insta360 X4 has **no 3.5 mm hardware sync jack**. Azure Kinect device timestamps (`usec`), host `QueryPerformanceCounter`, and browser UVC `performance.now()` / `mediaTime` live in separate clock domains.
- Cross-camera fusion (e.g., projecting Kinect metric depth occlusion or 32-joint Glowhouse body skeletons into an Insta360 X4 stage plate) requires:
  1. **Rigid mounting** of the Azure Kinect DK and Insta360 X4 on a shared studio bar/tripod so their relative extrinsic transform `^X4 T_Kinect` remains constant during a show.
  2. **Shared ChArUco extrinsic calibration (`SC-06`, `SC-T13`):** Capture simultaneous static poses of a measured rigid ChArUco board in both `hai-camera-host` (`720p` color, linked to depth via factory `k4a_calibration_t`) and the X4 (`63°` rectified Virtual-PTZ view at locked yaw/pitch, or calibrated fisheye model), estimate `^X4 T_board · (^KinectColor T_board)^-1`, and validate reprojection RMS in pixels/millimeters on held-out board placements. Never estimate inter-camera extrinsics from MediaPipe human landmarks.
  3. **Clock offset & skew tracking (`SC-08`):** Map native host timestamps to browser monotonic time with continuous offset/drift estimation and drop cross-provider pairs exceeding the measured skew budget.

---

## 3. Windows 11 Hardware Acceptance Checklist

### Gate G10 — Azure Kinect DK Native Capture (`native/camera-host`)
1. Connect external barrel DC power and a direct motherboard USB 3.0 Type-A/C port (no unpowered hubs). Remove protective shipping film.
2. Install **Azure Kinect Sensor SDK `1.4.2`** on Windows 11 x64 and verify RGB, `NFOV_UNBINNED` depth, IR, IMU, and firmware (`1.6.110080014` baseline) in `k4aviewer.exe`.
3. Configure and build the native probe:
   ```powershell
   cmake -S native/camera-host -B build/camera-host -DHAI_WITH_KINECT=ON
   cmake --build build/camera-host --config Release
   .\build\camera-host\Release\hai-camera-host.exe --frames 1000 --device 0 --dump-calibration
   ```
4. Confirm `1000` synchronized pairs with `nonmonotonic=0`, record `max_abs_skew_us`, save non-sensitive calibration intrinsics/extrinsics JSON, and confirm clean camera shutdown.
5. Only after G10 sensor capture and MKV replay pass, run **Body Tracking SDK `1.1.2`** (`DirectML` / `CUDA` / `CPU`) smoke and 60-minute OBS coexistence soak tests.

### Gate G11 — Insta360 X4 USB Webcam & Virtual-PTZ Qualification (`/program`)
1. Update Insta360 X4 firmware to `v1.2.21+`, connect to Windows 11 via high-speed USB-C data cable, and select **Webcam Mode** on the X4 touchscreen.
2. Run `npm ci`, `npm run setup:vision`, and `npm run dev` (or `npm run preview`), then open `/program` in Chrome/Edge (and subsequently OBS `33.0.3` CEF `150` Browser Source).
3. Test **Single-Lens `16:9` (`1920×1080` / `1280×720`)** and **Panoramic `2:1` (`2880×1440` → `63°` Virtual-PTZ)** profiles:
   - Record negotiated `MediaTrackSettings` (`width`, `height`, `frameRate`), thermal stability over a 30-minute continuous USB-powered run, glass-to-render motion lag (`SC-T11`), and MediaPipe inference/render `p50`/`p95`/`p99` timings.
   - Verify arrow-key Virtual-PTZ aiming (`←` `→` `↑` `↓`, `0`) keeps the HAI Verse Helmet locked cleanly to head yaw/pitch/roll across pan angles without UI chrome appearing in OBS output.
