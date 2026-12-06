"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/ui/cn";
import { UiSkinProvider, useUiSkin } from "./ui-skin";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  /**
   * Cho phép chặn đóng khi đang có request đang chạy — tránh mất trạng thái.
   */
  closeOnBackdrop?: boolean;
}

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  className,
  closeOnBackdrop = true,
}: DialogProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const previousActive = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descId = useId();
  // Trong AdminShellV2 → mặc skin admin V3 (portal nằm ngoài `.admin-v2`).
  const admin = useUiSkin() !== "default";

  useEffect(() => {
    if (!open) return;
    previousActive.current = (document.activeElement as HTMLElement | null) ?? null;

    // Focus vào phần tử focusable đầu tiên trong dialog (hoặc chính container).
    const el = containerRef.current;
    if (el) {
      const focusables = el.querySelectorAll<HTMLElement>(FOCUSABLE);
      const first = focusables[0] ?? el;
      first.focus();
    }

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      if (!containerRef.current) return;
      const focusables = containerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (focusables.length === 0) {
        event.preventDefault();
        containerRef.current.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKey, true);

    // Khoá scroll body
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKey, true);
      document.body.style.overflow = prevOverflow;
      previousActive.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  if (typeof document === "undefined") return null;

  if (admin) {
    return createPortal(
      <div
        className="admin-v2-portal a-dialog-backdrop"
        onMouseDown={(e) => {
          if (!closeOnBackdrop) return;
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <UiSkinProvider skin="admin-dialog">
          <div
            ref={containerRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={description ? descId : undefined}
            tabIndex={-1}
            className={cn("a-dialog", className)}
          >
            <div className="a-dialog__head">
              <h2 id={titleId} className="a-dialog__title">
                {title}
              </h2>
              {description && (
                <p id={descId} className="a-dialog__desc">
                  {description}
                </p>
              )}
            </div>
            <div className="a-dialog__body">{children}</div>
            {footer && <div className="a-dialog__foot">{footer}</div>}
          </div>
        </UiSkinProvider>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-3 sm:p-6"
      onMouseDown={(e) => {
        if (!closeOnBackdrop) return;
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={cn(
          "w-full sm:max-w-lg max-h-[calc(100vh-1.5rem)] overflow-y-auto",
          "bg-[color:var(--color-surface)] rounded-t-[18px] sm:rounded-[18px]",
          "border border-[color:var(--color-border)] shadow-xl outline-none",
          "flex flex-col",
          className,
        )}
      >
        <div className="p-5 sm:p-6 border-b border-[color:var(--color-border)]">
          <h2
            id={titleId}
            className="text-[18px] font-semibold text-[color:var(--color-text-primary)]"
          >
            {title}
          </h2>
          {description && (
            <p id={descId} className="mt-1 text-[14px] text-[color:var(--color-text-muted)]">
              {description}
            </p>
          )}
        </div>
        <div className="p-5 sm:p-6 flex-1">{children}</div>
        {footer && (
          <div className="p-4 sm:p-5 border-t border-[color:var(--color-border)] flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
