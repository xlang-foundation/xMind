// Mac test driver for an uncompressed ARM64 Image and a diskless initramfs.
// The caller must check the console receipts in addition to the VM stop.
import Foundation
import Virtualization

final class Guest: NSObject, VZVirtualMachineDelegate {
    func guestDidStop(_ virtualMachine: VZVirtualMachine) { exit(0) }
    func virtualMachine(_ virtualMachine: VZVirtualMachine, didStopWithError error: Error) {
        fail(error)
    }
}
func fail(_ error: Error) -> Never {
    FileHandle.standardError.write(Data("\(error)\n".utf8))
    exit(1)
}

let args = CommandLine.arguments
guard args.count >= 4, VZVirtualMachine.isSupported else { exit(2) }
let names = args.dropFirst(3)
guard names.allSatisfy({ $0.range(of: "^[a-z][a-z0-9_]+$", options: .regularExpression) != nil }) else { exit(2) }
let loader = VZLinuxBootLoader(kernelURL: URL(fileURLWithPath: args[1]))
loader.initialRamdiskURL = URL(fileURLWithPath: args[2])
loader.commandLine = "console=hvc0 panic=-1 rdinit=/init -- " + names.map { "/" + $0 }.joined(separator: " ")
let config = VZVirtualMachineConfiguration()
config.cpuCount = 2
let liveBuild = names.elementsEqual(["build_live"]) || names.elementsEqual(["vue_live"])
let webTests = ["web_ui", "bundle_ui", "session_model", "application_cli", "application_bundle", "edit_skip", "mcp_recovery"]
let commandTests = ["commands", "owner_loss", "server_owner_loss", "mcp_dispatch", "session_inbox", "permission_waiter", "http_cli", "usage_ledger"]
let web = names.contains { webTests.contains($0) }
let commands = names.contains { commandTests.contains($0) || $0.hasPrefix("removal_") }
let vueBuild = names.elementsEqual(["vue_build"]) || names.elementsEqual(["vue_live"])
let editor = names.elementsEqual(["editor_contract"])
let chromiumGuest = names.elementsEqual(["web_ui"]) && ProcessInfo.processInfo.environment["XMIND_TEST_CHROMIUM"] == "1"
// The graphical editor image also unpacks VS Code, GTK and the X server
// into the guest's memory-backed root filesystem.
let graphicalEditor = names.elementsEqual(["web_ui"]) && ProcessInfo.processInfo.environment["XMIND_TEST_EDITOR_X11"] == "1"
config.memorySize = (graphicalEditor ? 6144 : vueBuild || editor || chromiumGuest ? 4096 : liveBuild ? 2560 : web ? 1792 : commands ? 1280 : 768) * 1024 * 1024
config.bootLoader = loader
config.entropyDevices = [VZVirtioEntropyDeviceConfiguration()]
let port = VZVirtioConsoleDeviceSerialPortConfiguration()
port.attachment = VZFileHandleSerialPortAttachment(fileHandleForReading: nil, fileHandleForWriting: .standardOutput)
if liveBuild || names.contains("web_ui") || names.contains("bundle_ui") {
    port.attachment = VZFileHandleSerialPortAttachment(fileHandleForReading: nil, fileHandleForWriting: .standardError)
    let channel = VZVirtioConsoleDeviceSerialPortConfiguration()
    channel.attachment = VZFileHandleSerialPortAttachment(fileHandleForReading: .standardInput, fileHandleForWriting: .standardOutput)
    config.serialPorts = [port,channel]
} else {
    config.serialPorts = [port]
}
do { try config.validate() } catch { fail(error) }
let guest = Guest()
let vm = VZVirtualMachine(configuration: config)
vm.delegate = guest
vm.start { result in
    if case let .failure(error) = result { fail(error) }
}
// Exercise the production 300-second first-output limit with a silent peer.
let timeoutTrial = names.elementsEqual(["web_ui"]) && ProcessInfo.processInfo.environment["XMIND_TEST_FIRST_OUTPUT"] == "1"
let lifetime = liveBuild ? 1500 : editor ? 480 : vueBuild ? 240 : timeoutTrial ? 360 : 90
DispatchQueue.main.asyncAfter(deadline: .now() + .seconds(lifetime)) {
    FileHandle.standardError.write(Data("Test VM deadline expired\n".utf8))
    exit(124)
}
dispatchMain()
