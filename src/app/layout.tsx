import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Providers } from "@/components/providers";
import "./globals.css";

// Self-hosted variable fonts (no build-time network calls).
const lexend = localFont({ src: "../fonts/Lexend.woff2", variable: "--font-lexend", weight: "100 900", display: "swap" });
const exa = localFont({ src: "../fonts/LexendExa.woff2", variable: "--font-exa", weight: "100 900", display: "swap" });

const siteUrl = process.env.APP_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "DUNESDAY — Dune & Doom opening day · Genesis Deluxe Cinemas, Port Harcourt",
  description:
    "Friday 18 December 2026. Dune & Doom double feature ₦30K, single film ₦20K — large popcorn & drink included, plus the after party. Genesis Deluxe Cinemas, Tombia Street, GRA, Port Harcourt.",
  openGraph: {
    title: "DUNESDAY · 12.18.26",
    description: "Dune & Doom on opening day at Genesis Deluxe Cinemas, Port Harcourt. Save ₦5K + after party.",
    type: "website",
    locale: "en_NG",
  },
};

export const viewport: Viewport = {
  themeColor: "#3a1a0c",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-NG" className={`${lexend.variable} ${exa.variable}`}>
      <body className="min-h-dvh overflow-x-hidden">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
