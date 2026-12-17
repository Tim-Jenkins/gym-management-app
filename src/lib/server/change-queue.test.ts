import "server-only";
import { describe, expect, it } from "vitest";
import { createChangeQueue } from "./change-queue";

describe("createChangeQueue", () => {
  it("runs each change after the one before it has finished", async () => {
    const oneChangeAtATime = createChangeQueue();
    const log: string[] = [];
    const change = (name: string) =>
      oneChangeAtATime(async () => {
        log.push(`start ${name}`);
        await new Promise((resolve) => setImmediate(resolve));
        log.push(`end ${name}`);
        return name;
      });
    expect(await Promise.all([change("a"), change("b")])).toEqual(["a", "b"]);
    expect(log).toEqual(["start a", "end a", "start b", "end b"]);
  });

  it("keeps running changes after one fails, and hands the failure to its caller", async () => {
    const oneChangeAtATime = createChangeQueue();
    const failed = oneChangeAtATime(() => Promise.reject(new Error("disk full")));
    const next = oneChangeAtATime(() => Promise.resolve("saved"));
    await expect(failed).rejects.toThrow("disk full");
    expect(await next).toBe("saved");
  });
});
