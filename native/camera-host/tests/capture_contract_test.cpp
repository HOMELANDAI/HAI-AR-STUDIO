#include "capture_contract.hpp"
#include <array>
#include <cmath>
#include <iostream>

using namespace hai::camera;

int main() {
    int failures = 0;
    const auto check = [&](bool ok, const char* label) {
        if (!ok) { ++failures; std::cerr << "FAIL: " << label << '\n'; }
    };
    check(valid_layout({1280, 720, 5120, 3686400, Format::bgra8}), "BGRA layout");
    check(valid_layout({640, 576, 1280, 737280, Format::depth16_mm}), "DEPTH16 layout");
    check(!valid_layout({640, 576, 1279, 737280, Format::depth16_mm}), "short stride");
    check(!valid_layout({640, 576, 1280, 737279, Format::depth16_mm}), "short buffer");
    check(!valid_layout({0, 576, 1280, 737280, Format::depth16_mm}), "zero dimension");
    check(!valid_layout({std::numeric_limits<std::size_t>::max(), 1, 16, 16, Format::depth16_mm}), "overflow");

    // Two 2-pixel rows, each with two bytes of padding. Padding is not depth.
    const std::array<std::uint8_t, 12> depth{0, 0, 0xE8, 0x03, 9, 9, 1, 0, 0, 0, 8, 8};
    const FrameLayout small_depth{2, 2, 6, 12, Format::depth16_mm};
    check(nonzero_depth_pixels(depth.data(), small_depth) == 2, "stride-aware depth count");
    check(!read_depth_mm(depth.data(), small_depth, 0, 0).has_value(), "zero depth returns nullopt");
    check(read_depth_mm(depth.data(), small_depth, 1, 0).value_or(0) == 1000, "little-endian 1000mm decode");

    bool rejected = false;
    try { (void)nonzero_depth_pixels(depth.data(), {2, 2, 6, 11, Format::depth16_mm}); }
    catch (const std::invalid_argument&) { rejected = true; }
    check(rejected, "reject truncated depth");

    // SC-02 basis conversion: diag(0.001, -0.001, -0.001) and reject invalid z_mm <= 0.
    const auto pt = kinect_mm_to_hai_meters(500.0, 250.0, 2000.0);
    check(pt.has_value() &&
          std::abs(pt->x - 0.5) < 1e-9 &&
          std::abs(pt->y - (-0.25)) < 1e-9 &&
          std::abs(pt->z - (-2.0)) < 1e-9,
          "Kinect optical mm -> HAI canonical meters");
    check(!kinect_mm_to_hai_meters(0.0, 0.0, 0.0).has_value(), "reject zero optical Z depth");

    PairTiming timing;
    timing.observe(0, 20);
    timing.observe(33333, 33323);
    timing.observe(33333, 66666);
    check(timing.count == 3 && timing.nonmonotonic == 1, "independent timestamp ordering");
    check(timing.max_abs_skew_us == 33333, "absolute device skew");

    if (!failures) std::cout << "All 14 camera contract checks passed\n";
    return failures ? 1 : 0;
}
