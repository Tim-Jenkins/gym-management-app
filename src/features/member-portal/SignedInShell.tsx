import type { ReactNode } from "react";
import { PORTAL_PATH } from "./model";
import { signOut } from "./server/actions";
import { requireMember } from "./server/signed-in-member";

export async function SignedInShell({ children }: { readonly children: ReactNode }) {
  await requireMember();
  return (
    <>
      <nav aria-label="Portal">
        <a href={PORTAL_PATH}>Switch member</a>
        <form action={signOut}>
          <button type="submit">Sign out</button>
        </form>
      </nav>
      {children}
    </>
  );
}
