"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { requestPasswordReset, type ForgotState } from "./actions";

const initialState: ForgotState = { submitted: false };

export function ForgotForm() {
  const [state, formAction, pending] = useActionState(requestPasswordReset, initialState);

  return (
    <Card padded className="flex flex-col gap-4">
      <div>
        <h1 className="text-[22px] font-semibold text-[color:var(--color-brand-navy)]">
          Quên mật khẩu
        </h1>
        <p className="mt-1 text-[14px] text-[color:var(--color-text-muted)]">
          Nhập email của em. Nếu email này thuộc tài khoản hợp lệ, hệ thống sẽ gửi liên kết đặt lại
          mật khẩu. Liên kết chỉ có hiệu lực trong một khoảng thời gian nhất định và chỉ dùng được
          một lần.
        </p>
      </div>

      {state.configError && (
        <Alert tone="danger" title="Chưa thể gửi yêu cầu">
          Vui lòng liên hệ quản trị viên để hoàn tất cấu hình hệ thống. Chúng tôi chưa gửi email
          nào.
        </Alert>
      )}

      {state.submitted ? (
        <Alert tone="success" title="Đã gửi yêu cầu">
          Nếu email của em thuộc tài khoản hợp lệ, một liên kết đặt lại mật khẩu đã được gửi đến hộp
          thư. Vui lòng kiểm tra hộp thư đến và cả thư mục spam.
        </Alert>
      ) : (
        <form action={formAction} className="flex flex-col gap-4" noValidate>
          <FormField label="Email" htmlFor="email" required error={state.fieldErrors?.email}>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              required
              invalid={Boolean(state.fieldErrors?.email)}
            />
          </FormField>

          <Button type="submit" fullWidth size="lg" loading={pending} loadingText="Đang gửi…">
            Gửi liên kết đặt lại
          </Button>
        </form>
      )}

      <div className="text-[14px]">
        <Link
          href="/login"
          className="text-[color:var(--color-brand-navy)] font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)] rounded"
        >
          ← Quay lại đăng nhập
        </Link>
      </div>
    </Card>
  );
}
