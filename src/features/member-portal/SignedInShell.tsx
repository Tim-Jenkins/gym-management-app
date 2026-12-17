import type { ReactNode } from "react";
import { PORTAL_PAGES, PORTAL_PATH } from "./model";
import { signOut } from "./server/actions";
import { requireMember } from "./server/signed-in-member";

export async function SignedInShell({ children }: { readonly children: ReactNode }) {
  await requireMember();
  return (
    <>
      <nav aria-label="Portal">
        <ul>
          {PORTAL_PAGES.map((page) => (
            <li key={page.href}>
              <a href={page.href}>{page.label}</a>
            </li>
          ))}
          <li>
            <a href={PORTAL_PATH}>Switch member</a>
          </li>
          <li>
            <form action={signOut}>
              <button type="submit">Sign out</button>
            </form>
          </li>
        </ul>
      </nav>
      {children}
    </>
  );
}
