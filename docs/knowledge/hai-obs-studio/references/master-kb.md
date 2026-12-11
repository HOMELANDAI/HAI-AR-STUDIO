# HAI OBS STUDIO - Master Knowledge Base

## Table of contents

1. Scope and maturity
2. Core Architecture & Project Management
3. Scene Composition & Modular Production
4. Canvas, Resolution & Aspect Ratio
5. Capture Sources & Media
6. Overlays, Alerts & Broadcast Graphics
7. Live Switching & Production Control
8. Audio Routing & Processing
9. Recording & Post-Production Capture
10. Livestream Configuration
11. Vertical & Multiplatform Streaming
12. Replay, Backtrack & Clip Capture
13. Performance & Troubleshooting
14. Network & Distributed Production
15. Virtual Camera & External App Delivery
16. Canonical troubleshooting rules
17. Version-control rules
18. Skill progression
19. Unresolved knowledge / research queue

---

# 1. Scope and maturity

## Domain

OBS Studio production systems.

## Current capability level

Strong foundation and intermediate production architecture; meaningful advanced knowledge in modular scene design, recording architecture, overlays, audio concepts, vertical production, replay concepts, and systematic troubleshooting.

## Current weakness

Parameter-level modern precision is incomplete. The KB does not yet contain fully verified current presets for every encoder/platform/plugin combination. Never substitute generic settings for missing current evidence.

## Canonical focused domains

- Core Architecture & Project Management
- Scene Composition & Modular Production
- Audio Routing & Processing
- Recording & Post-Production Capture
- Livestream Configuration
- Vertical & Multiplatform Streaming
- Overlays, Alerts & Broadcast Graphics
- Live Switching & Production Control
- Replay, Backtrack & Clip Capture
- Performance & Troubleshooting
- Network & Distributed Production
- Virtual Camera & External App Delivery

---

# 2. Core Architecture & Project Management

## Canonical mental model

`OBS -> Profile + Scene Collection -> Scenes -> Sources -> filters/routing -> Program -> recording / stream / Virtual Camera`

## Scene

A Scene is a complete production/layout state. Established examples include:

- Starting Soon
- Camera
- Screen Share
- Picture-in-Picture
- Gameplay
- Just Chatting
- Intermission
- BRB
- Stream Ending

### Principle

Build scenes around meaningful show/production states rather than arbitrary source groupings.

## Source

A Source is an individual input or visual/audio element inside a Scene. Known source classes include camera/video capture, display capture, window/application capture, Media Source, Image Source, Browser-based elements, and nested Scenes.

## Profiles vs Scene Collections

### Profile

Use for output/configuration-oriented settings such as stream/recording configuration and video/output settings.

### Scene Collection

Use for Scenes, Sources, layout/show structure, and related collection-level production configuration.

### Decision rule

- Need a different output/configuration environment -> Profile.
- Need a different show/layout structure -> Scene Collection.

Do not conflate them.

## External asset dependencies

Treat overlays, transitions, media, music, alerts, and branding as production dependencies. Store them deliberately so OBS references can be restored and repaired.

Suggested organizational categories are a synthesized implementation, not a source-mandated standard:

- OVERLAYS
- SCREENS
- TRANSITIONS
- ALERTS
- BRANDING
- MUSIC
- MEDIA

---

# 3. Scene Composition & Modular Production

## Source stack

OBS Sources are composited in stack order.

**Higher source = visually in front of lower source.**

### Troubleshooting

Symptom: overlay hides camera/game.

Test: inspect source order.

Correction: move sources into intended foreground/background order.

## Source transform

Known operations:

- resize
- reposition
- crop
- layer/order
- picture-in-picture composition

Source-derived crop modifiers:

- Windows: Alt while cropping/resizing.
- macOS: Option while cropping/resizing.

Treat shortcuts as version/OS contextual if behavior changes.

## Groups

Use Groups when related sources should move/scale together inside a scene.

Example camera group:

- camera
- camera frame
- decorative element

### Failure mode

Symptom: camera and frame drift out of alignment.

Cause: independently transformed related elements.

Correction: group the related elements or use a reusable nested module.

## Nested Scenes

