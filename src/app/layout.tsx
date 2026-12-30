import type { Metadata, Viewport } from "next";
import { fontVariables } from "./fonts";
import { DemoBanner } from "@/components/layout/demo-banner";
import "./globals.css";

const siteUrl = process.env.SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Helios Electric Vehicles · Sales & Service",
    template: "%s · Helios Sales & Service",
  },
  description:
    "Helios Farm, Helios Defence and Helios Mining: electric all-terrain vehicles from Team Helios Racing. Specs, test rides, parts, service, warranty and finance.",
  applicationName: "Helios Sales & Service",
  openGraph: {
    type: "website",
    siteName: "Team Helios Racing · Sales & Service",
    locale: "en_IN",
  },
};

export const viewport: Viewport = {
  themeColor: "#0B0B0B",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className={`${fontVariables} h-full`}>
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only z-[100] bg-helios-yellow px-4 py-3 font-display font-semibold uppercase text-asphalt focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        >
          Skip to content
        </a>
        <DemoBanner />
        {children}
      </body>
    </html>
  );
}
