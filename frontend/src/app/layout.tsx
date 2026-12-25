import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import { FirebaseProvider } from "@/components/FirebaseProvider";
import { LiquidGlassCanvas } from "@/components/LiquidGlassCanvas";
import { MaxTubeProvider } from "@/lib/store";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "MaxTube — Liquid Glass Media Downloader & Converter",
  description:
    "Fast multi-format video and audio extraction, playlist batching, and built-in media playback.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body className="antialiased selection:bg-orange-500/30 selection:text-orange-200">
        <LiquidGlassCanvas />
        <FirebaseProvider>
          <MaxTubeProvider>
            <AppShell>{children}</AppShell>
          </MaxTubeProvider>
        </FirebaseProvider>
      </body>
    </html>
  );
}
