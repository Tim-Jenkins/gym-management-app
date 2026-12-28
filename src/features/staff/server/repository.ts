import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createAccountWithoutPassword, deleteAccount, listAccounts, setFirstPassword } from "@/lib/server/auth";
import { staffSetupLinks } from "@/lib/server/schema";
import { collection, createStore, type Writer } from "@/lib/server/store";
import { isSetupLinkUsable, type NewStaffAccount, SetupLink, setupLinkExpiresAt, type StaffAccount, staffSetup, type StaffSetup } from "../model";

const SETUP_LINKS = collection(staffSetupLinks, SetupLink, {
  toRow: (link: SetupLink) => ({
    id: link.id,
    accountId: link.accountId,
    tokenHash: link.tokenHash,
    expiresAt: new Date(link.expiresAt),
    createdAt: new Date(link.createdAt),
  }),
  fromRow: (row) => ({
    id: row.id,
    accountId: row.accountId,
    tokenHash: row.tokenHash,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  }),
});

const store = createStore([SETUP_LINKS]);

function readSetupLinks(writer: Writer): Promise<SetupLink[]> {
  return writer.read(SETUP_LINKS);
}

export function hashSetupToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function newSetupToken(): string {
  return randomBytes(32).toString("base64url");
}

export function createStaffAccount(
  input: NewStaffAccount,
  now: Date,
): Promise<{ readonly ok: true; readonly account: StaffAccount; readonly token: string; readonly expiresAt: string } | { readonly ok: false; readonly reason: "duplicate" }> {
  return store.change(async (writer) => {
    const links = await readSetupLinks(writer);
    const created = await createAccountWithoutPassword({ ...input, kind: "staff" });
    if (!created.ok) return created;
    const token = newSetupToken();
    const link = SetupLink.parse({
      id: crypto.randomUUID(),
      accountId: created.accountId,
      tokenHash: hashSetupToken(token),
      expiresAt: setupLinkExpiresAt(now).toISOString(),
      createdAt: now.toISOString(),
    });
    await writer.write(SETUP_LINKS, [...links, link]);
    return { ok: true, account: { id: created.accountId, ...input }, token, expiresAt: link.expiresAt };
  });
}

export async function findUsableSetupLink(token: string, now: Date): Promise<StaffAccount | undefined> {
  const tokenHash = hashSetupToken(token);
  const link = (await store.read(SETUP_LINKS)).find((candidate) => candidate.tokenHash === tokenHash);
  if (link === undefined || !isSetupLinkUsable(link, now)) return undefined;
  return (await listAccounts("staff")).find((account) => account.id === link.accountId);
}

export function setPasswordWithSetupLink(token: string, password: string, now: Date): Promise<{ readonly ok: true } | { readonly ok: false; readonly reason: "unusable" }> {
  const tokenHash = hashSetupToken(token);
  return store.change(async (writer) => {
    const links = await readSetupLinks(writer);
    const link = links.find((candidate) => candidate.tokenHash === tokenHash);
    if (link === undefined || !isSetupLinkUsable(link, now)) return { ok: false, reason: "unusable" };
    await writer.write(
      SETUP_LINKS,
      links.filter((candidate) => candidate.accountId !== link.accountId),
    );
    await setFirstPassword(link.accountId, password);
    return { ok: true };
  });
}

export async function listStaffAccounts(now: Date): Promise<(StaffAccount & { readonly setup: StaffSetup })[]> {
  const [accounts, links] = await Promise.all([listAccounts("staff"), store.read(SETUP_LINKS)]);
  return accounts.map((account) => ({
    ...account,
    setup: staffSetup(
      links.filter((link) => link.accountId === account.id),
      now,
    ),
  }));
}

export function removeStaffAccount(id: string, removedBy: string): Promise<{ readonly ok: true } | { readonly ok: false; readonly reason: "self" | "missing" }> {
  if (id === removedBy) return Promise.resolve({ ok: false, reason: "self" });
  return store.change(async (writer) => {
    const links = await readSetupLinks(writer);
    const staff = await listAccounts("staff");
    if (!staff.some((account) => account.id === id) || !staff.some((account) => account.id === removedBy)) return { ok: false, reason: "missing" };
    await writer.write(
      SETUP_LINKS,
      links.filter((link) => link.accountId !== id),
    );
    await deleteAccount(id);
    return { ok: true };
  });
}
