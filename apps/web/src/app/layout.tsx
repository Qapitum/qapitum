import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Web3Providers } from "@/components/providers/Web3Providers";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { ThemedMain } from "@/components/layout/ThemedMain";

const body = Geist({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal"],
  variable: "--qp-font-body",
  display: "swap"
});

const mono = Geist_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  style: ["normal"],
  variable: "--qp-font-mono",
  display: "swap"
});

export const metadata: Metadata = {
  metadataBase: new URL("https://qapitum.tech"),
  title: {
    default: "Qapitum · Earn today. Stay secure tomorrow.",
    template: "%s · Qapitum"
  },
  description:
    "Put your USDG to work. Qapitum is post-quantum yield infrastructure designed to protect withdrawal authorization with NIST FIPS 204 ML-DSA-44 cryptography.",
  openGraph: {
    title: "Qapitum · Earn today. Stay secure tomorrow.",
    description:
      "Put your USDG to work in a personal non-custodial vault designed for post-quantum withdrawal authorization.",
    url: "https://qapitum.tech",
    siteName: "Qapitum",
    images: [{ url: "/brand/og-cover.png", width: 1200, height: 630, alt: "Qapitum" }],
    type: "website"
  },
  twitter: {
    card: "summary_large_image",
    site: "@qapitum",
    creator: "@qapitum",
    title: "Qapitum · Earn today. Stay secure tomorrow.",
    description:
      "Put your USDG to work in a personal non-custodial vault designed for post-quantum withdrawal authorization.",
    images: ["/brand/og-cover.png"]
  }
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${mono.variable}`}>
      <body className="min-h-screen flex flex-col font-sans">
        <Web3Providers>
          <SiteHeader />
          <ThemedMain>{children}</ThemedMain>
          <SiteFooter />
        </Web3Providers>
      </body>
    </html>
  );
}
