import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Lê Viên Lan Hương — Luyện Writing",
    template: "%s · Lê Viên Lan Hương",
  },
  description: "Nền tảng luyện Writing nội bộ dành cho lớp của cô Lê Viên Lan Hương.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#234e70",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[color:var(--color-bg)] text-[color:var(--color-text-primary)]">
        {children}
      </body>
    </html>
  );
}
