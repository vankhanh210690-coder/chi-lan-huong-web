"use client";

/**
 * Nút "…" ở mỗi dòng tài khoản → menu: Đặt lại mật khẩu / Đổi vai trò /
 * Khóa–Mở khóa. Menu dùng `position: fixed` (tính từ vị trí nút) để không bị
 * khung bảng (`overflow`) cắt mất.
 */

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AdminIcon } from "@/components/shell/admin-icons";
import {
  ChangeRoleDialog,
  ResetPasswordDialog,
  ToggleActiveDialog,
  type AccountTarget,
} from "./account-dialogs";

interface Props extends AccountTarget {
  isSelf: boolean;
}

const MENU_WIDTH = 220;

export function AccountRowActions({ isSelf, ...target }: Props) {
  const [dialog, setDialog] = useState<null | "reset" | "lock" | "role">(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const open = menuPos !== null;

  const closeMenu = useCallback((focusButton: boolean) => {
    setMenuPos(null);
    if (focusButton) buttonRef.current?.focus();
  }, []);

  const toggleMenu = () => {
    if (open) {
      closeMenu(false);
      return;
    }
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const left = Math.max(8, Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8));
    // Mở lên trên nếu sát đáy màn hình.
    const top = rect.bottom + 180 > window.innerHeight ? rect.top - 6 - 150 : rect.bottom + 6;
    setMenuPos({ top: Math.max(8, top), left });
  };

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();

    const onPointer = (e: PointerEvent) => {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || buttonRef.current?.contains(t)) return;
      closeMenu(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeMenu(true);
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const items = Array.from(
          menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [],
        );
        if (items.length === 0) return;
        const idx = items.indexOf(document.activeElement as HTMLButtonElement);
        const next =
          e.key === "ArrowDown"
            ? items[(idx + 1) % items.length]
            : items[(idx - 1 + items.length) % items.length];
        next.focus();
      }
    };
    const onScroll = () => closeMenu(false);

    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [open, closeMenu]);

  const pick = (next: "reset" | "lock" | "role") => {
    closeMenu(false);
    setDialog(next);
  };

  const itemClass =
    "flex w-full items-center gap-3 rounded-[8px] px-3 py-2.5 text-left text-[14px] font-medium hover:bg-[color:var(--a-lav-50)] focus-visible:bg-[color:var(--a-lav-100)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="a-icon-btn a-icon-btn--bare"
        aria-label={`Thao tác khác cho ${target.fullName}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={toggleMenu}
      >
        <AdminIcon name="more" size={20} />
      </button>

      {menuPos && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={`Thao tác cho ${target.fullName}`}
          className="fixed z-40 rounded-[12px] border border-[color:var(--a-border-lav)] bg-white p-1.5 text-[color:var(--a-text-on-cream)] shadow-[var(--a-shadow-panel)]"
          style={{ top: menuPos.top, left: menuPos.left, width: MENU_WIDTH }}
        >
          <button type="button" role="menuitem" className={itemClass} onClick={() => pick("reset")}>
            <AdminIcon name="rotate" size={18} />
            Đặt lại mật khẩu
          </button>
          <button
            type="button"
            role="menuitem"
            className={itemClass}
            onClick={() => pick("role")}
            disabled={isSelf}
            title={isSelf ? "Không thể tự đổi vai trò tài khoản của mình." : undefined}
          >
            <AdminIcon name="swap" size={18} />
            Đổi vai trò
          </button>
          <button
            type="button"
            role="menuitem"
            className={`${itemClass} ${target.isActive ? "text-[color:var(--a-danger)]" : ""}`}
            onClick={() => pick("lock")}
            disabled={isSelf}
            title={isSelf ? "Không thể tự khóa tài khoản của mình." : undefined}
          >
            <AdminIcon name={target.isActive ? "lock" : "unlock"} size={18} />
            {target.isActive ? "Khóa tài khoản" : "Mở khóa tài khoản"}
          </button>
        </div>
      )}

      <ResetPasswordDialog
        open={dialog === "reset"}
        onClose={() => setDialog(null)}
        target={target}
      />
      <ChangeRoleDialog open={dialog === "role"} onClose={() => setDialog(null)} target={target} />
      <ToggleActiveDialog
        open={dialog === "lock"}
        onClose={() => setDialog(null)}
        target={target}
      />
    </>
  );
}
