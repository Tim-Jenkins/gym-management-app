import "server-only";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { type DrizzleSnapshotJSON, generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import * as schema from "./schema";

const MIGRATIONS = path.join(process.cwd(), "drizzle");

const Snapshot = z.custom<DrizzleSnapshotJSON>((value) => z.object({ dialect: z.literal("postgresql"), tables: z.record(z.string(), z.unknown()) }).safeParse(value).success);

function latestSnapshot(): DrizzleSnapshotJSON {
  const snapshots = readdirSync(path.join(MIGRATIONS, "meta"))
    .filter((file) => file.endsWith("_snapshot.json"))
    .sort();
  const latest = snapshots.at(-1);
  if (latest === undefined) throw new Error("drizzle/meta has no snapshot. Run `npm run db:generate`.");
  return Snapshot.parse(JSON.parse(readFileSync(path.join(MIGRATIONS, "meta", latest), "utf8")));
}

describe("the database schema", () => {
  it("matches the latest SQL migration, so every schema change ships with one (run `npm run db:generate` if this fails)", async () => {
    const pending = await generateMigration(latestSnapshot(), generateDrizzleJson(schema));
    expect(pending).toEqual([]);
  });
});
