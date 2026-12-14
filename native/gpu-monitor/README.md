# `native/gpu-monitor` — Portable GPU & VRAM Telemetry Subsystem

Provides vendor-neutral 64-bit VRAM budget/usage pressure classification and live-broadcast admission gating for **NVIDIA** (`NVML`) and **AMD / Intel** (`Windows DXGI 1.4 IDXGIAdapter3::QueryVideoMemoryInfo`) GPUs without adding vendor SDK dependencies to the browser bundle.

## Why 64-bit Counters Are Mandatory
Windows `Win32_VideoController.AdapterRAM` is a 32-bit unsigned integer and wraps or caps at `4 GiB`. All HAI telemetry structs use `std::uint64_t` byte counters (`vram_used_bytes`, `vram_budget_bytes`).

## Build & Run Portable Contract Tests
```bash
cmake -S native/gpu-monitor -B build/gpu-monitor -DHAI_WITH_NVML=OFF -DHAI_WITH_DXGI=OFF
cmake --build build/gpu-monitor
ctest --test-dir build/gpu-monitor --output-on-failure
```
