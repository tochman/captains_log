cmake_minimum_required(VERSION 3.18)

project(captains_log_whisper)

# The speech engine (spec 007): whisper.cpp at the pinned tag in third_party/whisper.cpp (a git submodule:
# run `git submodule update --init` first), for arm64-v8a only. Adapted from the whisper.cpp Android example
# (examples/whisper.android, MIT). One copy, built with fp16 arithmetic: ggml is built once and shared, so a
# second "plain" copy would not be plain. A phone without fp16 (before Cortex-A55) is reported as unsupported
# by TranscribePlugin and uses the cloud. Always optimised: the example's own debug variant
# built this unoptimised and ran about 25 times too slow (specs/006-whisper-spike/results.md).
set(CMAKE_CXX_STANDARD 17)
set(WHISPER_LIB_DIR "${CMAKE_CURRENT_SOURCE_DIR}/../../../../../../third_party/whisper.cpp" CACHE PATH "whisper.cpp source")
if(NOT EXISTS "${WHISPER_LIB_DIR}/CMakeLists.txt")
  message(FATAL_ERROR "whisper.cpp is missing: run `git submodule update --init` (see deploy/DEVICE-GUIDE.md)")
endif()

set(WHISPER_VERSION "1.9.6") # the pinned tag in third_party/whisper.cpp

set(
    SOURCE_FILES
    ${WHISPER_LIB_DIR}/src/whisper.cpp
    ${WHISPER_LIB_DIR}/src/aneforge/whisper-aneforge.cpp
    ${CMAKE_CURRENT_SOURCE_DIR}/jni.c
    )

find_library(LOG_LIB log)

include(FetchContent)

function(build_library target_name)
    add_library(
        ${target_name}
        SHARED
        ${SOURCE_FILES}
    )

    target_compile_definitions(${target_name} PUBLIC GGML_USE_CPU)
    target_compile_definitions(${target_name} PRIVATE WHISPER_VERSION="${WHISPER_VERSION}")

    if (${target_name} STREQUAL "whisper_v8fp16_va")
        target_compile_options(${target_name} PRIVATE -march=armv8.2-a+fp16)
        set(GGML_COMPILE_OPTIONS                      -march=armv8.2-a+fp16)
    endif ()

        target_compile_options(${target_name} PRIVATE -O3)
        target_compile_options(${target_name} PRIVATE -fvisibility=hidden -fvisibility-inlines-hidden)
        target_compile_options(${target_name} PRIVATE -ffunction-sections -fdata-sections)

        target_link_options(${target_name} PRIVATE -Wl,--gc-sections)
        target_link_options(${target_name} PRIVATE -Wl,--exclude-libs,ALL)
        target_link_options(${target_name} PRIVATE -flto)

    FetchContent_Declare(ggml SOURCE_DIR ${WHISPER_LIB_DIR}/ggml)
    FetchContent_MakeAvailable(ggml)
    target_compile_options(ggml PRIVATE ${GGML_COMPILE_OPTIONS})
    target_link_libraries(${target_name} ${LOG_LIB} android ggml)


endfunction()

if (${ANDROID_ABI} STREQUAL "arm64-v8a")
    build_library("whisper_v8fp16_va")
endif ()

include_directories(${WHISPER_LIB_DIR})
include_directories(${WHISPER_LIB_DIR}/src)
include_directories(${WHISPER_LIB_DIR}/include)
include_directories(${WHISPER_LIB_DIR}/ggml/include)
include_directories(${WHISPER_LIB_DIR}/ggml/src)
include_directories(${WHISPER_LIB_DIR}/ggml/src/ggml-cpu)

