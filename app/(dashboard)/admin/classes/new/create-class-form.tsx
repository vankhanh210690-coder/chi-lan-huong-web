"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createClassAction, type ActionState } from "../actions";

const initialState: ActionState = { ok: false };

export function CreateClassForm() {
  const [state, formAction, pending] = useActionState(createClassAction, initialState);

  return (
    <Card padded className="max-w-2xl">
      {state.message && !state.ok && (
        <Alert tone="danger" title="Không tạo được lớp" className="mb-4">
          {state.message}
        </Alert>
      )}
      <form action={formAction} className="flex flex-col gap-4" noValidate>
        <FormField
          label="Mã lớp"
          htmlFor="code"
          required
          hint="Duy nhất trong hệ thống, không phân biệt hoa/thường. Tối đa 32 ký tự."
          error={state.fieldErrors?.code}
        >
          <Input
            id="code"
            name="code"
            type="text"
            maxLength={32}
            autoCapitalize="characters"
            required
            invalid={Boolean(state.fieldErrors?.code)}
          />
        </FormField>

        <FormField
          label="Tên lớp"
          htmlFor="name"
          required
          hint="Tối đa 150 ký tự."
          error={state.fieldErrors?.name}
        >
          <Input
            id="name"
            name="name"
            type="text"
            maxLength={150}
            required
            invalid={Boolean(state.fieldErrors?.name)}
          />
        </FormField>

        <FormField
          label="Mô tả"
          htmlFor="description"
          hint="Tuỳ chọn, tối đa 2000 ký tự."
          error={state.fieldErrors?.description}
        >
          <Textarea
            id="description"
            name="description"
            maxLength={2000}
            invalid={Boolean(state.fieldErrors?.description)}
          />
        </FormField>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField
            label="Ngày bắt đầu"
            htmlFor="start_date"
            hint="Tuỳ chọn."
            error={state.fieldErrors?.start_date}
          >
            <Input
              id="start_date"
              name="start_date"
              type="date"
              invalid={Boolean(state.fieldErrors?.start_date)}
            />
          </FormField>
          <FormField
            label="Ngày kết thúc"
            htmlFor="end_date"
            hint="Phải sau hoặc bằng ngày bắt đầu."
            error={state.fieldErrors?.end_date}
          >
            <Input
              id="end_date"
              name="end_date"
              type="date"
              invalid={Boolean(state.fieldErrors?.end_date)}
            />
          </FormField>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <Link
            href="/admin/classes"
            className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-[10px] text-[16px] font-medium bg-white text-[color:var(--color-text-primary)] border border-[color:var(--color-border)] hover:bg-[color:var(--color-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)]"
          >
            Huỷ
          </Link>
          <Button type="submit" variant="primary" loading={pending} loadingText="Đang tạo lớp…">
            Tạo lớp
          </Button>
        </div>
      </form>
    </Card>
  );
}
