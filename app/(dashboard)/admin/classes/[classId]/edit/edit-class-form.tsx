"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { updateClassAction, type ActionState } from "../../actions";

interface EditClassFormProps {
  classId: string;
  initialName: string;
  initialDescription: string;
  initialStart: string;
  initialEnd: string;
}

const initialState: ActionState = { ok: false };

export function EditClassForm({
  classId,
  initialName,
  initialDescription,
  initialStart,
  initialEnd,
}: EditClassFormProps) {
  const boundAction = updateClassAction.bind(null, classId);
  const [state, formAction, pending] = useActionState(boundAction, initialState);

  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [start, setStart] = useState(initialStart);
  const [end, setEnd] = useState(initialEnd);

  const dirty =
    name !== initialName ||
    description !== initialDescription ||
    start !== initialStart ||
    end !== initialEnd;

  // Cảnh báo khi rời trang có thay đổi chưa lưu
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  return (
    <Card padded className="max-w-2xl">
      {state.message && !state.ok && (
        <Alert tone="danger" title="Không lưu được thay đổi" className="mb-4">
          {state.message}
        </Alert>
      )}
      {state.message && state.ok && (
        <Alert tone="info" title="Không có thay đổi" className="mb-4">
          {state.message}
        </Alert>
      )}
      <form action={formAction} className="flex flex-col gap-4" noValidate>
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
            value={name}
            onChange={(e) => setName(e.target.value)}
            invalid={Boolean(state.fieldErrors?.name)}
          />
        </FormField>

        <FormField
          label="Mô tả"
          htmlFor="description"
          hint="Để trống để xoá mô tả. Tối đa 2000 ký tự."
          error={state.fieldErrors?.description}
        >
          <Textarea
            id="description"
            name="description"
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            invalid={Boolean(state.fieldErrors?.description)}
          />
        </FormField>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField
            label="Ngày bắt đầu"
            htmlFor="start_date"
            hint="Để trống để xoá."
            error={state.fieldErrors?.start_date}
          >
            <Input
              id="start_date"
              name="start_date"
              type="date"
              value={start}
              onChange={(e) => setStart(e.target.value)}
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
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              invalid={Boolean(state.fieldErrors?.end_date)}
            />
          </FormField>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <Link
            href={`/admin/classes/${classId}`}
            className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-[10px] text-[16px] font-medium bg-white text-[color:var(--color-text-primary)] border border-[color:var(--color-border)] hover:bg-[color:var(--color-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)]"
          >
            Huỷ
          </Link>
          <Button
            type="submit"
            variant="primary"
            loading={pending}
            loadingText="Đang lưu…"
            disabled={!dirty && !pending}
          >
            Lưu thay đổi
          </Button>
        </div>
      </form>
    </Card>
  );
}
