import type { Metadata } from "next";
import Link from "next/link";
import { StatusShell } from "@/components/status/status-shell";

export const metadata: Metadata = {
  title: "Không tìm thấy trang",
  robots: { index: false, follow: false },
};

export default function NotFoundPage() {
  return (
    <StatusShell
      eyebrow="Không tìm thấy"
      title="Trang em vừa mở không tồn tại"
      tone="info"
      description={
        <p>Có thể liên kết đã cũ hoặc bị đánh dấu sai. Em có thể quay lại trang chủ để tiếp tục.</p>
      }
      actions={
        <Link
          href="/"
          className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-[10px] bg-[color:var(--color-brand-navy)] text-white font-medium hover:bg-[color:var(--color-brand-navy-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)]"
        >
          Về trang chủ
        </Link>
      }
    />
  );
}
