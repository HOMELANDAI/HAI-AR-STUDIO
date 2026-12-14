#include "capture_contract.hpp"

#include <k4a/k4a.hpp>

#include <chrono>
#include <cstdlib>
#include <iostream>
#include <stdexcept>
#include <string>

namespace {

struct ProbeOptions {
    std::uint32_t device_index = 0;
    std::size_t target_frames = 120;
    bool dump_calibration = false;
};

ProbeOptions parse_args(int argc, char** argv) {
    ProbeOptions opts;
    for (int i = 1; i < argc; ++i) {
        const std::string arg = argv[i];
        if (arg == "--dump-calibration") {
            opts.dump_calibration = true;
        } else if (arg == "--frames" && i + 1 < argc) {
            const long long val = std::stoll(argv[++i]);
            if (val < 1 || val > 100000) {
                throw std::invalid_argument("--frames must be between 1 and 100000");
            }
            opts.target_frames = static_cast<std::size_t>(val);
        } else if (arg == "--device" && i + 1 < argc) {
            const long long idx = std::stoll(argv[++i]);
            if (idx < 0 || idx > 16) {
                throw std::invalid_argument("--device must be between 0 and 16");
            }
            opts.device_index = static_cast<std::uint32_t>(idx);
        } else {
            throw std::invalid_argument("Unknown argument: " + arg);
        }
    }
    return opts;
}

struct CameraSessionGuard {
    k4a::device& device;
    bool active = false;
    ~CameraSessionGuard() {
        if (active) {
            try {
                device.stop_cameras();
            } catch (...) {
                // Never throw from destructor during fault unwind.
            }
        }
    }
};

void print_intrinsics_json(const char* name, const k4a_calibration_camera_t& cam) {
    const auto& p = cam.intrinsics.parameters.param;
    std::cout << "  \"" << name << "\": {"
              << "\"width\": " << cam.resolution_width << ", "
              << "\"height\": " << cam.resolution_height << ", "
              << "\"fx\": " << p.fx << ", \"fy\": " << p.fy << ", "
              << "\"cx\": " << p.cx << ", \"cy\": " << p.cy << ", "
              << "\"k1\": " << p.k1 << ", \"k2\": " << p.k2 << ", "
              << "\"p1\": " << p.p1 << ", \"p2\": " << p.p2 << ", "
              << "\"k3\": " << p.k3 << ", \"k4\": " << p.k4 << ", "
              << "\"k5\": " << p.k5 << ", \"k6\": " << p.k6 << "}";
}

} // namespace

/**
 * HAI AR Studio — Finite Windows x64 Azure Kinect Sensor SDK 1.4.2 Capture Probe (Gate G10 / K2-K3).
 *
 * Acquires synchronized 1280x720 BGRA32 + 640x576 NFOV_UNBINNED DEPTH16 frames at 30 FPS,
 * validates every buffer against `hai::camera::capture_contract`, records independent
 * color/depth device timestamps and skew, and guarantees camera shutdown before handle close.
 * Sensor capture is deliberately decoupled from Body Tracking SDK 1.1.2 / DirectML.
 */
