"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { AdminIcon } from "@/components/shell/admin-icons";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { LessonActionState, LessonViewResult } from "@/lib/lessons/types";

interface OpenLessonButtonProps {
  isPublicWarning: boolean;
  /**
   * Lesson UUID. Bind ở client-component state thay vì wrap trong arrow
   * closure ở caller — Next.js 16 RSC reject arrow wrapper quanh server
   * action (React error #441 "Functions cannot be passed directly to
   * Client Components unless …'use server'"). Action vẫn tự check RLS +
   * `auth.uid()` ở tầng DB nên lessonId truyền qua props là an toàn.
   */
  lessonId: string;
  /**
   * Server action gọi `callRecordLessonView(lessonId)`; trả `viewResult`
   * chứa `source_url` khi thành công. Chỉ được gọi khi user nhấn nút — audit
   * ghi trong cùng transaction ở tầng DB.
   */
  action: (lessonId: string) => Promise<LessonActionState>;
}

/**
 * Nút "Mở bài giảng" duy nhất mà học viên có thể dùng để lấy `source_url`.
 *
 * Quy tắc:
 *  - URL chỉ tồn tại trong state client sau khi server ghi audit thành công.
 *  - Không log URL. Không render URL trước khi user chủ động bấm.
 *  - Mở tab mới với `rel="noopener noreferrer"` cho URL bên ngoài.
 *  - Trạng thái conflict/denied/error hiện qua Alert an toàn (kind switch, không parse SQL).
 *
 * Skin V3: nút mật ong cỡ lớn rộng hết panel (`a-btn--primary a-btn--lg`), ghi chú phụ màu
 * chữ mờ trên panel kem.
 */
export function OpenLessonButton({ isPublicWarning, lessonId, action }: OpenLessonButtonProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<{ kind: string; message: string } | null>(null);
  const [result, setResult] = useState<LessonViewResult | null>(null);

  const handleOpen = () => {
    setError(null);
    startTransition(async () => {
      const state = await action(lessonId);
      if (state.ok && state.viewResult) {
        setResult(state.viewResult);
        // Mở tab mới ngay. Trình duyệt có thể chặn nếu không cùng user gesture —
        // nhưng nút click đã là gesture; startTransition + async fetch có thể
        // làm mất gesture context. Với browser hiện đại, window.open trong async
        // callback vẫn được phép nếu opener đang tương tác. Nếu bị chặn, học
        // viên có thể bấm nút "Mở tab" hiển thị bên dưới.
        try {
          window.open(state.viewResult.source_url, "_blank", "noopener,noreferrer");
        } catch {
          // Ignore — user có nút fallback.
        }
        router.refresh();
      } else {
        setError({
          kind: state.kind,
          message: state.message ?? "Không mở được bài giảng. Vui lòng thử lại.",
        });
      }
    });
  };

  if (result) {
    return (
      <div className="flex flex-col gap-3">
        <Alert tone="success" title="Đã ghi nhận lượt xem">
          <p>Nếu tab mới không tự mở, dùng nút bên dưới để mở lại.</p>
        </Alert>
        <a
          href={result.source_url}
          target="_blank"
          rel="noopener noreferrer"
          className="a-btn a-btn--primary a-btn--lg a-btn--block whitespace-normal! py-2 text-center"
        >
          <span>Mở bài giảng ({result.title})</span>
          <AdminIcon name="arrow-right" size={18} className="shrink-0" />
        </a>
        {isPublicWarning && (
          <p className="text-[13px] text-[color:var(--a-text-on-cream-muted)]">
            Bài giảng công khai — không chia sẻ đường dẫn ra ngoài lớp.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <Alert
          tone={error.kind === "denied" || error.kind === "conflict" ? "warning" : "danger"}
          title="Không mở được bài giảng"
        >
          <p>{error.message}</p>
        </Alert>
      )}
      <Button
        type="button"
        variant="primary"
        size="lg"
        loading={pending}
        loadingText="Đang mở…"
        onClick={handleOpen}
        fullWidth
        leadingIcon={<AdminIcon name="book" size={20} />}
      >
        Mở bài giảng
      </Button>
      {isPublicWarning && (
        <p className="text-[13px] text-[color:var(--a-text-on-cream-muted)]">
          Bài giảng là link công khai. Hệ thống sẽ mở đường dẫn ở tab mới sau khi ghi nhận lượt xem
          của em.
        </p>
      )}
    </div>
  );
}
