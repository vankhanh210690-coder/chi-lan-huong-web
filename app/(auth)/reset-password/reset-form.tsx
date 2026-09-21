"use client";

import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { PasswordInput } from "@/components/ui/password-input";
import { updatePassword, type ResetState } from "./actions";

const initialState: ResetState = { ok: false };

export function ResetForm() {
  const [state, formAction, pending] = useActionState(updatePassword, initialState);

  return (
    <Card padded className="flex flex-col gap-4">
      <div>
        <h1 className="text-[22px] font-semibold text-[color:var(--color-brand-navy)]">
          Đặt lại mật khẩu
        </h1>
        <p className="mt-1 text-[14px] text-[color:var(--color-text-muted)]">
          Đây là chức năng đặt hoặc đổi mật khẩu cho phiên đã xác thực. Em vui lòng nhập mật khẩu
          mới; mật khẩu cần tối thiểu 10 ký tự.
        </p>
      </div>

      {state.message && (
        <Alert tone="danger" title="Không đặt được mật khẩu">
          {state.message}
        </Alert>
      )}

      <form action={formAction} className="flex flex-col gap-4" noValidate>
        <FormField
          label="Mật khẩu mới"
          htmlFor="password"
          required
          error={state.fieldErrors?.password}
        >
          <PasswordInput
            id="password"
            name="password"
            autoComplete="new-password"
            required
            minLength={10}
            invalid={Boolean(state.fieldErrors?.password)}
          />
        </FormField>

        <FormField
          label="Nhập lại mật khẩu"
          htmlFor="confirm"
          required
          error={state.fieldErrors?.confirm}
        >
          <PasswordInput
            id="confirm"
            name="confirm"
            autoComplete="new-password"
            required
            minLength={10}
            invalid={Boolean(state.fieldErrors?.confirm)}
          />
        </FormField>

        <Button type="submit" fullWidth size="lg" loading={pending} loadingText="Đang cập nhật…">
          Cập nhật mật khẩu
        </Button>
      </form>
    </Card>
  );
}
