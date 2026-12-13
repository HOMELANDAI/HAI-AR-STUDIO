cmake_minimum_required(VERSION 3.20)
project(hai_audio2face_host LANGUAGES CXX)

option(HAI_WITH_AUDIO2FACE "Link NVIDIA Audio2Face-3D CUDA/TensorRT SDK on Windows x64" OFF)

enable_testing()
add_executable(hai-a2f-contract-tests tests/a2f_frame_contract_test.cpp)
target_compile_features(hai-a2f-contract-tests PRIVATE cxx_std_17)
target_include_directories(hai-a2f-contract-tests PRIVATE src)
add_test(NAME audio2face-frame-contract COMMAND hai-a2f-contract-tests)

if(HAI_WITH_AUDIO2FACE)
  if(NOT WIN32 OR NOT CMAKE_SIZEOF_VOID_P EQUAL 8)
    message(FATAL_ERROR "Audio2Face-3D host integration targets Windows x64 CUDA/TensorRT")
  endif()
endif()
