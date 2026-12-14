# DEPTH-001 | ARCore Scene Depth, Occlusion and Geometry

**Canonical skill:** SK-012 - Acquire and use scene depth for realistic occlusion and geometry queries.
**Status:** Google-documented; not built or tested on a device. **Methods:** full depth; raw depth plus confidence; Geospatial Depth enhancement; Android Kotlin/Java; Unity AR Foundation. **Scope:** ARCore depth-capable devices, mostly rear-facing world AR. **Sources:** [S43-S49, S16, S24]. **Date:** 2026-11-10.

## Objective and boundaries
Generate depth information and choose its representation for rendering or measurement. This is NOT a second hit-test skill: SK-004 already chooses a spatial hit result, while SK-012 produces and consumes depth data. Lighting belongs to SK-006. Geospatial Depth is a method of SK-012 that DEPENDS on geospatial session configuration SK-009; do not create another Geospatial Anchor skill.

## Mechanism and decision matrix
| Method | Data and trade-off | Use when | Constraints/evidence |
|---|---|---|---|
| Full depth | Per-pixel smoothed/interpolated depth, no confidence image | Screen-space occlusion, fog, depth of field | More complete coverage, potentially less accurate than raw [S43,S44] |
| Raw Depth | Sparser depth estimates plus Y8 confidence image | Measurement, reconstruction, shape detection | Missing pixels; confidence 0-255; Google describes ~half compute cost versus full depth [S44] |
| Geospatial Depth | Local depth augmented by Streetscape terrain/building geometry | Long-range outdoor occlusion and navigation | Must enable Depth, Geospatial, Streetscape Geometry and be in VPS-covered area; fall back to ordinary Depth elsewhere [S45,S48] |
| Unity AR Foundation | `AROcclusionManager` on AR Camera; access CPU images | Unity rendering | Check subsystem descriptor and selected AR Foundation package version [S46,S47] |

Depth-from-motion uses multiple camera images; supported ToF hardware can enhance it. The overview describes robust depth estimates out to approximately 65 m but identifies **0.5 to 5 m** as generally the most accurate zone. That is NOT a guaranteed measurement tolerance or a device-independent accuracy test. [S43]

**Crucial geometry:** a sampled depth value is the real point's **Z projection along the camera's principal axis**, not the Euclidean distance along the oblique pixel ray. Do not directly compare a radial ray length against camera-axis depth in an occlusion shader. [S24]

## Procedure DEP-01: Enable full depth on native Android
**Requirements:** working `Session`, AR camera and renderer, supported device, camera permission. Source-stated code excerpt adapted from [S24].

1. Before configuring the session, query `session.isDepthModeSupported(Config.DepthMode.AUTOMATIC)`.
2. If true, call `config.setDepthMode(Config.DepthMode.AUTOMATIC)` and `session.configure(config)`; if not, disable depth-dependent features rather than assuming support.
3. After tracking begins and a frame is available, call `frame.acquireDepthImage16Bits()`; early attempts may throw `NotYetAvailableException`.
4. Consume the image in the frame's coordinate space, with the proper UV transform; close the `Image` in a `finally` block or Java try-with-resources.
5. Convert depth to renderer-readable data, preserving the 16-bit integer millimeter units for this API; compare virtual object camera-Z with real-world camera-Z per fragment.
6. Verify that an object behind a real obstacle is occluded and that nothing incorrectly disappears at zero/invalid depth pixels.

```java
Config config = session.getConfig();
if (session.isDepthModeSupported(Config.DepthMode.AUTOMATIC)) {
    config.setDepthMode(Config.DepthMode.AUTOMATIC);
}
session.configure(config);

// In a tracking frame update. Requires compatible imports and renderer.
Image depthImage = null;
try {
    depthImage = frame.acquireDepthImage16Bits();
    // Pass depth data through the app's own coordinate conversion/render path.
} catch (NotYetAvailableException e) {
    // No usable depth yet; show fallback or wait for device motion.
} finally {
    if (depthImage != null) depthImage.close();
}
```

**Critical:** Starting in v1.31, 16-bit depth methods replaced earlier names; old depth names are deprecated. v1.56 adds `AcquireDepthImageMeters` / `AcquireRawDepthImageMeters` floating-point-meter APIs according to the release notes, but their platform-specific exported signatures and interop bindings must be checked against installed headers before copying into code. Do NOT confuse 16-bit *millimeters* with floating-point *meters*. [S16,S24]

## Procedure DEP-02: Raw Depth with per-pixel confidence (Android)
**Requirements:** DEP-01 session readiness; `Config.DepthMode.AUTOMATIC`; input for reconstruction or measurement. [S44]

1. Acquire `frame.acquireRawDepthImage16Bits()` and `frame.acquireRawDepthConfidenceImage()` inside auto-closing resource scopes.
2. Interpret raw depth as unsigned 16-bit integer values and confidence as unsigned 8-bit Y8 values.
3. Treat confidence `0` as no confidence and `255` as maximum; filter low-confidence samples per app requirements. **No official threshold is given**: choose and verify one for each application.
4. Compare `rawDepth.getTimestamp()` and `frame.getTimestamp()` to distinguish newly observed depth from a reprojected frame; only feed genuinely new observations to a reconstruction integrator when required.
5. Verify confidence masks contain holes and do not silently replace holes with invented geometry.

