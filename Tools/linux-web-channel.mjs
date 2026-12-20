// Test-only stream multiplexing over a dedicated virtio console. The guest
// accepts no destination from the wire. It only connects to its UI port.
import { createInterface } from "node:readline";
import { connect } from "node:net";
export function channel(input, output, guest = false, liveBuild = false, receiptFault = false, stall = null) {
  const sockets = new Map();
  const lines = createInterface({ input });
  function add(id, socket) {
    sockets.set(id, socket);
    if (guest && id < 0) stall?.accept(id);
    socket.on("data", (chunk) => {
      if (!output.write(id + " " + chunk.toString("base64") + "\n")) {
        socket.pause();
        output.once("drain", () => socket.resume());
      }
    });
    socket.on("error", () => socket.destroy());
    socket.on("close", () => {
      if (guest && id < 0) stall?.close(id);
      if (sockets.delete(id)) output.write(id + " close\n");
    });
    if (!guest && id > 0) output.write(id + " open\n");
    if (guest && id < 0) output.write(id + " cantor\n");
  }
  function stop() {
    lines.close();
    for (const socket of sockets.values()) socket.destroy();
    sockets.clear();
  }
  let count = 0;
  return {
    accept: (socket) => add(guest ? -++count : ++count, socket),
    stop,
    async read(ready, restart, reviewChange) {
      for await (const line of lines) {
        if (line === "stop" && guest) break;
        if (guest && reviewChange && (line === "review-empty" || line === "review-delete" || line === "review-recreate" || line === "review-restore" || line === "review-cli-deny" || line === "review-crash" || line === "review-stop-command")) {
          await reviewChange(line.slice(7));
          output.write("review-changed\n");
          continue;
        }
        if (!guest && reviewChange && line === "review-changed") {
          reviewChange();
          continue;
        }
        if (line === "restart" && guest && restart) {
          await restart();
          continue;
        }
        if (line === "ready" && !guest) {
          ready();
          continue;
        }
        const [key, data] = line.split(" ");
        const id = Number(key);
        if (
          !Number.isSafeInteger(id) ||
          id === 0 ||
          (!liveBuild && id < 0) ||
          !data
        )
          throw Error("Invalid guest frame");
        if (guest && id < 0 && sockets.has(id) && stall?.hold(id)) continue;
        // Only the explicit live fixture relays TLS. The peer cannot choose a destination.
        if (
          liveBuild &&
          !guest &&
          id < 0 &&
          data === "cantor" &&
          !sockets.has(id)
        ) {
          add(id, connect(443, "serve.cantorai.com"));
        } else if (guest && id > 0 && data === "open" && !sockets.has(id)) {
          add(id, connect(receiptFault ? 56386 : 56385, "127.0.0.1"));
        } else if (data === "close") {
          sockets.get(id)?.end();
          sockets.delete(id);
        } else sockets.get(id)?.write(Buffer.from(data, "base64"));
      }
      stop();
    },
  };
}
