# HAI OBS STUDIO - Source Registry

## Status key

- **INTEGRATED** - source contributed canonical knowledge.
- **PARTIAL** - source identity/scope is known, but exact parameter-level extraction is incomplete.
- **HOLD** - source is registered but inaccessible or unsupported; contributes no canonical knowledge.
- **VERSION-SENSITIVE** - retain mechanism, but verify exact current implementation before reuse.

## Submitted sources

### OBS-S01 - Primal Video beginner tutorial

- URL: https://youtu.be/B4vV28a8mPM
- Title: How to Use OBS Studio - Complete OBS Tutorial for Beginners (2026!)
- Creator: Justin Brown / Primal Video
- Publication: 2026-08-02
- Status: INTEGRATED
- Role: Foundation
- Main contributions: interface model; scenes/sources; canvas/output/FPS fundamentals; recording/output basics; screen capture; picture-in-picture; media; Studio Mode; basic filters; basic audio; Virtual Camera; preflight testing.
- Limitation: some exact values came from a companion summary rather than a direct full transcript. Treat those as supporting rather than primary transcript evidence.

### OBS-S02 - Tre Rashad advanced setup tutorial

- URL: https://youtu.be/FUoLvtk7pU4
- Title: How To Setup OBS Studio Like A PRO! - Best Settings, Overlays, Audio & MORE
- Creator: Tre Rashad
- Publication: 2026-05-21
- Status: INTEGRATED / PARAMETER DETAILS PARTIAL
- Role: Expansion
- Main contributions: vertical canvas; vertical scenes/sources; gameplay scenes on Windows/macOS; Aitum multistream; TikTok; separated application audio; alerts and alert audio; multichat overlay/dock; vertical backtrack/clipping; separated recording tracks.
- Limitation: plugin-specific and exact routing parameters need deeper direct extraction/current verification.

### OBS-S03 - EposVox master class

- URL: https://youtu.be/nK-Mu7nw5EA
- Title: The Most In-Depth OBS Studio Tutorial Course Ever Made | OBS STUDIO MASTER CLASS 2018
- Creator: EposVox
- Publication: 2017-12-28
- Status: INTEGRATED / VERSION-SENSITIVE
- Role: Deep mechanism and architecture source
- Main contributions: Profiles vs Scene Collections; nested scenes; deeper audio mixer/monitoring/filter/VST concepts; multi-track recording; MKV robustness; FFmpeg/custom recording; performance hierarchy; advanced-settings discipline; Luma/Stinger transitions; LUTs; image masks; nonstandard aspect ratios; separate visual capture concepts; hotkeys; Replay Buffer; custom RTMP; NDI/distributed production.
- Version rule: preserve evergreen mechanisms, but never import 2017 encoder/plugin/UI values into a current workflow without verification.

### OBS-S04 - inaccessible submitted source

- URL: https://youtu.be/sds7a6NQpQY
- Status: HOLD
- Identity/content: Not Established by Current Sources
- Canonical contribution: none

### OBS-S05 - overlay installation tutorial

- URL: https://youtu.be/pxB9ET8gZH0
- Title: How to Install & Use Overlays in OBS | Tutorial
- Creator: Stephen Ellis / Becoming a Creator Podcast
- Publication: 2023-09-16
- Status: INTEGRATED
- Role: Overlay and asset workflow source
- Main contributions: static Image vs animated Media Source; Loop troubleshooting; source-stack layering; grouping related overlay elements; reusing existing capture sources; scene-state layouts; asset organization; stinger transition timing as asset-specific.

### OBS-S06 - inaccessible submitted source

- URL: https://youtu.be/P8kwnBUZilA
- Status: HOLD
- Identity/content: Not Established by Current Sources
- Canonical contribution: none

### OBS-S07 - Cpaws Music streaming settings

- URL: https://youtu.be/gLD38bLE1O0
- Title observed: Best OBS Studio Settings for STREAMING in 2026 (For Beginners)
- Creator: Cpaws Music
- Original publication observed: 2024-10-25
- Status: PARTIAL / VERSION-SENSITIVE
- Role: Streaming-configuration framing
- Main contributions: reinforce separate streaming optimization; low-end system adaptation; platform as a configuration variable; version-control warning when metadata/title year differs from original publication.
- Limitation: exact encoder/bitrate/keyframe/preset/audio/resolution/FPS values were not directly established in the accessible source record and must not be stored as canonical.
- Research note: a newer 2026 source from the same creator was identified during research, but it is not part of the submitted source set and remains an external research target until deliberately ingested.

### OBS-S08 - inaccessible submitted source

- URL: https://youtu.be/Sd3a2KJunOg
- Status: HOLD
- Identity/content: Not Established by Current Sources
- Canonical contribution: none

### OBS-S09 - inaccessible submitted source

- URL: https://youtu.be/BllLN_Vnf7Y
- Status: HOLD
- Identity/content: Not Established by Current Sources
- Canonical contribution: none

## Source handling rule

Registration is not integration. A URL may exist in this registry without contributing any knowledge. Only source-supported, classified, deduplicated material may enter `master-kb.md`.
