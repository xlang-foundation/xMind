# Rust test counts on macOS and Linux

On macOS 26.7.3 arm64, compile a test harness with rustc 1.99.0 and
feed stdout to a small C++20 driver calling agentflow::reported_tests::footer.
The original parser returned null for the failed suite. The updated
parser checked the header, each named verdict and the final totals.
The error description and test names were absent from the summary.

```rust
#[test] fn sum(){ assert_eq!(2+2,4); }
#[test] #[ignore="requires network"] fn remote(){}
#[test] fn failure(){assert_eq!(3,4);}
```

| Invocation | Total | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: | ---: |
| cargo test --lib -- --test-threads=1 | 3 | 1 | 1 | 1 |
| cargo test --lib -- --skip failure | 2 | 1 | 0 | 1 |
| Standalone rustc test binary with filter absent | 0 | 0 | 0 | 0 |

The offline Cargo manifest used this source as its library with doctests
off and a second integration target containing one passing test.
The failed command exited 101. Running both targets with the failure
filtered out returned two summaries and the parser declined to merge
them. See [the reporting contract](../native-interactive-cli.md).

Native POSIX command tests cover mixed, malformed, incomplete and repeated
summaries. The application CLI contract verifies the saved output path
through the executable and the embedding client. Renderer tests cover
the shared process display and browser Activity. These tests used
fixtures. The real Rust harness ran separately on Mac. No live model
was involved.

Mac CTest passed 60/60 in 41.03 seconds. The browser and editor suite
passed 1,212 tests with no skips. Restarting the idle Mac owner preserved
both workspace snapshots. Edge 159.0.4402.72 passed the startup check.
Linux 6.12.115-0-virt aarch64 passed commands and application_cli using
the web contract guest with rebuilt binaries, updated CLI contract,
application client and usage schema. Both guest exits and hashes matched.

| Artifact | SHA-256 |
| --- | --- |
| Mac xmind | d1a5fa7eac4b2e41a848bbb64c3e8073d963408829cdeeffe437772df109937c |
| Linux xmind | 6c0f97b32d3f79e8f80a1aaa1834822773b5be50d35d23b3d33767f51660d249 |
| protocol917.cpio | ce5d32d984937f2e7eceb0da39844f35b494efc2234d239c05816d73fa1f0135 |

## A successful command can have no passing tests

Build the harness above with `rustc --test` and run the binary with
`--exact remote`. On this Mac the process exited zero with 0 passed,
0 failed, 1 ignored and 2 filtered out. The parser returned one selected
test and one skip. The new command contract failed against the previous
agent with `ignored-only run looked verified`.

Run `ctest -R '^native_posix_commands_contract$' --output-on-failure`
after building. It checks the guidance, recorded counts and final
verification warning, mixed todo and skipped results, partial cancellation
and a later valid pass. The browser layout and VS Code renderer tests
exercise the new label using receipts. The Edge check covers startup,
workspace, composer, Activity and Metrics. It does not run Rust through
the provider.

Mac CTest passed 60/60 in 39.59 seconds. The browser and editor suite
passed 1,212 tests with zero skips. The idle service restart preserved
both workspace snapshots. Linux 6.12.115-0-virt ARM64 passed commands,
application_cli and web_ui in local guests. Edge 159.0.4402.72 on the
Mac passed startup against both operating systems.

| Artifact | SHA-256 |
| --- | --- |
| Mac xmind | b3ec34383f483853247e1c4693dca69bfc7f18b685e61b72997e862ee95226de |
| Linux xmind | 647f1653d0d6d8123e70bac70ead680a59c089a7341a49875e73101616537fbf |
| protocol920.cpio | db83ae4b764731f851e3c01980525e1b9cd72c823dbaf153991094391aa5c323 |
