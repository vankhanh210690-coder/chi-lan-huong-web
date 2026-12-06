"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import type { ActionState } from "../actions";
import { GENERIC_ACTION_ERROR } from "../error-messages";

interface ConfirmActionButtonProps {
  triggerLabel: string;
  triggerVariant?: "primary" | "secondary" | "ghost" | "danger";
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  formData: Record<string, string>;
  successMessage?: string;
  /**
   * Class cho nút mở dialog theo skin admin V3 (vd. `a-btn a-btn--secondary`).
   * Khi có, nút trigger render `<button>` thuần với class này thay cho
   * `Button` của components/ui.
   */
  triggerClassName?: string;
  /** Icon (JSX tĩnh) đặt trước nhãn của nút trigger. */
  triggerIcon?: ReactNode;
}

const initial: ActionState = { ok: false };

/**
 * Nút mở dialog xác nhận thao tác. Sau khi mutation server action:
 *  - Thành công → hiển thị Alert success trong dialog + `router.refresh()`
 *    để Server Component render lại dữ liệu mới, rồi đóng dialog sau
 *    một khoảng ngắn để screen reader đọc thông báo. `revalidatePath()`
 *    ở server + `router.refresh()` ở client đảm bảo giao diện cập nhật
 *    ngay không cần người dùng tự F5.
 *  - Thất bại → **giữ dialog mở**, hiển thị Alert lỗi tiếng Việt thân
 *    thiện. Không lộ stack/SQL/schema.
 *  - Exception ngoài dự kiến từ action → chuyển sang message chung, thoát
 *    trạng thái pending đúng cách.
 *
 * Chống bấm lặp bằng `isPending` từ `useTransition` + `disabled` trên nút.
 */
export function ConfirmActionButton({
  triggerLabel,
  triggerVariant = "danger",
  title,
  description,
  confirmLabel,
  cancelLabel = "Huỷ",
  action,
  formData,
  successMessage,
  triggerClassName,
  triggerIcon,
}: ConfirmActionButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<ActionState>(initial);
  const [isPending, start] = useTransition();

  const closeAndReset = () => {
    setOpen(false);
    setState(initial);
  };

  const onConfirm = () => {
    if (isPending) return;
    const fd = new FormData();
    for (const [k, v] of Object.entries(formData)) fd.set(k, v);
    start(async () => {
      let result: ActionState;
      try {
        result = await action(initial, fd);
      } catch {
        // Exception ngoài dự kiến (mạng, timeout, server 500). Không lộ
        // chi tiết; giữ dialog mở để người dùng thử lại.
        setState({ ok: false, message: GENERIC_ACTION_ERROR });
        return;
      }
      setState(result);
      if (result.ok) {
        router.refresh();
        // Đóng dialog sau chút delay để screen reader đọc thông báo.
        setTimeout(closeAndReset, 400);
      }
      // Nếu !result.ok → giữ dialog mở với Alert lỗi.
    });
  };

  return (
    <>
      {triggerClassName ? (
        <button type="button" className={triggerClassName} onClick={() => setOpen(true)}>
          {triggerIcon}
          <span>{triggerLabel}</span>
        </button>
      ) : (
        <Button type="button" variant={triggerVariant} onClick={() => setOpen(true)}>
          {triggerLabel}
        </Button>
      )}
      <Dialog
        open={open}
        onClose={() => {
          if (isPending) return;
          closeAndReset();
        }}
        closeOnBackdrop={!isPending}
        title={title}
        description={typeof description === "string" ? description : undefined}
        footer={
          <>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                if (isPending) return;
                closeAndReset();
              }}
              disabled={isPending}
            >
              {cancelLabel}
            </Button>
            <Button
              type="button"
              variant={triggerVariant === "danger" ? "danger" : "primary"}
              onClick={onConfirm}
              disabled={isPending}
              loading={isPending}
              loadingText="Đang thực hiện…"
            >
              {confirmLabel}
            </Button>
          </>
        }
      >
        {typeof description !== "string" && <div className="mb-3">{description}</div>}
        {state.message && state.ok && (
          <Alert tone="success" title={successMessage ?? "Thành công"}>
            {state.message}
          </Alert>
        )}
        {state.message && !state.ok && (
          <Alert tone="danger" title="Không thực hiện được">
            {state.message}
          </Alert>
        )}
      </Dialog>
    </>
  );
}
