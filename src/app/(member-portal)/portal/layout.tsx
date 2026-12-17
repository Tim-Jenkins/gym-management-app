import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { PORTAL_MANIFEST_PATH } from "@/features/member-portal";
import "./portal.css";

export const metadata: Metadata = {
  title: "Member portal",
  description: "Manage your bookings and membership.",
  manifest: PORTAL_MANIFEST_PATH,
  appleWebApp: { capable: true, title: "Gym" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1a1a1a",
};

export default function PortalLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
