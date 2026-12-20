// Only run against a trusted test image. No provider credentials on the host.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";
import { channel } from "./linux-web-channel.mjs";
import assert from "node:assert/strict";

const [driver, kernel, archive, mode="build_live", option] = process.argv.slice(2);
assert.ok(["build_live","vue_live"].includes(mode));
assert.ok(!option || (mode==="vue_live" && option==="--recovery"));
const vm = spawn(driver, [kernel, archive, mode], {
  stdio: ["pipe", "pipe", "inherit"],
});
const exited = once(vm, "exit");
vm.stdin.on("error", (e) => {
  if (e.code !== "EPIPE") throw e;
});
const bridge = channel(vm.stdout, vm.stdin, false, true);
const server = createServer(bridge.accept);
if (option) process.on("SIGUSR2", () => vm.stdin.write("restart\n"));
process.once("SIGTERM", () => {
  server.close();
  vm.stdin.write("stop\n");
});
try {
  await bridge.read(() =>
    server.listen(56385, "127.0.0.1", () => {
      console.log(
        "Linux build fixture listening at http://127.0.0.1:56385/ui/",
      );
      if (option) console.log("For the restart exercise, after the prescribed settled turns run with kill -USR2",process.pid);
      console.log(
        "After revoking the temporary key, verify with kill -TERM",
        process.pid,
      );
    }),
  );
  assert.equal((await exited)[0], 0);
} finally {
  server.close();
  if (vm.exitCode === null) vm.kill();
}
