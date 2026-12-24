import "@fontsource/cairo/400.css";
import "@fontsource/cairo/700.css";
import "@fontsource/cairo/900.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { BRAND, TAGLINE } from "@/lib/brand";

export const metadata: Metadata = { title: `${BRAND} — ألعاب الربع`, description: TAGLINE };
export const viewport: Viewport = { themeColor: "#0c0e13", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar-IQ" dir="rtl">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
