#pragma once

#include <cmath>
#include <cstdint>

namespace hai::gpu {

enum class TelemetryBackend : std::uint8_t {
  Unprobed = 0,
  Nvml = 1, // NVIDIA Management Library (nvmlDeviceGetMemoryInfo_v2 / UtilizationRates)
  Dxgi = 2, // Windows DXGI 1.4 IDXGIAdapter3::QueryVideoMemoryInfo (NVIDIA, AMD, Intel)
};

enum class VramPressure : std::uint8_t {
  Unknown = 0,
  Nominal = 1,  // used / budget < 0.78
  Elevated = 2, // 0.78 <= used / budget < 0.90
  Critical = 3, // used / budget >= 0.90
};

struct GpuTelemetrySnapshot {
  std::uint32_t adapter_index{0};
  TelemetryBackend backend{TelemetryBackend::Unprobed};
  std::uint64_t sampled_at_us{0};
  // 64-bit byte counters prevent the 4 GiB uint32 wraparound present in Win32_VideoController.AdapterRAM.
  std::uint64_t vram_used_bytes{0};
  std::uint64_t vram_budget_bytes{0};
  std::int32_t gpu_utilization_pct{-1};     // -1 when unavailable (e.g. DXGI-only path)
  std::int32_t encoder_utilization_pct{-1}; // NVENC / AMF encoder load when reported, -1 otherwise
  std::int32_t temperature_celsius{-1};
};

inline constexpr VramPressure classify_vram_pressure(
    std::uint64_t used_bytes,
    std::uint64_t budget_bytes) noexcept {
  if (budget_bytes == 0) {
    return VramPressure::Unknown;
  }
  const double ratio = static_cast<double>(used_bytes) / static_cast<double>(budget_bytes);
  if (ratio >= 0.90) {
    return VramPressure::Critical;
  }
  if (ratio >= 0.78) {
    return VramPressure::Elevated;
  }
  return VramPressure::Nominal;
}

inline constexpr bool is_valid_snapshot(const GpuTelemetrySnapshot& snap) noexcept {
  if (snap.backend == TelemetryBackend::Unprobed) {
    return snap.vram_budget_bytes == 0;
  }
  if (snap.vram_budget_bytes == 0) {
    return false;
  }
  if (snap.gpu_utilization_pct < -1 || snap.gpu_utilization_pct > 100) {
    return false;
  }
  if (snap.encoder_utilization_pct < -1 || snap.encoder_utilization_pct > 100) {
    return false;
  }
  if (snap.temperature_celsius < -1 || snap.temperature_celsius > 130) {
    return false;
  }
  return true;
}

/**
 * Hardware admission gate for background generative AI jobs (e.g. Kimodo SOMA diffusion).
 * Never permits background jobs while OBS streaming, OBS recording, or live /program
 * rendering is active, or when VRAM pressure is Elevated/Critical.
 */
inline constexpr bool can_admit_background_ai_job(
    const GpuTelemetrySnapshot& snap,
    bool live_program_active,
    bool obs_stream_active,
    bool obs_record_active,
    std::uint64_t required_vram_bytes) noexcept {
  if (live_program_active || obs_stream_active || obs_record_active) {
    return false;
  }
  if (!is_valid_snapshot(snap) || snap.backend == TelemetryBackend::Unprobed) {
    return false;
  }
  const auto pressure = classify_vram_pressure(snap.vram_used_bytes, snap.vram_budget_bytes);
  if (pressure != VramPressure::Nominal) {
    return false;
  }
  if (snap.vram_used_bytes >= snap.vram_budget_bytes) {
    return false;
  }
  const std::uint64_t headroom = snap.vram_budget_bytes - snap.vram_used_bytes;
  return headroom >= required_vram_bytes;
}

} // namespace hai::gpu
