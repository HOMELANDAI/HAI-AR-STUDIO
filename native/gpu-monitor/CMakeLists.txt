cmake_minimum_required(VERSION 3.20)
project(hai_gpu_monitor LANGUAGES CXX)

option(HAI_WITH_NVML "Enable NVIDIA NVML dynamic telemetry loader" OFF)
option(HAI_WITH_DXGI "Enable Windows DXGI 1.4 IDXGIAdapter3 VRAM budget query" OFF)

enable_testing()
add_executable(hai-gpu-telemetry-tests tests/gpu_telemetry_contract_test.cpp)
target_compile_features(hai-gpu-telemetry-tests PRIVATE cxx_std_17)
target_include_directories(hai-gpu-telemetry-tests PRIVATE src)
add_test(NAME gpu-telemetry-contract COMMAND hai-gpu-telemetry-tests)
