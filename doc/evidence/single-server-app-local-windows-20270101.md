# Windows x64 app-local runtime, 2027-01-01

Build `0e1e51a3` used xlang3 SDK `f9c86f710cabf0279a617590ea12644af128a5c1`
and the x64 Visual Studio VC145 CRT. The four redistributables have valid
Microsoft signatures, file version 14.51.36247.0 and hashes matching the
configured redistributable directory.

- The incremental Release build succeeded. All 96 native Windows tests
  passed in 162.79 seconds. The before and after inventories matched across
  7,757 inputs. SHA-256
  `3ce8454ce9e5a1cb477e8a23f84f42f5bf51474b0876b48e283e0a1f4c469976`.
- The release manifest matched all 1,734 files. The SDK check matched 31
  files. Import and delay-import checks covered 32 x64 binaries, including
  the 25 module DLLs under `modules/`. Manifest SHA-256
  `4371b62a0267c6b7792836887887352a54188ede969431f83a2181b0f6a75e24`.
  Executable SHA-256
  `f386cb694f730516ceaf1c79ce82f8eb6fd25c9b384cbf7b23c34dc1f7928ae9`.
- During a synthetic, read-only CLI resume test, the loaded module paths
  confirmed that `xlang3_runtime.dll`, `msvcp140.dll`,
  `msvcp140_atomic_wait.dll`, `vcruntime140.dll` and `vcruntime140_1.dll`
  all came from `build/Release`. The CLI exited successfully.
- The packaged xlang3 runner passed 18 workspace transport and seven storage
  review cases with unchanged inputs. A separate packaged CLI status check
  found the existing preview server ready in its original generation. One
  tray window and one Shell icon belonged to that process. It stayed running
  on its previous build.

The native tests used the original local checkpoint `ff2bef48`. GitHub
declined the workflow update under the current OAuth scope. The published
checkpoint differs only in three CI files retaining the previous SDK pin.
The hosted pin lacks the IPC deadline header. The local SDK and binaries
are unchanged. The package revision metadata and manifest were regenerated
and checked after separating the workflow change.

The Windows CI inventory was compared statically against 197 local registrations
plus the hosted trust contract. The 101 Node registrations, hosted workflow,
new server startup, installed-service behavior and other operating systems were
outside this check.
