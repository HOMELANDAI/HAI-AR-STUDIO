# `native/audio2face-host` — Isolated NVIDIA Audio2Face-3D Native Host Contract (`Phase C / M2N`)

Defines the process-isolated native host contract for **NVIDIA Audio2Face-3D SDK** (`https://github.com/NVIDIA/Audio2Face-3D-SDK`), keeping CUDA and TensorRT completely outside the browser application.

## Architectural Guards
1. **52 ARKit Blendshapes + 10 Emotion Controls**: Delivers sanitized `[0..1]` morph weights over local loopback IPC, with deterministic zero-weight neutral fallback packets on inference timeout.
2. **VRAM Budget Cap (`kDefaultMaxExecutorVramBytes = 2.5 GiB`)**: Guards against high `emotionExecutor` VRAM consumption reported in upstream `Audio2Face-3D-SDK` Issue #5 so OBS `NVENC` and the Three.js compositor are never starved.
3. **License Review Required Before Commercial Distribution**: Verify NVIDIA Audio2Face-3D SDK, Claire/Mark/James model card terms, and TensorRT redistribution terms before bundling binary weights.

## Build & Run Portable Contract Tests
```bash
cmake -S native/audio2face-host -B build/audio2face-host -DHAI_WITH_AUDIO2FACE=OFF
cmake --build build/audio2face-host
ctest --test-dir build/audio2face-host --output-on-failure
```
