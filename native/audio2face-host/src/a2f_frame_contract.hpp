#pragma once

#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>

namespace hai::a2f {

inline constexpr std::size_t kArkitBlendshapeCount = 52;
inline constexpr std::size_t kEmotionChannelCount = 10;
// Bounded VRAM reserve for Audio2Face-3D + emotionExecutor (upstream Issue #5 mitigation).
inline constexpr std::uint64_t kDefaultMaxExecutorVramBytes = 2560ULL * 1024ULL * 1024ULL; // 2.5 GiB

struct PcmAudioChunkView {
  const float* samples{nullptr};
  std::size_t sample_count{0};
  std::uint32_t sample_rate_hz{0};
  std::uint64_t audio_timestamp_us{0};
};

struct BlendshapeFramePacket {
  std::uint64_t sequence{0};
  std::uint64_t audio_timestamp_us{0};
  std::uint64_t host_timestamp_us{0};
  bool neutral_fallback{false};
  std::array<float, kArkitBlendshapeCount> weights{};
  std::array<float, kEmotionChannelCount> emotions{};
};

inline bool is_valid_pcm_chunk(const PcmAudioChunkView& chunk) noexcept {
  if (chunk.samples == nullptr || chunk.sample_count == 0) {
    return false;
  }
  if (chunk.sample_rate_hz != 16000 && chunk.sample_rate_hz != 24000 && chunk.sample_rate_hz != 48000) {
    return false;
  }
  // Reject chunks > 1 second to bound live/prerecorded inference latency.
  if (chunk.sample_count > chunk.sample_rate_hz) {
    return false;
  }
  for (std::size_t i = 0; i < chunk.sample_count; ++i) {
    if (!std::isfinite(chunk.samples[i]) || std::fabs(chunk.samples[i]) > 1.5f) {
      return false;
    }
  }
  return true;
}

inline constexpr BlendshapeFramePacket make_neutral_fallback_packet(
    std::uint64_t sequence,
    std::uint64_t host_timestamp_us) noexcept {
  BlendshapeFramePacket pkt{};
  pkt.sequence = sequence;
  pkt.audio_timestamp_us = 0;
  pkt.host_timestamp_us = host_timestamp_us;
  pkt.neutral_fallback = true;
  return pkt;
}

inline bool sanitize_and_validate_packet(BlendshapeFramePacket& pkt) noexcept {
  if (pkt.host_timestamp_us == 0) {
    return false;
  }
  for (float& w : pkt.weights) {
    if (!std::isfinite(w)) {
      return false;
    }
    if (w < 0.0f) w = 0.0f;
    if (w > 1.0f) w = 1.0f;
  }
  for (float& e : pkt.emotions) {
    if (!std::isfinite(e)) {
      return false;
    }
    if (e < 0.0f) e = 0.0f;
    if (e > 1.0f) e = 1.0f;
  }
  return true;
}

inline constexpr bool within_executor_vram_budget(
    std::uint64_t executor_allocated_bytes,
    std::uint64_t max_budget_bytes = kDefaultMaxExecutorVramBytes) noexcept {
  return max_budget_bytes > 0 && executor_allocated_bytes <= max_budget_bytes;
}

} // namespace hai::a2f