int main(int argc, char** argv) {
    try {
        const ProbeOptions opts = parse_args(argc, argv);
        const std::uint32_t installed = k4a::device::get_installed_count();
        if (installed == 0) {
            std::cerr << "ERROR: No Azure Kinect DK devices detected on USB3.\n";
            return 2;
        }
        if (opts.device_index >= installed) {
            std::cerr << "ERROR: Requested --device " << opts.device_index
                      << " but only " << installed << " device(s) detected.\n";
            return 2;
        }

        k4a::device device = k4a::device::open(opts.device_index);
        const k4a_hardware_version_t fw = device.get_version();

        k4a_device_configuration_t cfg = K4A_DEVICE_CONFIG_INIT_DISABLE_ALL;
        cfg.color_format = K4A_IMAGE_FORMAT_COLOR_BGRA32;
        cfg.color_resolution = K4A_COLOR_RESOLUTION_720P;
        cfg.depth_mode = K4A_DEPTH_MODE_NFOV_UNBINNED;
        cfg.camera_fps = K4A_FRAMES_PER_SECOND_30;
        cfg.synchronized_images_only = true;

        const k4a::calibration calibration =
            device.get_calibration(cfg.depth_mode, cfg.color_resolution);

        if (opts.dump_calibration) {
            const auto& ext =
                calibration.extrinsics[K4A_CALIBRATION_TYPE_DEPTH][K4A_CALIBRATION_TYPE_COLOR];
            std::cout << "{\n"
                      << "  \"sdk\": \"1.4.2\",\n"
                      << "  \"rgb_firmware\": \"" << fw.rgb.major << '.' << fw.rgb.minor << '.' << fw.rgb.iteration << "\",\n"
                      << "  \"depth_firmware\": \"" << fw.depth.major << '.' << fw.depth.minor << '.' << fw.depth.iteration << "\",\n";
            print_intrinsics_json("color_720p", calibration.color_camera_calibration);
            std::cout << ",\n";
            print_intrinsics_json("depth_nfov_unbinned", calibration.depth_camera_calibration);
            std::cout << ",\n  \"depth_to_color_translation_mm\": ["
                      << ext.translation[0] << ", "
                      << ext.translation[1] << ", "
                      << ext.translation[2] << "]\n}\n";
        }

        CameraSessionGuard session{device, false};
        device.start_cameras(&cfg);
        session.active = true;

        hai::camera::PairTiming timing;
        std::size_t valid_pairs = 0;
        std::size_t timeouts = 0;
        std::size_t total_nonzero_depth = 0;

        while (valid_pairs < opts.target_frames) {
            k4a::capture capture;
            if (!device.get_capture(&capture, std::chrono::milliseconds(1000))) {
                if (++timeouts > 5) {
                    throw std::runtime_error("Exceeded 5 consecutive 1000ms capture timeouts.");
                }
                continue;
            }
            timeouts = 0;

            const k4a::image color = capture.get_color_image();
            const k4a::image depth = capture.get_depth_image();
            if (!color || !depth) {
                throw std::runtime_error("Synchronized capture missing color or depth image.");
            }

            const hai::camera::FrameLayout color_layout{
                static_cast<std::size_t>(color.get_width_pixels()),
                static_cast<std::size_t>(color.get_height_pixels()),
                static_cast<std::size_t>(color.get_stride_bytes()),
                color.get_size(),
                hai::camera::Format::bgra8
            };
            const hai::camera::FrameLayout depth_layout{
                static_cast<std::size_t>(depth.get_width_pixels()),
                static_cast<std::size_t>(depth.get_height_pixels()),
                static_cast<std::size_t>(depth.get_stride_bytes()),
                depth.get_size(),
                hai::camera::Format::depth16_mm
            };

            if (!hai::camera::valid_layout(color_layout) || !hai::camera::valid_layout(depth_layout)) {
                throw std::runtime_error("Captured color or depth buffer failed FrameLayout validation.");
            }

            total_nonzero_depth += hai::camera::nonzero_depth_pixels(depth.get_buffer(), depth_layout);
            timing.observe(
                static_cast<std::uint64_t>(color.get_device_timestamp().count()),
                static_cast<std::uint64_t>(depth.get_device_timestamp().count())
            );
            ++valid_pairs;
        }

        session.active = false;
        device.stop_cameras();
        device.close();

        std::cout << "HAI Kinect capture probe completed: pairs=" << valid_pairs
                  << " nonmonotonic=" << timing.nonmonotonic
                  << " max_abs_skew_us=" << timing.max_abs_skew_us
                  << " mean_valid_depth_px=" << (valid_pairs ? total_nonzero_depth / valid_pairs : 0)
                  << '\n';
        return 0;
    } catch (const std::exception& ex) {
        std::cerr << "HAI Kinect capture probe failed: " << ex.what() << '\n';
        return 1;
    }
}
