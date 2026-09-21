"use client";

import type { InputHTMLAttributes } from "react";
import { forwardRef, useId, useState } from "react";
import { cn } from "@/lib/ui/cn";
import { Input } from "./input";

interface PasswordInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  invalid?: boolean;
}

export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  function PasswordInput({ className, invalid, ...rest }, ref) {
    const [visible, setVisible] = useState(false);
    const labelId = useId();

    return (
      <div className={cn("relative", className)}>
        <Input
          ref={ref}
          type={visible ? "text" : "password"}
          invalid={invalid}
          className="pr-14"
          aria-describedby={labelId}
          {...rest}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-pressed={visible}
          aria-label={visible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
          id={labelId}
          className={cn(
            "absolute right-2 top-1/2 -translate-y-1/2",
            "min-h-[36px] px-3 rounded-[8px] text-[14px]",
            "text-[color:var(--color-brand-navy)] font-medium",
            "hover:bg-[color:var(--color-bg)]",
            "focus-visible:outline-2 focus-visible:outline-offset-2",
            "focus-visible:outline-[color:var(--color-focus-ring)]",
          )}
        >
          {visible ? "Ẩn" : "Hiện"}
        </button>
      </div>
    );
  },
);
