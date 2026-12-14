#pragma once
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <limits>
#include <optional>
#include <stdexcept>

namespace hai::camera {
enum class Format { bgra8, depth16_mm };

struct FrameLayout {
    std::size_t width, height, stride_bytes, size_bytes;
    Format format;
};

struct HaiPointMeters {
    double x;
    double y;
    double z;
};

inline bool valid_layout(const FrameLayout& f) noexcept {
    const std::size_t bpp = f.format == Format::bgra8 ? 4 :
                            f.format == Format::depth16_mm ? 2 : 0;
    if (!bpp || !f.width || !f.height || !f.stride_bytes) return false;
    if (f.width > std::numeric_limits<std::size_t>::max() / bpp) return false;
    return f.stride_bytes >= f.width * bpp &&
           f.height <= f.size_bytes / f.stride_bytes;
}

// Safe little-endian uint16 millimeter sample read; 0 mm means invalid/missing depth (SC-04).
inline std::optional<std::uint16_t> read_depth_mm(
    const std::uint8_t* bytes,
    const FrameLayout& f,
    std::size_t x,
    std::size_t y
) {
    if (!bytes || f.format != Format::depth16_mm || !valid_layout(f))
        throw std::invalid_argument("Invalid depth buffer");
    if (x >= f.width || y >= f.height) return std::nullopt;
    const auto* row = bytes + y * f.stride_bytes;
    const auto mm = static_cast<std::uint16_t>(
        static_cast<std::uint16_t>(row[2 * x]) |
        static_cast<std::uint16_t>(static_cast<std::uint16_t>(row[2 * x + 1]) << 8)
    );
    if (mm == 0) return std::nullopt;
    return mm;
}

// Native Kinect Windows x64 DEPTH16 samples are little-endian millimeters.
// Zero indicates missing depth; ignore stride padding and avoid unaligned loads.
inline std::size_t nonzero_depth_pixels(const std::uint8_t* bytes, const FrameLayout& f) {
    if (!bytes || f.format != Format::depth16_mm || !valid_layout(f))
        throw std::invalid_argument("Invalid depth buffer");
    std::size_t count = 0;
    for (std::size_t y = 0; y < f.height; ++y) {
        const auto* row = bytes + y * f.stride_bytes;
        for (std::size_t x = 0; x < f.width; ++x)
            count += (row[2 * x] != 0 || row[2 * x + 1] != 0);
    }
    return count;
}

// Kinect optical camera (+X right, +Y down, +Z forward, millimeters) ->
// HAI canonical camera (+X right, +Y up, -Z forward, meters) at the SAME focal origin (SC-02).
// Does NOT apply depth-to-color extrinsics or claim a shared world origin.
inline std::optional<HaiPointMeters> kinect_mm_to_hai_meters(
    double x_mm,
    double y_mm,
    double z_mm
) noexcept {
    if (!std::isfinite(x_mm) || !std::isfinite(y_mm) || !std::isfinite(z_mm) || z_mm <= 0.0) {
        return std::nullopt;
    }
    return HaiPointMeters{
        0.001 * x_mm,
        -0.001 * y_mm,
        -0.001 * z_mm
    };
}

// A capture groups two distinct device-clock observations, not one timestamp.
// System and host-receive clocks must be retained separately by the adapter.
struct PairTiming {
    std::uint64_t count = 0;
    std::uint64_t nonmonotonic = 0;
    std::uint64_t max_abs_skew_us = 0;
    std::optional<std::uint64_t> last_color_us, last_depth_us;

    void observe(std::uint64_t color_us, std::uint64_t depth_us) noexcept {
        if ((last_color_us && color_us <= *last_color_us) ||
            (last_depth_us && depth_us <= *last_depth_us))
            ++nonmonotonic;
        const auto skew = color_us > depth_us ? color_us - depth_us : depth_us - color_us;
        max_abs_skew_us = std::max(max_abs_skew_us, skew);
        last_color_us = color_us;
        last_depth_us = depth_us;
        ++count;
    }
};
}
