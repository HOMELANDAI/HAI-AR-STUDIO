#include "gpu_telemetry_contract.hpp"

#include <cstdint>
#include <iostream>

namespace {

constexpr std::uint64_t kGiB = 1024ULL * 1024ULL * 1024ULL;

int expect_true(bool condition, const char* label, int& passed, int& total) {
  ++total;
  if (condition) {
    ++passed;
    return 0;
  }
  std::cerr << "[FAIL] " << label << "\n";
  return 1;
}

} // namespace

int main() {
  using namespace hai::gpu;
  int passed = 0;
  int total = 0;

  // 1. 64-bit VRAM (>4 GiB) handles 16 GiB & 24 GiB cards without 32-bit wraparound.
  expect_true(
      classify_vram_pressure(4 * kGiB, 16 * kGiB) == VramPressure::Nominal,
      "4 GiB / 16 GiB is Nominal",
      passed,
      total);
  expect_true(
      classify_vram_pressure(13 * kGiB, 16 * kGiB) == VramPressure::Elevated,
      "13 GiB / 16 GiB (81.25%) is Elevated",
      passed,
      total);
  expect_true(
      classify_vram_pressure(22 * kGiB, 24 * kGiB) == VramPressure::Critical,
      "22 GiB / 24 GiB (91.6%) is Critical",
      passed,
      total);
  expect_true(
      classify_vram_pressure(0, 0) == VramPressure::Unknown,
      "zero budget returns Unknown",
      passed,
      total);

  // 2. Valid NVML and AMD DXGI snapshots.
  GpuTelemetrySnapshot nvml_idle{};
  nvml_idle.adapter_index = 0;
  nvml_idle.backend = TelemetryBackend::Nvml;
  nvml_idle.sampled_at_us = 1'000'000;
  nvml_idle.vram_used_bytes = 3 * kGiB;
  nvml_idle.vram_budget_bytes = 16 * kGiB;
  nvml_idle.gpu_utilization_pct = 14;
  nvml_idle.encoder_utilization_pct = 0;
  nvml_idle.temperature_celsius = 49;

  expect_true(is_valid_snapshot(nvml_idle), "NVML 16 GiB snapshot is valid", passed, total);

  GpuTelemetrySnapshot amd_dxgi{};
  amd_dxgi.adapter_index = 0;
  amd_dxgi.backend = TelemetryBackend::Dxgi;
  amd_dxgi.sampled_at_us = 1'000'500;
  amd_dxgi.vram_used_bytes = 5 * kGiB;
  amd_dxgi.vram_budget_bytes = 20 * kGiB;
  amd_dxgi.gpu_utilization_pct = -1; // DXGI memory info has no core utilization counter

  expect_true(is_valid_snapshot(amd_dxgi), "AMD DXGI 20 GiB snapshot is valid", passed, total);

  // 3. Invalid utilization bounds rejected.
  GpuTelemetrySnapshot bad_enc = nvml_idle;
  bad_enc.encoder_utilization_pct = 125;
  expect_true(!is_valid_snapshot(bad_enc), "encoder utilization > 100% rejected", passed, total);

  // 4. Background AI admission gate: allowed offline with 3 GiB Kimodo CPU-text-encoder job.
  expect_true(
      can_admit_background_ai_job(nvml_idle, false, false, false, 3 * kGiB),
      "admits 3 GiB Kimodo job when workstation is idle",
      passed,
      total);

  // 5. Blocked when OBS stream, OBS record, or /program is active.
  expect_true(
      !can_admit_background_ai_job(nvml_idle, false, true, false, 3 * kGiB),
      "blocks background AI when OBS stream is active",
      passed,
      total);
  expect_true(
      !can_admit_background_ai_job(nvml_idle, false, false, true, 3 * kGiB),
      "blocks background AI when OBS record is active",
      passed,
      total);
  expect_true(
      !can_admit_background_ai_job(nvml_idle, true, false, false, 3 * kGiB),
      "blocks background AI when live /program renderer is active",
      passed,
      total);

  // 6. Blocked when 17 GiB GPU-text-encoder Kimodo exceeds remaining headroom on 16 GiB GPU.
  expect_true(
      !can_admit_background_ai_job(nvml_idle, false, false, false, 17 * kGiB),
      "blocks 17 GiB job on 16 GiB card (13 GiB free headroom)",
      passed,
      total);

  std::cout << "[hai-gpu-telemetry-tests] " << passed << "/" << total << " checks passed.\n";
  return passed == total ? 0 : 1;
}
