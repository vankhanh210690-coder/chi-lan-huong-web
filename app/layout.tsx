import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Roboto, Roboto_Condensed, Roboto_Mono } from "next/font/google";
import "./globals.css";

// Font system khớp site học liệu cô Hương (https://levienlanhuongk84.github.io/*).
// Expose via CSS variables để các component tim bằng `font-[family-name:var(--font-roboto-condensed)]`.
const roboto = Roboto({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "700", "900"],
  variable: "--font-roboto",
  display: "swap",
});
const robotoCondensed = Roboto_Condensed({
  subsets: ["latin", "vietnamese"],
  weight: ["500", "700"],
  variable: "--font-roboto-condensed",
  display: "swap",
});
const robotoMono = Roboto_Mono({
  subsets: ["latin"],
  weight: ["500", "700"],
  variable: "--font-roboto-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "levienlanhuong.com — Luyện Writing",
    template: "%s · levienlanhuong.com",
  },
  description:
    "levienlanhuong.com — Learn with clarity · Write with confidence. Nền tảng luyện Writing nội bộ.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#69268a",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="vi"
      className={`h-full antialiased ${roboto.variable} ${robotoCondensed.variable} ${robotoMono.variable}`}
    >
      <body className="min-h-full flex flex-col bg-[color:var(--color-canvas)] text-[color:var(--color-text-primary)]">
        {children}
      </body>
    </html>
  );
}
