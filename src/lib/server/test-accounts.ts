import "server-only";
import { Client } from "pg";
import { readEnv } from "./env";
import { accounts } from "./schema";
import { databaseJoiningChanges } from "./store";

export function insertTestMemberAccount(email: string): () => Promise<{ readonly ok: true; readonly accountId: string }> {
  return async () => {
    const id = crypto.randomUUID();
    const now = new Date();
    await databaseJoiningChanges().transaction(async (tx) => {
      await tx.insert(accounts).values({ id, name: email, email, emailVerified: false, createdAt: now, updatedAt: now, kind: "member" });
    });
    return { ok: true, accountId: id };
  };
}

const RACE_WAIT_LIMIT_MS = 10_000;

async function waitForAccountsWaiters(client: Client, count: number): Promise<void> {
  const deadline = Date.now() + RACE_WAIT_LIMIT_MS;
  for (;;) {
    const { rows } = await client.query<{ waiting: number }>(
      "select count(*)::int as waiting from pg_locks where relation = 'accounts'::regclass and database = (select oid from pg_database where datname = current_database()) and not granted",
    );
    if ((rows[0]?.waiting ?? 0) >= count) return;
    if (Date.now() > deadline) throw new Error(`Only ${rows[0]?.waiting ?? 0} of ${count} account creations reached the accounts table`);
    await new Promise((resolve) => setImmediate(resolve));
  }
}

export async function createAccountsAtTheSameMoment<A, B>(first: () => Promise<A>, second: () => Promise<B>): Promise<[A, B]> {
  const holder = new Client({ connectionString: readEnv().databaseUrl });
  await holder.connect();
  try {
    await holder.query("begin");
    await holder.query("lock table accounts in share row exclusive mode");
    const firstResult = first();
    firstResult.catch(() => undefined);
    await waitForAccountsWaiters(holder, 1);
    const secondResult = second();
    secondResult.catch(() => undefined);
    await waitForAccountsWaiters(holder, 2);
    await holder.query("commit");
    return await Promise.all([firstResult, secondResult]);
  } finally {
    await holder.end();
  }
}
