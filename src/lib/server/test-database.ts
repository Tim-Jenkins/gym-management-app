import "server-only";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, inject } from "vitest";
import { closeDatabase } from "./database";

declare module "vitest" {
  export interface ProvidedContext {
    readonly testDatabaseServer: { readonly url: string; readonly template: string };
  }
}

async function onServer(url: string, statement: string): Promise<void> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}

function databaseUrl(serverUrl: string, name: string): string {
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  return url.toString();
}

export function setUpTestDatabase(): void {
  const name = `test_${crypto.randomUUID().replaceAll("-", "")}`;
  const previousUrl = process.env["DATABASE_URL"];
  const server = inject("testDatabaseServer");

  beforeAll(async () => {
    await onServer(server.url, `create database "${name}" template "${server.template}"`);
    process.env["DATABASE_URL"] = databaseUrl(server.url, name);
  });

  beforeEach(async () => {
    const client = new Client({ connectionString: databaseUrl(server.url, name) });
    await client.connect();
    try {
      const { rows } = await client.query<{ tablename: string }>("select tablename from pg_tables where schemaname = 'public'");
      if (rows.length > 0) await client.query(`truncate ${rows.map((row) => `"${row.tablename}"`).join(", ")} restart identity cascade`);
    } finally {
      await client.end();
    }
  });

  afterAll(async () => {
    await closeDatabase();
    if (previousUrl === undefined) delete process.env["DATABASE_URL"];
    else process.env["DATABASE_URL"] = previousUrl;
    await onServer(server.url, `drop database "${name}" with (force)`);
  });
}