An entire Scene can be inserted as a Source inside another Scene.

Use nesting for reusable modules across multiple production states.

Example:

`CAMERA MODULE -> camera + crop + filter + frame`

Reuse inside:

- Gameplay
- Just Chatting
- Intermission

### Decision rule

- Need coordinated elements inside one layout -> Group.
- Need a reusable complete component across multiple layouts -> Nested Scene.

## Picture-in-picture

Canonical method:

1. Start from or duplicate an appropriate scene.
2. Add/reuse screen/application capture.
3. Add/reuse camera source.
4. Scale/reposition/crop camera.
5. Verify source stack.

Do not recreate the same hardware capture source unnecessarily when an existing configured source can be reused.

## Image Mask/Blend

Use for non-rectangular source presentation such as circular/rounded/custom camera shapes and graphic cutouts.

Store as a source-styling/filter method, not a separate capability for every shape.

## LUT / live color treatment

Use LUT filters to apply source color treatment or a stylized look. Current KB establishes the mechanism but not a complete color-management pipeline.

---

# 4. Canvas, Resolution & Aspect Ratio

## Base vs Output

- Base (Canvas) Resolution = working composition size.
- Output Resolution = delivered/scaled size.

A simple workflow may keep them equal, but this is not universally required.

## Established examples

- Horizontal 1080p example: 1920 x 1080.
- Vertical 9:16 example: 1080 x 1920.

Do not treat these examples as universal output requirements.

## Nonstandard aspect ratios

The source set establishes awareness of:

- 21:9
- 16:10
- 4:3
- other nonstandard layouts

### Canonical model

`source aspect ratio + output aspect ratio + scaling/cropping strategy`

Avoid assuming every production is 16:9 or 9:16.

## Frame rate

Observed/common frame-rate options in source material include:

- 24
- 25
- 29.97
- 30
- 50
- 60 FPS

### Decision factors

Choose FPS based on:

- source/camera frame rate
- motion demands
- destination/platform requirements
- encoding/system capability

Higher FPS materially increases processing/encoding workload. Prefer a smooth sustainable output over nominally higher resolution/FPS that the system cannot maintain.

---

# 5. Capture Sources & Media

## Display vs Window/Application capture

- Display capture: entire monitor.
- Window/application capture: targeted window/application where supported.

### Decision rule

Use display capture when deliberately presenting an entire dedicated screen; use a targeted capture when isolation/privacy/control is more important.

## Gameplay capture

Windows/macOS gameplay workflows are part of the source set, but exact current procedures remain incompletely extracted and should be verified when platform/version specifics matter.

## Media Source

Use for prerecorded video and local animated visual assets.

Known controls include looping and playback behavior.

### Loop troubleshooting

Symptom: animated overlay/video plays once and stops.

Cause: Loop disabled.

Test: inspect Media Source properties.

Correction: enable Loop when continuous playback is intended.

## Static vs animated local visual assets

- Static image asset -> Image Source.
- Local animated video asset -> Media Source.

Animated assets can increase playback/processing load. Prefer static assets where motion is nonessential and system headroom is limited.

---

# 6. Overlays, Alerts & Broadcast Graphics

## Overlay production model

`external asset library -> correct Source type -> source stack -> Group/nested module -> Scene -> transition -> Program output`

## Scene-state package examples

- Starting Soon
- Gameplay
- Intermission
- BRB
- Stream Ending

These represent operational broadcast states, not merely visual designs.

## Modular overlay construction

A package may separate animated backgrounds from static text or branding. This allows independent replacement/repositioning and more modular scene construction.

## Alerts

Current KB establishes alert visuals and alert audio as a production capability.

Unresolved: a fully verified routing model for alert monitoring, live output, and independent recording tracks.

## Multichat

Current KB establishes:

- audience-visible multichat overlay
- operator-facing multichat dock

Provider-specific setup remains incomplete.

## Browser Source

Browser-based overlays/widgets are a known OBS source class and should be treated separately from local Image/Media assets. Detailed browser-source performance/security/cache behavior remains a research gap.

---

# 7. Live Switching & Production Control

## Studio Mode

Studio Mode separates:

- Preview: next composition/state being prepared.
- Program: current live/recorded output.

