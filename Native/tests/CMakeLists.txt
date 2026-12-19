cmake_minimum_required(VERSION 3.24)
# Standalone console contracts for runners without a matching xlang3 SDK.
# This test executable is never installed or packaged as the product.
project(xMindConsoleContracts LANGUAGES CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
find_package(Threads REQUIRED)
add_executable(console_contract_cli ../apps/cli_main.cpp
  ../src/console_transport.cpp ../src/secret_protection.cpp)
target_include_directories(console_contract_cli PRIVATE ../include ../third_party ../third_party/cpp-httplib)
target_link_libraries(console_contract_cli PRIVATE Threads::Threads)
if(WIN32)
  set(ABSL_ENABLE_INSTALL OFF)
  set(ABSL_PROPAGATE_CXX_STD ON)
  set(RE2_BUILD_TESTING OFF)
  set(RE2_INSTALL OFF)
  add_subdirectory(../third_party/abseil-cpp abseil EXCLUDE_FROM_ALL)
  add_subdirectory(../third_party/re2 re2 EXCLUDE_FROM_ALL)
  target_sources(console_contract_cli PRIVATE
    ../src/windows_workspace.cpp ../src/workspace_tools.cpp ../src/file_patch.cpp
    ../src/path_glob.cpp ../src/path_ignore.cpp ../src/search_pattern.cpp
    ../src/winhttp_stream_transport.cpp ../src/mcp_wire.cpp ../src/mcp_http_metadata.cpp)
  target_link_libraries(console_contract_cli PRIVATE re2::re2 winhttp ws2_32 crypt32 bcrypt shell32)
  if(MINGW)
    target_link_options(console_contract_cli PRIVATE -municode)
  endif()
  if(MSVC)
    target_compile_options(console_contract_cli PRIVATE /utf-8 /bigobj)
  endif()
endif()

if(NOT CMAKE_CROSSCOMPILING)
  enable_testing()
  find_program(XMIND_CONSOLE_NODE NAMES node REQUIRED)
  add_test(NAME console_usage COMMAND "${XMIND_CONSOLE_NODE}"
    "${CMAKE_CURRENT_SOURCE_DIR}/standalone_console_contract.mjs" "$<TARGET_FILE:console_contract_cli>")
  set_tests_properties(console_usage PROPERTIES TIMEOUT 120)
endif()
