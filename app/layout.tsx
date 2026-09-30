import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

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
    <html lang="vi" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[color:var(--color-canvas)] text-[color:var(--color-text-primary)]">
        {children}
      </body>
    </html>
  );
}
