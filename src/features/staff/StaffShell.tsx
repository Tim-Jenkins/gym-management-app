import type { ReactNode } from "react";
import { STAFF_ACCOUNTS_PATH, STAFF_HOME_PATH } from "./model";
import { signOutAsStaff } from "./server/actions";
import { requireStaff } from "./server/signed-in-staff";

const STAFF_PAGES: readonly { readonly href: string; readonly label: string }[] = [
  { href: STAFF_HOME_PATH, label: "Home" },
  { href: "/members", label: "Members" },
  { href: "/class-types", label: "Class types" },
  { href: "/sessions", label: "Sessions" },
  { href: STAFF_ACCOUNTS_PATH, label: "Staff" },
];

export async function StaffShell({ children }: { readonly children: ReactNode }) {
  const staff = await requireStaff();
  return (
    <>
      <nav aria-label="Main">
        {STAFF_PAGES.map((page) => (
          <a key={page.href} href={page.href}>
            {page.label}
          </a>
        ))}
      </nav>
      <form action={signOutAsStaff} aria-label="Staff account" className="staff-account">
        <span>Signed in as {staff.name}</span>
        <button type="submit">Sign out</button>
      </form>
      {children}
    </>
  );
}
