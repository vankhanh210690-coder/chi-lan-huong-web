"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

interface SignOutButtonProps {
  variant?: "primary" | "secondary" | "ghost";
  fullWidth?: boolean;
  label?: string;
}

export function SignOutButton({
  variant = "ghost",
  fullWidth,
  label = "Đăng xuất",
}: SignOutButtonProps) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const handleClick = () => {
    if (pending) return;
    setError(null);
    startTransition(async () => {
      let ok = false;
      try {
        const res = await fetch("/api/auth/sign-out", {
          method: "POST",
          credentials: "same-origin",
        });
        ok = res.ok;
      } catch {
        ok = false;
      }
      if (ok) {
        router.replace("/login");
        router.refresh();
      } else {
        setError("Chưa thể đăng xuất. Vui lòng kiểm tra kết nối và thử lại.");
      }
    });
  };

  return (
    <div className={fullWidth ? "w-full" : undefined}>
      <Button
        variant={variant}
        fullWidth={fullWidth}
        loading={pending}
        loadingText="Đang đăng xuất…"
        onClick={handleClick}
      >
        {label}
      </Button>
      {/* Vùng thông báo cho screen reader — không hiển thị mặc định, chỉ khi có lỗi */}
      <div
        role="alert"
        aria-live="polite"
        className="mt-2 text-[13px] text-[color:var(--color-danger)]"
      >
        {error}
      </div>
    </div>
  );
}
