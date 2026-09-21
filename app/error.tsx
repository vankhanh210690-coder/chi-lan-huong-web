"use client";

import Link from "next/link";
import { StatusShell } from "@/components/status/status-shell";
import { Button } from "@/components/ui/button";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <StatusShell
      eyebrow="Đã xảy ra sự cố"
      title="Chúng tôi tạm thời chưa thể mở trang này"
      tone="danger"
      description={
        <p>
          Bài viết và dữ liệu của em vẫn được bảo toàn. Vui lòng thử tải lại; nếu vẫn không được,
          liên hệ quản trị viên.
        </p>
      }
      actions={
        <>
          <Button onClick={() => reset()} variant="primary">
            Thử lại
          </Button>
          <Link
            href="/"
            className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-[10px] bg-white border border-[color:var(--color-brand-navy)] text-[color:var(--color-brand-navy)] font-medium hover:bg-[color:var(--color-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)]"
          >
            Về trang chủ
          </Link>
        </>
      }
    />
  );
}
