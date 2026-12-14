#include "a2f_frame_contract.hpp"

#include <array>
#include <cmath>
#include <iostream>
#include <limits>

namespace {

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
  using namespace hai::a2f;
  int passed = 0;
  int total = 0;

  // 1. Valid 16 kHz 20 ms mono PCM speech frame (320 samples).
  std::array<float, 320> pcm{};
  pcm.fill(0.25f);
  PcmAudioChunkView valid_pcm{pcm.data(), pcm.size(), 16000, 20'000};
  expect_true(is_valid_pcm_chunk(valid_pcm), "16 kHz 20 ms float32 PCM chunk accepted", passed, total);

  // 2. Invalid sample rate & NaN audio samples rejected.
  PcmAudioChunkView bad_rate{pcm.data(), pcm.size(), 11025, 20'000};
  expect_true(!is_valid_pcm_chunk(bad_rate), "unsupported 11025 Hz rate rejected", passed, total);

  pcm[10] = std::numeric_limits<float>::quiet_NaN();
  expect_true(!is_valid_pcm_chunk(valid_pcm), "NaN PCM audio sample rejected", passed, total);

  // 3. 52-blendshape clamping & NaN rejection.
  BlendshapeFramePacket pkt{};
  pkt.sequence = 7;
  pkt.audio_timestamp_us = 40'000;
  pkt.host_timestamp_us = 1'500'000;
  pkt.weights[24] = 1.35f;  // jawOpen overshoot -> clamped to 1.0
  pkt.weights[25] = -0.15f; // negative -> clamped to 0.0
  pkt.emotions[6] = 0.8f;   // joy

  expect_true(sanitize_and_validate_packet(pkt), "valid packet sanitized", passed, total);
  expect_true(pkt.weights[24] == 1.0f && pkt.weights[25] == 0.0f, "weights clamped [0..1]", passed, total);

  BlendshapeFramePacket nan_pkt = pkt;
  nan_pkt.weights[0] = std::numeric_limits<float>::quiet_NaN();
  expect_true(!sanitize_and_validate_packet(nan_pkt), "NaN blendshape weight rejected", passed, total);

  // 4. Neutral fallback packet zeroes all 52 weights and sets neutral_fallback flag.
  const auto fallback = make_neutral_fallback_packet(8, 1'600'000);
  expect_true(
      fallback.neutral_fallback && fallback.weights[24] == 0.0f,
      "neutral fallback packet is deterministic zero-weight",
      passed,
      total);

  // 5. emotionExecutor VRAM budget guard (mitigates upstream Audio2Face-3D Issue #5).
  expect_true(
      within_executor_vram_budget(1800ULL * 1024ULL * 1024ULL),
      "1.8 GiB executor allocation within 2.5 GiB cap",
      passed,
      total);
  expect_true(
      !within_executor_vram_budget(4096ULL * 1024ULL * 1024ULL),
      "4.0 GiB runaway emotionExecutor allocation flagged over budget",
      passed,
      total);

  std::cout << "[hai-a2f-contract-tests] " << passed << "/" << total << " checks passed.\n";
  return passed == total ? 0 : 1;
}
