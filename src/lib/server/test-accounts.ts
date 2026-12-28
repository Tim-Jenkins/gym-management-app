import "server-only";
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
