import "server-only";
import { createServer, type Socket } from "node:net";

export interface SilentDatabase {
  readonly url: string;
  readonly close: () => Promise<void>;
}

export async function listenAndNeverReply(): Promise<SilentDatabase> {
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => {
      sockets.delete(socket);
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("The silent listener has no TCP port.");
  return {
    url: `postgres://nobody@127.0.0.1:${String(address.port)}/silent`,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
      });
    },
  };
}
