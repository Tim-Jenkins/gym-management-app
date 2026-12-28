import "server-only";
import { connect, createServer, type Socket } from "node:net";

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

export interface DatabaseThatCanGoSilent {
  readonly url: string;
  readonly goSilent: () => void;
  readonly openConnections: () => number;
  readonly close: () => Promise<void>;
}

export async function proxyThatCanGoSilent(databaseUrl: string): Promise<DatabaseThatCanGoSilent> {
  const target = new URL(databaseUrl);
  const sockets = new Set<Socket>();
  const clients = new Set<Socket>();
  let silent = false;
  const track = (socket: Socket, group: Set<Socket>) => {
    group.add(socket);
    socket.on("close", () => {
      group.delete(socket);
    });
    socket.on("error", () => {
      socket.destroy();
    });
  };
  const forward = (from: Socket, to: Socket) => {
    from.on("data", (chunk) => {
      if (!silent) to.write(chunk);
    });
    from.on("close", () => {
      if (!silent) to.destroy();
    });
  };
  const server = createServer((client) => {
    track(client, clients);
    track(client, sockets);
    const upstream = connect(Number(target.port), target.hostname);
    track(upstream, sockets);
    forward(client, upstream);
    forward(upstream, client);
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("The proxy has no TCP port.");
  const url = new URL(databaseUrl);
  url.hostname = "127.0.0.1";
  url.port = String(address.port);
  return {
    url: url.toString(),
    goSilent: () => {
      silent = true;
    },
    openConnections: () => clients.size,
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
