import type { MetadataRoute } from "next";
import { PORTAL_HOME_PATH, PORTAL_PATH } from "./model";

export const PORTAL_MANIFEST_PATH = `${PORTAL_PATH}/manifest.webmanifest`;

export function portalManifest(): MetadataRoute.Manifest {
  return {
    name: "Gym member portal",
    short_name: "Gym",
    description: "Manage your bookings and membership.",
    start_url: PORTAL_HOME_PATH,
    scope: PORTAL_PATH,
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#1a1a1a",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
