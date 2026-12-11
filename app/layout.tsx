import type { Metadata, Viewport } from "next";
import { Cinzel, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const cinzel = Cinzel({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["500", "600", "700"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "QUINTECH AI — Cosmic Intelligence by Quintech Technologies",
  description:
    "An immersive 3D AI chatbot experience crafted by Quintech Technologies. Talk to a living intelligence inside a cosmic, royal-tech universe.",
};

export const viewport: Viewport = {
  themeColor: "#040611",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="cosmic"
      data-font-size="standard"
      className={`${plusJakarta.variable} ${cinzel.variable} ${jetbrainsMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full font-sans overflow-x-hidden selection:bg-violet-500/30 selection:text-cyan-200">
        {children}
      </body>
    </html>
  );
}
