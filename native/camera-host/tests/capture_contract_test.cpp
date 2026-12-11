#include "capture_contract.hpp"
#include <array>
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
    const std::array<std::uint8_t, 12> depth{0,0, 0,1, 9,9, 1,0, 0,0, 8,8};
    check(nonzero_depth_pixels(depth.data(), {2,2,6,12,Format::depth16_mm}) == 2, "stride-aware depth count");
    bool rejected = false;
    try { (void)nonzero_depth_pixels(depth.data(), {2,2,6,11,Format::depth16_mm}); }
    catch (const std::invalid_argument&) { rejected = true; }
    check(rejected, "reject truncated depth");
    PairTiming timing;
    timing.observe(0, 20);
    timing.observe(33333, 33323);
    timing.observe(33333, 66666);
    check(timing.count == 3 && timing.nonmonotonic == 1, "independent timestamp ordering");
    check(timing.max_abs_skew_us == 33333, "absolute device skew");
    if (!failures) std::cout << "All 10 camera contract checks passed\n";
    return failures ? 1 : 0;
}
