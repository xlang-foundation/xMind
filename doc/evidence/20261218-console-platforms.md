# Standalone console platform checks, 2026-12-18

The standalone target builds the real CLI with its transport and authentication
code without installing xMind or loading an xlang3 runtime. It exercises the
existing synthetic HTTP event fixtures for human and JSON usage presentation,
including nested runs and corrupt event rejection. It does not call a model.

From the repository root, use an existing private build location for BUILD.

```sh
cmake -S Native/tests -B "$BUILD" -DCMAKE_BUILD_TYPE=Release
cmake --build "$BUILD" --config Release --parallel 4
ctest --test-dir "$BUILD" -C Release --no-tests=error --output-on-failure
```

Mac arm64, macOS 26.7.3, Node 26.12.0, Ninja Release on base 115adc3a plus
this change. The console_usage test passed twice in 1.08 and 0.78 seconds.
The local build used three jobs. The workflow schedules native builds on
macOS, Windows and Ubuntu. No hosted workflow was run during this check.

## Cross-link checks on this Mac

Zig 0.15.2 with C++20 and -fexperimental-library linked the three POSIX
sources in the test CMake file directly for x86_64-linux-gnu.2.35 and
aarch64-linux-gnu.2.35. Both also linked with section collection disabled.
For x86_64-windows-gnu the initial direct link omitted the workspace and
transport dependencies. The test CMake target includes those dependencies.
The first CMake build then failed in time_zone_info.cc on O_NONBLOCK.
Selecting the existing Windows file opener for MinGW fixed the build.
The Windows build used Ninja, Zig targeting Windows, LLVM resource and
archive tools, and static-library CMake compiler probes.

| Inspected binary | SHA-256 |
| --- | --- |
| Mac native | f57273f203352aec1d68b279b65ed5a2634bf709e3e706fea59a70d468edf90d |
| Windows PE32+ x64 | 5ce8ce5c08df613884e5b4022df55353a7d034ee5454c92469cfb82f74956eb5 |
| Linux ELF x64 | 0180c4639ef3e16cf172dda35530cfebe8fe14e268f4b8cf6f0ea13c024b3a26 |
| Linux ELF arm64 | 56399e4c53ecd636085a11a0c46b166661dce6b81b8ee32db41b3daabc95d12c |

Linux and Windows execution, packaged application behavior and the full
release matrix remain unverified by this check.
