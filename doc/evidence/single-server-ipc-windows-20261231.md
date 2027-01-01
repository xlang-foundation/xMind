# Windows x64 Release and POSIX handoff

The Windows build of xMind `9786a7b083f43ae0f12ee3c1ddbf940e9df3247a`
used MSVC 14.51 and the existing xlang3 Windows SDK at
`f9c86f710cabf0279a617590ea12644af128a5c1`. It used the incremental
Release tree. The packaged `build/Release/xmind.exe` SHA-256 was
`01f61d62def543b3ac6567e3026334901007a5b285091c9ee0ab25c003c616e1`.
All 1,730 files matched the updated package inventory. Its x64 executable
contained the ten original PNG icon frames from 16 through 256 pixels.
The existing desktop owner stayed running on its previous copy.

## Windows checks

CTest passed 96 of 96 native tests in 172.53 seconds, serially. All 96
commands matched the generated registrations after removing the hidden
launcher prefix. The other 101 registrations require Node and were excluded
under the no-Node instruction. The 7,718-entry input and binary inventories
matched before and after the run. Their SHA-256 was
`6b48a2329af72018c36c10c5d5ea1b04335654718293e92b188af9a4b6b77ee8`.

The native request session test uses real xlang3 IPC with a fixture service.
It verifies that pinning a different generation rejects the cached channel
before another service factory or request is invoked. The IPC lifetime,
Windows tray and service contracts, nested human approval and session goal
tests also passed. Service installation, reboot recovery, a second OS login
and a new interactive browser session were outside this run.

## Linux and macOS follow-up

The POSIX client, startup code, fixed workspace catalogue and service
templates are unverified. No service was installed. The Windows results
do not establish POSIX support.

The Linux prerequisite build in Ubuntu 24.04 under WSL stopped at the
user's request after 383 of 386 Ninja steps. GCC 13 was compiling
`src/executor/xlang_vm/xlang_vm_loop.cpp` at `-O3`. Three CPU samples
attributed 93–96% to `bitmap_set_bit`. The compiler and Ninja exited
after the interrupt. Linux xMind had not been built or tested.

The local SDK checkout under `.agentflow/x3-service` has a separate
uncommitted CMake option, `XLANG3_BUILD_TESTS=OFF`, to omit host test
interpreter discovery. It does not change the Windows SDK used here.
The Linux SDK build tree is `.agentflow/linux-ss/sdk`. Reuse the existing
objects where possible and record any optimization changes. Build xMind
with testing enabled and run `native_posix_machine_owner` on an idle
machine before testing installed recovery. Check the service manager's
account, startup, failure restart, throttling and intentional stop separately
on each OS. The POSIX workspace catalogue currently has fixed membership.
