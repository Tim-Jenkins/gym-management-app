import type { Metadata } from "next";
import type { ReactNode } from "react";
import "../globals.css";

export const metadata: Metadata = {
  title: "Gym Management",
  description: "Run your gym: members, plans and check-ins.",
};

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <nav aria-label="Main">
          <a href="/">Home</a>
          <a href="/members">Members</a>
          <a href="/class-types">Class types</a>
          <a href="/sessions">Sessions</a>
        </nav>
        {children}
      </body>
    </html>
  );
}
