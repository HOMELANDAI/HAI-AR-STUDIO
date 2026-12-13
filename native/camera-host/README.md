# Native camera-host status

Independent C++17 native RGB-D capture subsystem for HOMELANDAI's **Azure Kinect DK** (`Sensor SDK 1.4.2`), decoupled from the React/Vite browser workspace so Kinect driver or SDK availability never blocks webcam/Insta360 X4 or OBS operation.

## Included targets

1. **`hai-camera-contract-tests`** (`HAI_WITH_KINECT=OFF`, portable Linux/macOS/Windows CI):
   - Validates `BGRA32` (`1280x720`) and `DEPTH16` (`640x576` `NFOV_UNBINNED`) frame stride/size bounds, safe little-endian millimeter decoding (`0 mm` = invalid depth), Kinect optical millimeter to HAI canonical meter conversion (`diag(0.001, -0.001, -0.001)`), and independent color/depth device clock monotonicity and skew tracking (`14/14` checks).
2. **`hai-camera-host`** (`HAI_WITH_KINECT=ON`, Windows 11 x64 + pinned Azure Kinect Sensor SDK `1.4.2`):
   - Implemented in `src/probe.cpp` using RAII `k4a.hpp` handles and `CameraSessionGuard`.
   - Captures a finite count of synchronized `720p BGRA32` + `NFOV_UNBINNED DEPTH16` pairs at `30 FPS` (`--frames 1000 --device 0 --dump-calibration`), validates every buffer through `capture_contract.hpp`, and stops/closes hardware handles deterministically.

## Evidence boundary

`hai-camera-contract-tests` is compiled and executed in automated tests (`14/14` passed). `hai-camera-host` (`src/probe.cpp`) is source-complete against `k4a 1.4.2` headers, but physical compilation against the Windows x64 Sensor SDK `1.4.2` MSI and live USB3 execution against the owned Azure Kinect DK remain pending Windows 11 workstation Gate G10 (`docs/hardware/AZURE_KINECT_AND_INSTA360_X4.md`). Do not add native addons to `package.json`.
