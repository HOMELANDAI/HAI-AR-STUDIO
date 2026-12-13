# `services/kimodo-worker` — Isolated Offline NVIDIA Kimodo Motion Worker (`Phase D / M3N`)

Enforces process isolation, model pinning, licensing guardrails, and live-broadcast mutual exclusion for **NVIDIA Kimodo** (`https://github.com/nv-tlabs/kimodo`).

## Pinned Baseline & Guardrails
- **Model Pin**: `Kimodo-SOMA-RP-v1.2` (`somaskel77` 77-joint SOMA skeleton, `30 fps`, max `10.0s` / `300` frames per single segment). `v1.1` is rejected due to the upstream BONES-SEED train/test split leak; `SMPL-X` variants are rejected due to restrictive non-commercial licensing and lack of `.bvh` export.
- **VRAM Conservation**: Defaults to `TEXT_ENCODER_DEVICE=cpu`, reducing GPU VRAM footprint from `~17 GiB` to `< 3 GiB`.
- **Zero Live-Show Interference**: `evaluateKimodoJobRequest()` rejects any generation request while OBS streaming, OBS recording, or `/program` live capture is active. Generated `.bvh` clips are retargeted offline via `src/features/motion-studio/bvhSomaRetargeter.ts`, hashed with SHA-256, and require explicit producer approval before broadcast playback.