Workflow:

`prepare Preview -> inspect/cue -> Transition -> becomes Program`

### Decision rule

Use normal immediate switching when preview validation is unnecessary. Use Studio Mode when timing, cueing, layout verification, or controlled transitions matter.

## Transitions

Known families include:

- basic transitions
- Luma-style transitions
- Stinger transitions

## Stinger transition point

Set the cut point where the animation visually conceals the underlying scene change.

A demonstrated value of about 2000 ms belonged to one specific asset/package and is **not universal**.

## Hotkeys

Known controllable actions include:

- start/stop recording
- start/stop streaming
- scene switching
- source visibility
- mute/push-to-talk style controls
- Replay Buffer operations

This forms a production-control layer above direct mouse/UI operation.

---

# 8. Audio Routing & Processing

## Canonical model

`Capture -> Route -> Process -> Monitor -> Assign -> Stream/Recording Track`

## Basic audio

Known input categories include:

- Desktop Audio
- Mic/Aux
- application audio
- media audio
- alert/widget audio

The Audio Mixer provides visibility, mute control, and per-source management.

Disable unused global audio devices when they create unnecessary or duplicate signal paths.

## Application audio isolation

The source set establishes separate application-audio workflows on Windows and macOS.

Current state: conceptual capability established; exact modern methods are incompletely extracted.

Potential method families must remain context/version-specific:

- native application audio capture where supported
- capture integrated with window/game capture where supported
- plugin/virtual-device fallback

Do not assume availability on every OBS/OS version.

## Source isolation vs recording-track assignment

These are different:

- Source isolation = getting signals into OBS separately.
- Track assignment = deciding which recorded/output tracks receive each signal.

Never collapse them into one step.

## Audio processing

Known filter/process families include:

- Noise Suppression
- Noise Gate
- Expander
- Compressor
- Gain
- Limiter
- VST 2.x plugin processing

The KB does **not** yet contain a universally validated professional microphone-chain order or parameter preset. Do not invent one.

## Audio monitoring

Monitoring is a separate routing decision from whether audio exists in OBS or is sent to Program/recording. Detailed monitor-mode matrices remain incomplete.

## Duplicate/echo diagnostic

Symptom: echo/doubled audio.

Primary test: determine whether the same signal enters OBS through more than one capture path.

Correction: remove or disable the unintended duplicate path, then verify mixer meters and monitoring.

---

# 9. Recording & Post-Production Capture

## Recording vs streaming

Recording prioritizes local quality, storage, editing compatibility, codec/container behavior, and post-production needs.

Do not assume streaming settings are automatically appropriate for local recording.

## Containers

### Direct MP4

Convenient and broadly compatible, but interrupted recording can be less robust depending on workflow/container behavior.

### MKV -> remux

Canonical robustness-oriented method when interruption safety or multiple audio tracks matter:

`record MKV -> remux to MP4 when compatibility/editing requires it`

Treat exact remux menu/UI behavior as version-sensitive if necessary.

## Multiple recording tracks

The KB understands independent track assignment for post-production.

Illustrative track mappings may be useful, but never present an unsourced track-number layout as canonical. Track numbering and routing should match the user's actual production design.

## Advanced recording concepts

Established capability areas include:

- hardware encoding
- custom FFmpeg output
- specialized editing codecs such as ProRes in historical workflows
- simultaneous recording and streaming
- storage-drive considerations
- separate webcam/gameplay visual capture concepts

Exact current encoder/codec settings must be verified before prescription.

## Post-production principle

OBS can be used either to create a finished Program composite or to capture separable production elements for later editing. Design the recording architecture according to the intended post workflow.

---

# 10. Livestream Configuration

## Canonical decision model

`destination platform -> upload capacity -> target resolution/FPS -> encoder availability -> encoder configuration -> bitrate/rate control -> audio -> real-time test -> platform delivery verification`

## Platform is a configuration variable

Known target classes include:

- Twitch
- YouTube
- TikTok
- custom RTMP
- multistream destinations

There is no single universal "best OBS streaming settings" preset.

## System capability

Streaming configuration must be adapted to the actual computer/GPU/CPU and connection. Do not blindly copy maximum-quality settings.

