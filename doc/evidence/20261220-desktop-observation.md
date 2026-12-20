# Desktop control changes during native reads

On 2026-12-20 the expanded controller test failed against 55daa393 on macOS (desk1586). The fixed controller passed on macOS 26.7.3 arm64 and in a diskless Linux 6.12.115-0-virt aarch64 guest on the same Mac (desk1587). Source and tool manifests matched before and after. The first log check selected stderr. This guest writes its console to stdout, where the same run recorded the contract success line, wait status 0 and XMIND GUEST PASS.

The fake adapter changes focus, accessibility permission or session availability during each of three reads. Inspection must withhold the ticket. An interrupted preflight must prevent dispatch. Interrupted verification after dispatch must report an uncertain outcome and refuse replay. These nine cases test observable state changes across native calls. They cannot detect an intervening change that has already reverted.

With BUILD_TESTING enabled, build xmind_desktop_control_contract and run ctest -R '^native_desktop_control_contract$' --output-on-failure. For the diskless run, compile Native/tests/desktop_control_contract.cpp with Zig 0.15.2 c++ -target aarch64-linux-musl -static -std=c++20 -INative/third_party. Pack the executable as desktop_control with Tools/linux-contract-init.cpp built as static init in a newc archive and pass desktop_control to Tools/linux-contract-vm.swift after the Image and archive paths.

The separate macOS native_desktop_mcp_contract ran against a freshly compiled Objective-C++ peer. Initialization and malformed frame checks passed. Accessibility was false and the bound document returned session_unavailable. No OS permission was changed. Real editor input, saving, Linux AT-SPI and end-to-end agent operation remain unqualified.

| Binary | SHA-256 |
| --- | --- |
| macOS controller test | b398f0a66767d347f033347c7cf8b2d6a21981a2020a5c2320c91b04e11d4762 |
| Linux controller test | 8a38f7881a3bc37f7d6b5160e4dff5ed02207c513d0d870164cfe473e9e516c6 |
| macOS MCP peer | ed1f9f1ef6fc07e1aa323dd9ad274fd23d7d4ec31583b94bf93a72d886587a16 |
