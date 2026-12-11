# HAI ARcore v1.5 - Source Analysis and Deduplication

**Analyzed:** 2026-11-15. **Source input:** user-pasted technology, pricing, GitHub and phased implementation research excerpt. Numeric references 2,4,...55 shown in user excerpt have no accessible bibliography in this message; treat as research claims, not complete citations [S93]. Selected high-impact claims were checked against official primary sources S94-S103.

## Source identity / scope

- S93: User-submitted synthesis, no directly recoverable original bibliography; includes ranking, proposed versions, costs and architecture. Evidence SOURCE-STATED for *what the research recommends*, not for real runtime behavior.
- S94 Google MediaPipe Holistic: published page updated 2026-11-11, primary source, source HTML accessible. 478 face, 33 pose, 42 hand keypoints, optional blendshapes and pose segmentation; web `VIDEO` + rAF pipeline. Page contains 543-versus-553 internal inconsistency.
- S95 Adobe Mixamo FAQ (2021-09-14), primary source: free Adobe ID, commercial royalty-free use, biped humanoid constraints and storage behavior.
- S96 archived Microsoft Sensor SDK repo: archive Aug 22, 2024; v1.4.2 listed. Source status does not prove Windows 11 runtime compatibility.
- S97 official Azure Kinect samples: C++ code transforming 3D skeleton depth-space -> 2D color projection, body matte with depth alignment. Inspect/repair native handle lifetime before reuse.
- S98 OBS official remote-control guide: obs-websocket included since OBS 28, built-in password auth. Remote-control transport, not proof of our specific compositing chain.
- S99/S100 Nuitrack pricing and FAQ: AI $49.99/year, Creative $199/year shown; perpetual sensor-bound alternative. Requirements for each integration and offline/online use differ.
- S101 TouchDesigner official commercial product page: $600 regular commercial perpetual, updates after year $300. NonCommercial free version not valid for paid/promo work.
- S102 DeepAR official pricing: 10 MAU free with watermark; $25/month / 1,000 MAU and $100/month / 5,000 MAU.
- S103 Banuba official price FAQ: custom quote based on platforms/features/MAUs; no numerical production price; 14-day trial from vendor site.

## Canonical integration decisions

| Decision | Disposition | Canonical target | Why |
|---|---|---|---|
| Holistic web combined body/face/hand | EXPAND / METHOD | SK-014 and SK-021 | Same facial and pose outcomes; distinct fused model method, not duplicate skills. |
| Dedicated 4x4 face matrix | KEEP / REFINE | SK-014 | Holistic result schema does not document matrix; Face Landmarker does [S90,S94]. |
| Kinect bridge | ADD | SK-023 | New outcome: native RGBD calibration, skeleton transport into browser. |
| Asset intake & presets | ADD | SK-022 | New outcome: catalog/validate/reuse face/body/hybrid 3D assets. |
| OBS performance live+record / QR | ADD | SK-024 | New outcome: produce controlled live stream and independent local recording; different from SK-011 ARCore dataset recording. |
| Mixamo, glTF pipeline | METHOD | SK-022 | Tool alternatives, not new canonical skills. |
| Nuitrack, TouchDesigner, DeepAR, Banuba | DECISION RULE | SK-023, SK-024, SK-014 | Paid alternatives only upon failed free option or justified creative workload. |
| React/Vite/Three exact version proposals | QUESTION / VERSION | Cross-stack reference | No lockfile or compilation; must pin compatible versions at build time. |

## Unknowns and tests

- Holistic output head pose estimation for rigid mask under fast pitch/yaw; test against Face Landmarker 4x4 matrix.
- Actual Azure Kinect DK sensor and 32-body tracking operation on Windows 11 after unboxing.
- Glowhouse source file types, rigging rights, skeleton convention and animation exports.
- React/Three/OBS composition capture path, alpha handling, independent simultaneous recording and audio latency.
- Performance of cloud fallback, MAU plan licenses, and vendor price changes must be rechecked when buying.
- No local code build, app deployment, device test, OBS session or tracked demo was executed. Registry validation only.