## Exact current settings

The current source set does not yet establish a complete authoritative 2026 matrix for:

- encoder selection
- AV1/HEVC/H.264 decisions
- CBR/VBR/CQP applicability
- bitrates
- keyframe intervals
- NVENC/AMF/QSV presets
- tuning/multipass/profile
- B-frames
- audio bitrate
- platform-specific ceilings

When these matter, verify current official documentation and label external verification separately.

---

# 11. Vertical & Multiplatform Streaming

## Vertical production is a workflow

Distinguish:

- vertical canvas
- vertical scene composition
- vertical source arrangement
- vertical destination delivery
- vertical clipping/backtrack

Do not reduce vertical production to changing dimensions alone.

## TikTok through OBS

A dedicated TikTok workflow exists in the source set, connected to vertical layouts and stream-key/destination setup.

Current state: capability established; exact current eligibility/authentication/stream-key procedure requires verification.

## Multistreaming

Canonical capability: deliver OBS output to multiple destinations.

Known method: Aitum-based multistream workflow.

Current state: plugin-specific output mapping, bitrate allocation, and version behavior need current verification.

---

# 12. Replay, Backtrack & Clip Capture

## Replay Buffer / backtrack concept

Maintain a recent window of content so a notable moment can be saved retrospectively rather than manually recording a permanent clip at the exact moment.

This connects historical Replay Buffer workflows with newer vertical backtrack/clipping workflows.

Unresolved modern details:

- buffer duration
- memory/storage behavior
- encoder interactions
- hotkey flow
- vertical layout integration
- clip naming/storage

---

# 13. Performance & Troubleshooting

## Performance hierarchy

When OBS cannot sustain real-time output, reduce demand systematically.

Established levers include:

- FPS
- resolution
- encoder choice
- CPU encoder preset/workload
- hardware encoding
- scaling strategy
- animated source complexity
- unnecessary filters/processing

### Principle

A smooth sustainable lower-resolution/FPS output can be superior to an unstable higher-resolution/FPS configuration.

## Advanced settings discipline

Do not treat Settings -> Advanced as a generic optimization panel. Change advanced networking/process/monitoring behavior only for a defined requirement or diagnosed problem.

## Preflight test

Before a real session:

1. Make a short test recording.
2. Speak through all required microphones.
3. Exercise critical scenes/transitions.
4. Play required media/sources.
5. Verify audio meters and intended track behavior.
6. Play back the result.
7. Correct failures before production.

This validates the complete signal chain rather than isolated settings.

---

# 14. Network & Distributed Production

## Known concepts

- custom RTMP
- multicasting concepts
- NDI/network video
- dual-PC/distributed production

## NDI principle

Network video can move production signals between systems without requiring every workflow to use a physical capture-card path.

Historical plugin/runtime procedures are version-sensitive and must be verified before current deployment.

---

# 15. Virtual Camera & External App Delivery

## Virtual Camera

OBS can expose the composed output as a webcam-like source to another application.

Canonical workflow:

1. Build/verify the desired OBS Program composition.
2. Start OBS Virtual Camera.
3. In the destination application, choose OBS Virtual Camera as the camera.
4. Switch OBS scenes or play media as required.
5. Verify the destination app receives the intended output.

Use cases include conferencing, presentations, and applications that accept webcam input but do not natively understand OBS scene systems.

---

# 16. Canonical troubleshooting rules

## Animated overlay stops

- Symptom: animation plays once and stops.
- Cause: Loop disabled.
- Test: inspect Media Source Loop.
- Correction: enable Loop when continuous playback is intended.

## Overlay hides camera/game

- Symptom: required content disappears beneath graphic.
- Cause: source order.
- Test: inspect Sources stack.
- Correction: reorder foreground/background.

## Camera/frame become misaligned

- Symptom: frame no longer matches camera.
- Cause: independent transforms.
- Test: inspect Group/nested module structure.
- Correction: group related elements or create reusable scene module.

## Echo/doubled audio

- Symptom: same signal heard twice/echoed.
- Cause: duplicate capture/monitor path.
- Test: mute paths one by one and watch meters.
- Correction: remove unintended duplicate path.