**Failure / recovery:** Sparse raw pixels on blank walls are expected; collect more parallax or use full depth for continuous occlusion. Failing to close acquired `Image`s can exhaust image buffers. [S44]

## Procedure DEP-03: Geospatial Depth (Android)
**Requirements:** supported Depth and Geospatial modes; ARCore API/geospatial setup as needed; VPS and Streetscape Geometry coverage for augmentation. [S45]

```java
Config config = session.getConfig();
boolean depthOk = session.isDepthModeSupported(Config.DepthMode.AUTOMATIC);
boolean geoOk = session.isGeospatialModeSupported(Config.GeospatialMode.ENABLED);
if (depthOk && geoOk) {
    config.setDepthMode(Config.DepthMode.AUTOMATIC);
    config.setGeospatialMode(Config.GeospatialMode.ENABLED);
    config.setStreetscapeGeometryMode(Config.StreetscapeGeometryMode.ENABLED);
}
session.configure(config);
```

1. Verify both support tests before enabling the three modes.
2. Move into a VPS-covered location with Streetscape Geometry to obtain long-range enrichment.
3. Read ordinary depth images through `frame.acquireDepthImage16Bits()`; Google says no separate acquisition API is needed.
4. Test in a VPS-covered and uncovered location; expect normal Depth behavior without geospatial enrichment when coverage is absent.
5. Validate depth coverage rather than promising that each pixel reaches the maximum. The format can represent **65.535 m**; ordinary depth typically has declining density beyond roughly 20-30 m. [S45]

## Procedure DEP-04: Access environment depth in Unity AR Foundation
**Requirements:** matching AR Foundation/provider, AR Camera with `Camera` and `ARCameraBackground`, `AROcclusionManager` component, compatible graphics path. [S46,S47]

1. Attach `AROcclusionManager` to the AR Camera; check `occlusionManager.descriptor?.supportsEnvironmentDepthImage` before relying on depth.
2. When CPU analysis is required, acquire with `TryAcquireEnvironmentDepthCpuImage(out XRCpuImage image)` and release the image using `using (image)`.
3. For confidence, consult `TryAcquireEnvironmentDepthConfidenceCpuImage(...)` and depth temporal smoothing settings in the Google Raw Depth Unity guide. **Warning:** raw-vs-smoothed equivalence and property names must be verified against the actual AR Foundation major version before compiling; the web guide alone is not a tested v6 script.
4. For rendered occlusion, configure the AR Foundation occlusion pipeline/renderer according to the exact URP/provider version; simply reading a CPU image does not itself occlude virtual content.
5. Verify dynamic foreground occlusion and resource cleanup on a supported device.

## Shader reasoning / parameters
- Acquire depth and camera imagery at compatible frame timing; transform texture coordinates via the documented coordinate-space conversion. [S24]
- Compare observed camera-axis `depth_mm` to virtual fragment camera-axis `asset_depth_mm` using equal units. [S24]
- Treat `0` as unavailable data in the demonstrated Google shader logic; do not allow a missing depth measurement to erase the virtual asset. [S24]
- Google's Android demo shader uses `kDepthTolerancePerMm = 0.015` as a *sample-specific* softness parameter, not a universally optimal threshold. [S24]
- Introduce an app-level quality gate or fallback if the depth map is missing, sparse or stale. This is **SYNTHESIZED** from support/failure behavior, not a documented universal algorithm.

## Troubleshooting matrix
| Symptom | Probable cause | Test | Correction |
|---|---|---|---|
| No depth | Unsupported device; mode disabled; data not ready | Inspect support flag, mode, `NotYetAvailableException` | Enable mode; prompt safe device movement; fall back without depth |
| Object disappears in blank area | Invalid/zero depth handled as near surface | Visualize depth and confidence | Mark invalid pixels and keep virtual content visible |
| Occlusion edge displaced | UV orientation / aspect mismatch | Draw depth overlay aligned to camera | Apply documented coordinate transform |
| Object occludes incorrectly at angle | Ray distance compared with camera-Z depth | Log both coordinate representations | Compare along camera principal axis |
| Raw depth has holes | Sparse geometry estimates / featureless surfaces | Inspect Y8 confidence | Filter and/or use full depth for visual occlusion |
| Unity black/missing depth | Missing `AROcclusionManager` or provider support | Inspect XR provider, descriptor | Add manager and compatible provider; test device |
| No long-distance buildings | VPS/Streetscape unavailable | Check coverage and mode configuration | Continue with standard Depth, make no coverage guarantee |

## Canonical integrations and open issues
- **SK-004 EXPAND:** when depth is supported and available, use depth hit-test for irregular or low-texture surfaces; do not duplicate the hit-test skill. [S43]
- **SK-009 CONNECT:** Geospatial Depth requires Geospatial + Streetscape modes but does not create a geographical anchor by itself. [S45]
- **SK-007 EXPAND:** add depth visualization, coordinate-frame and confidence diagnostics.
- **Unresolved:** exact ARCore v1.56 meters API signatures per platform; Unity AR Foundation 6 raw temporal smoothing semantics; tested shader/URP pass configuration; per-device depth quality and thermal budgets.
- **Evidence class:** SOURCE-STATED for exact Google APIs/values; SYNTHESIZED for failure/fallback test protocol. No SOURCE-DEMONSTRATED or hardware-verified procedures claimed.
