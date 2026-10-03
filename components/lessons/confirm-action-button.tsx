"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import type { LessonActionState } from "@/lib/lessons/types";

type ConfirmVariant = "danger" | "primary";

interface ConfirmActionButtonProps {
  label: ReactNode;
  buttonVariant?: ConfirmVariant;
  dialogTitle: string;
  dialogDescription?: ReactNode;
  confirmLabel: string;
  action: () => Promise<LessonActionState>;
  successMessage?: string;
  className?: string;
}

/**
 * Button + confirm dialog cho các thao tác nguy hiểm (archive lesson, revoke
 * permission). Không kiểm quyền ở client — server action tự guard.
 */
export function ConfirmActionButton({
  label,
  buttonVariant = "danger",
  dialogTitle,
  dialogDescription,
  confirmLabel,
  action,
  successMessage,
  className,
}: ConfirmActionButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<LessonActionState | null>(null);
  const [pending, startTransition] = useTransition();

  const handleConfirm = () => {
    setState(null);
    startTransition(async () => {
      const result = await action();
      setState(result);
      if (result.ok) {
        router.refresh();
        // Đóng dialog sau 1.2s để user thấy thông báo thành công.
        setTimeout(() => {
          setOpen(false);
          setState(null);
        }, 1200);
      }
    });
  };

  return (
    <>
      <Button
        type="button"
        variant={buttonVariant === "danger" ? "danger" : "primary"}
        className={className}
        onClick={() => {
          setState(null);
          setOpen(true);
        }}
      >
        {label}
      </Button>

      <Dialog
        open={open}
        onClose={() => (pending ? undefined : setOpen(false))}
        title={dialogTitle}
        description={dialogDescription}
        closeOnBackdrop={!pending}
        footer={
          <>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
              Huỷ
            </Button>
            <Button
              type="button"
              variant={buttonVariant === "danger" ? "danger" : "primary"}
              onClick={handleConfirm}
              loading={pending}
              loadingText="Đang xử lý…"
            >
              {confirmLabel}
            </Button>
          </>
        }
      >
        {state && state.ok && (
          <Alert tone="success" title="Thành công">
            <p>{successMessage ?? state.message ?? "Đã thực hiện thao tác."}</p>
          </Alert>
        )}
        {state && !state.ok && (
          <Alert
            tone={state.kind === "denied" || state.kind === "conflict" ? "warning" : "danger"}
            title="Không thực hiện được"
          >
            <p>{state.message ?? "Có lỗi xảy ra."}</p>
          </Alert>
        )}
        {!state && (
          <p className="text-[14px] text-[color:var(--color-text-primary)]">
            Bạn có chắc muốn thực hiện thao tác này?
          </p>
        )}
      </Dialog>
    </>
  );
}
