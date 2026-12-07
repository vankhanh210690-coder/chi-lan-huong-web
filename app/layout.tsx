import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import "./globals.css";

// LH UI Kit cô Hương cấp 03.12.2026: Be Vietnam Pro là font DUY NHẤT của site
// (tiêu đề + chữ thường, mọi vai trò). Dùng qua `--font-sans` trong globals.css.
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
    <html lang="vi" className={`h-full antialiased ${beVietnamPro.variable}`}>
      <body className="min-h-full flex flex-col bg-[color:var(--color-canvas)] text-[color:var(--color-text-primary)]">
        {children}
      </body>
    </html>
  );
}
