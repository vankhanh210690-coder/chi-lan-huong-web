import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import { Noto_Serif, Roboto, Roboto_Condensed, Roboto_Mono } from "next/font/google";
import "./globals.css";

// LH UI Kit cô Hương cấp 03.12.2026: font Be Vietnam Pro dành cho khối học
// liệu + brand UI. Giữ Roboto Condensed cho app shell nav (phong cách cũ).
const beVietnamPro = localFont({
  variable: "--font-lh",
  display: "swap",
  src: [
    {
      path: "../public/fonts/be-vietnam-pro/BeVietnamPro-Regular.ttf",
      weight: "400",
      style: "normal",
    },
    {
      path: "../public/fonts/be-vietnam-pro/BeVietnamPro-Medium.ttf",
      weight: "500",
      style: "normal",
    },
    {
      path: "../public/fonts/be-vietnam-pro/BeVietnamPro-SemiBold.ttf",
      weight: "600",
      style: "normal",
    },
    {
      path: "../public/fonts/be-vietnam-pro/BeVietnamPro-Bold.ttf",
      weight: "700",
      style: "normal",
    },
  ],
});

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

// Noto Serif cho heading admin V2 — dấu tiếng Việt đầy đủ.
// Biến riêng `--font-noto-serif`: nếu đặt thẳng `--font-serif`, khai báo
// `:root { --font-serif }` trong globals.css sẽ ghi đè → rơi về Georgia
// (thiếu glyph tiếng Việt trên Windows → vỡ dấu).
const notoSerif = Noto_Serif({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "600", "700"],
  variable: "--font-noto-serif",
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
      className={`h-full antialiased ${roboto.variable} ${robotoCondensed.variable} ${robotoMono.variable} ${beVietnamPro.variable} ${notoSerif.variable}`}
    >
      <body className="min-h-full flex flex-col bg-[color:var(--color-canvas)] text-[color:var(--color-text-primary)]">
        {children}
      </body>
    </html>
  );
}
