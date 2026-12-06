import type { Server } from "node:http";
import type { Socket } from "node:net";
import { isLoopbackAddress } from "../utils/network.ts";

/**
 * Outside a container only this machine may connect, whatever the Host header claims; in one, Docker's 127.0.0.1
 * publish is the boundary and traffic arrives from the bridge gateway.
 */
export function acceptLoopbackOnly(server: Server): void {
  server.on("connection", (socket: Socket) => {
    if (!isLoopbackAddress(socket.remoteAddress)) socket.destroy();
  });
}
