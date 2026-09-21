"use client";

import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import Link from "next/link";
import { signInAction, type LoginState } from "./actions";

const initialState: LoginState = { ok: false };

export function LoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(signInAction, initialState);

  return (
    <Card padded className="flex flex-col gap-4">
      <div>
        <h1 className="text-[22px] font-semibold text-[color:var(--color-brand-navy)]">
          Đăng nhập để tiếp tục học
        </h1>
        <p className="mt-1 text-[14px] text-[color:var(--color-text-muted)]">
          Tài khoản do giáo viên hoặc quản trị viên cấp. Hệ thống không cho phép đăng ký tự do.
        </p>
      </div>

      {state.message && (
        <Alert tone="danger" title="Không đăng nhập được">
          {state.message}
        </Alert>
      )}

      <form action={formAction} className="flex flex-col gap-4" noValidate>
        <input type="hidden" name="next" value={next} />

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
            aria-describedby={state.fieldErrors?.email ? "email-error" : undefined}
          />
        </FormField>

        <FormField label="Mật khẩu" htmlFor="password" required error={state.fieldErrors?.password}>
          <PasswordInput
            id="password"
            name="password"
            autoComplete="current-password"
            required
            invalid={Boolean(state.fieldErrors?.password)}
            aria-describedby={state.fieldErrors?.password ? "password-error" : undefined}
          />
        </FormField>

        <div className="flex items-center justify-between">
          <Link
            href="/forgot-password"
            className="text-[14px] font-medium text-[color:var(--color-brand-navy)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)] rounded"
          >
            Quên mật khẩu?
          </Link>
        </div>

        <Button type="submit" fullWidth size="lg" loading={pending} loadingText="Đang đăng nhập…">
          Đăng nhập
        </Button>
      </form>
    </Card>
  );
}
