# HAI KNOWLEDGE / ARCore / REC-001
## Recording and Playback: Capture testable AR sessions in MP4

**Version:** 1.1 | **Canonical skill:** SK-011 | **Sources:** [S37,S38] | **Primary method:** Android Kotlin/Java. **Other documented platform implementations:** Android NDK, Unity AR Foundation (platform-specific code not yet integrated).
**Evidence class:** SOURCE-STATED, not tested; code snippets refer to SDK calls, not a complete Android app or security protocol.

### Objective / design boundary
Capture a real AR session (camera data and tracking sensors) as a dataset that ARCore can later feed into another AR session instead of live camera input. This supports repeatable development/test inputs and prerecorded experiences. Playback is **not frame-deterministic**: detected trackable counts, appearance timing and poses may differ from the recording and across playback runs [S37,S38].
**Scope:** dataset format and capture/playback lifecycle, quality considerations, custom data overview, playback testing strategy, data handling cautions.
**Out of scope:** high-resolution passthrough streaming at native GPU texture quality, synchronization between users, direct visual content effects, automated pixel-perfect regression, full Unity API usage.

### Dataset contents and constraints
- ARCore records a multi-track MP4 with H.264 primary CPU image track, inertial readings and selected metadata. By default, the CPU image used for tracking is **640x480 VGA**, not the displayed high-resolution GPU camera texture [S37].
- A camera config with high-resolution CPU output can yield an additional image stream, but may cost performance and changes which primary video track is displayed; validate the exact camera config before benchmarking [S37].
- A recorded depth-map visualization track is for **preview**, not necessarily equivalent to a native depth texture buffer to use in downstream app logic [S37].
- Dataset metadata can include ARCore/service versions, device fingerprint, and — if Geospatial API is active — estimated location and compass-related data. Treat dataset files as potentially sensitive user/device/location information; obtain appropriate authorization and define data retention/access rules (data categories SOURCE-STATED; privacy governance is SYNTHESIZED operational guidance) [S37].
- A normal MP4 player may play recorded video without ARCore. **That does not mean it can re-execute ARCore tracking or 3D interactions** without a compatible ARCore application/runtime; the raw MP4 is not equivalent to an interactive AR package (SYNTHESIZED interpretation of S37,S38).

### Procedure REC-P-001 — Record an Android ARCore session
**Objective:** save a portable MP4 AR dataset using the Android SDK.
**Requirements:** configured/ready Android `Session`, file URI accessible and writable to app, available storage, appropriate camera and dataset permissions [S38].
1. Create and configure the ARCore `Session`, with the ordinary camera lifecycle inherited from SK-001.
2. Create `RecordingConfig(session)` and call `setMp4DatasetUri(destination)` where destination is an MP4 URI [S38].
3. Decide whether to stop automatically on pause with `.setAutoStopOnPause(true)`; this example behavior is NOT universal for every use case [S38].
4. Call `session.startRecording(recordingConfig)` **before first** `session.resume()` to capture from the session start; alternatively call `startRecording` during a running session for a partial segment [S38].
5. Resume session to begin recording; poll `session.getRecordingStatus()` (`RecordingStatus`) to confirm session capture [S38].
6. To end capture without pausing the AR session, call `session.stopRecording()`; handle `RecordingFailedException` in Java [S38].
7. Verify the file exists, can be read by the target playback component, and retains expected metadata/tracks. Keep a sidecar manifest with device, SDK, camera config, date, site and permissions (SYNTHESIZED QA method).
**Expected:** an MP4 dataset that the ARCore Playback API can consume. **Recovery:** verify writable/seekable destination and matching runtime mode; inspect `RecordingStatus` and errors [S38].

### Procedure REC-P-002 — Play a recorded Android dataset
**Objective:** substitute recorded data for a live camera session.
1. Initialize/configure a supported `Session` (without incompatible Shared Camera playback) [S38].
2. Use `session.setPlaybackDatasetUri(recordingUri)` **before the first `session.resume()`**, where URI references a seekable MP4 resource [S38, S39].
3. Resume. ARCore processes recording as session input at **real-time playback speed**; it is not a time-scrubbable simulation [S38].
4. Use `session.getPlaybackStatus()` to check `PlaybackStatus` and detect normal finish/failure [S38].
5. To restart from the beginning, `pause()`, set the **same** playback URI again, then `resume()` [S38].
6. To change datasets, `pause()`, set the **new** URI, `resume()` [S38].
7. Be aware that `pause()` during playback does NOT pause the underlying MP4 timeline; frames and sensor data are discarded during AR pause, causing potentially degraded tracking after resume [S38]. To inspect from start, explicitly re-set URI as in step 5.
8. Compare app behavior with stated tolerances (object presence, tracking transitions, errors); do not require identical geometric tracking outputs across repeated passes [S38].
**Expected:** data-driven AR session using recording. **Known failure:** `setPlaybackDatasetUri` throws for non-seekable URIs and can fail for incompatible features; test with file URI and supported session mode [S39].

### Decisions, limitations and anti-patterns
| IF | THEN | Evidence |
|---|---|---|
| Need to test same location repeatedly without physical visit | Record onsite once, replay in development to reduce repeat visits | S37 |
| Require bit-identical trackables and poses across passes | Do not treat ARCore playback as deterministic; log tolerances instead | S38 |
| Want high-res image recording | Choose a high-res **CPU** camera config and profile impact; GPU passthrough texture is not automatically recorded | S37 |
| Capturing Shared Camera session | Recording is supported, but **playback with Shared Camera is not** per guide | S38 |
| Testing Cloud Anchor behavior on recorded data | Hosting/resolving Cloud Anchors can occur during recording/playback, subject to normal service conditions | S38 |
| Playback is paused mid-dataset | Expect timeline to keep advancing; restart to avoid tracking discontinuity | S38 |
| MP4 includes Geospatial session metadata | Apply explicit consent, file access, retention and transport controls | S37 (data), SYNTHESIZED (governance) |

### Recording quality controls (proposed, not executed)
1. Record one low-texture room, one busy street and one well-lit tabletop using same hardware.
2. Store device Android build, ARCore SDK version, Google Play Services for AR version, camera config and source date.
3. During playback log plane count/tracking state over time, compare distributions rather than exact frames.
4. Verify data-set playback from content URI and app-private file URI to identify seekability issues.
5. Verify cleanup/no stale file handles, adequate disk, and restricted access before sharing externally.

### Explicit unanswered details
- End-to-end Unity/AR Foundation 6 dataset recording API and data-track signatures need version-specific extraction.
- Whether a target device/app supports high-res CPU tracking recording at acceptable frame rate requires physical profiling.
- How to export/cleanse sensitive sensor/location metadata before redistribution remains unverified; do not assume video trimming removes metadata.