## Scene cut visible through stinger

- Symptom: underlying scene changes before/after visual concealment.
- Cause: wrong transition point.
- Test: preview frame/timing.
- Correction: move cut point to the visual-cover moment. Do not copy another asset's millisecond value blindly.

## System overload

- Symptom: lag, missed real-time performance, encoding/render pressure.
- Possible causes: excessive resolution/FPS, CPU encoder load, source complexity, scaling, filters, insufficient hardware headroom.
- Test: simplify one workload dimension at a time.
- Correction: reduce the bottleneck systematically and re-test.

## Missing/recoverability of external asset

- Symptom: source cannot be restored after project move/reinstall.
- Cause: disorganized/moved dependency path.
- Test: inspect source file location.
- Correction: relink/reorganize assets; maintain deliberate production folders.

---

# 17. Version-control rules

The source set spans roughly 2017-2026. Separate evergreen mechanism from version-sensitive implementation.

## Usually evergreen or relatively stable concepts

- Scenes and Sources
- source-stack compositing
- Groups
- Profiles vs Scene Collections
- nested scenes
- production-state architecture
- conceptual audio routing
- recording container robustness concepts
- preflight testing

## Version-sensitive by default

- encoder names/options
- encoder presets
- AV1/HEVC/H.264 availability
- plugin install steps
- Aitum configuration
- NDI configuration
- platform stream limits
- TikTok access/stream-key method
- OS application-audio capture
- menu paths/UI names
- Replay Buffer details
- Browser Source behavior

## Metadata-year rule

A tutorial title updated to include a newer year does not prove the underlying recorded procedure was recreated in that year. Preserve original publication context when known.

---

# 18. Skill progression

## Foundation

- interface architecture
- Scenes
- Sources
- basic mixer
- canvas/output
- basic recording/stream concepts
- screen capture

## Intermediate

- Studio Mode
- picture-in-picture
- Media Sources
- filters
- Groups
- Profiles
- Scene Collections
- overlays
- Virtual Camera

## Advanced

- nested scenes
- structured audio routing
- multi-track recording
- vertical production
- stingers
- Replay Buffer
- multistreaming
- nonstandard aspect ratios
- systematic performance optimization

## Specialist - still developing

- current TikTok infrastructure
- current Aitum routing
- advanced audio matrices
- distributed/NDI production
- current encoder engineering
- platform-specific optimization
- post-production-oriented multi-element capture

---

# 19. Unresolved knowledge / research queue

Prioritize targeted sources for these gaps rather than more general beginner tutorials.

## Current encoder engineering

Need current official/verified decision models for:

- NVENC / AMD / Quick Sync / x264
- AV1 / HEVC / H.264
- rate control
- keyframe interval
- presets/tuning/multipass/profile
- B-frames and quality features
- recording vs streaming encoder tradeoffs

## Platform-specific streaming

Need current verified:

- Twitch settings/limits
- YouTube settings/limits
- TikTok setup/eligibility/ingest
- multistream constraints

## Audio

Need exact current procedures for:

- Windows application-audio isolation
- macOS application-audio isolation
- monitoring matrix
- alert-audio routing
- live vs recording track design
- professional microphone processing with evidence-based parameter logic

## Plugins / extensions

Need current:

- Aitum Multistream/Vertical setup
- NDI workflow
- Browser Source architecture/performance
- plugin version compatibility

## Replay / clipping

Need current:

- Replay Buffer configuration
- memory/storage behavior
- clip workflow
- vertical backtrack integration

## Production robustness

Need focused knowledge for:

- OBS backup/export/recovery
- moving projects/assets between machines
- relinking missing dependencies
- crash recovery
- standardized preflight/checklist automation

## Hardware capture

Need focused knowledge for:

- capture cards
- consoles
- cameras/capture devices
- color range/format considerations
- dual-PC physical vs network tradeoffs

## Control/automation

Need focused knowledge for:

- Stream Deck
- MIDI/control surfaces
- WebSocket/API automation
- macros/advanced scene switching

## Color

Need focused knowledge for:

- SDR/HDR
- color space/range
- webcam/capture-card color consistency
- LUT pipeline and monitoring
