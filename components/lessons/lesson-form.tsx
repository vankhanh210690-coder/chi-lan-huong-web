"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  LESSON_SKILLS,
  LESSON_SLUG_MAX,
  LESSON_TITLE_MAX,
  LESSON_DESCRIPTION_MAX,
  LESSON_SOURCE_URL_MAX,
  type LessonActionState,
  type LessonRow,
} from "@/lib/lessons/types";

import { labelLessonSkill } from "./format";

type LessonFormAction = (prev: LessonActionState, fd: FormData) => Promise<LessonActionState>;

interface LessonFormProps {
  mode: "create" | "edit";
  action: LessonFormAction;
  initial?: LessonRow;
  cancelHref: string;
}

const INITIAL_STATE: LessonActionState = { ok: false, kind: "error" };

function SubmitButton({ mode }: { mode: "create" | "edit" }) {
  const { pending } = useFormStatus();
  const primaryLabel = mode === "create" ? "Tạo bài giảng" : "Lưu thay đổi";
  return (
    <Button type="submit" variant="primary" size="lg" loading={pending} loadingText="Đang lưu…">
      {primaryLabel}
    </Button>
  );
}

/**
 * Helper build chuỗi `aria-describedby` nối id của hint (nếu không có
 * error) hoặc id của error (nếu có). FormField render hint/error với id
 * `${htmlFor}-hint` / `${htmlFor}-error` tương ứng.
 */
function describedBy(htmlFor: string, hasHint: boolean, hasError: boolean): string | undefined {
  if (hasError) return `${htmlFor}-error`;
  if (hasHint) return `${htmlFor}-hint`;
  return undefined;
}

export function LessonForm({ mode, action, initial, cancelHref }: LessonFormProps) {
  const [state, formAction] = useActionState<LessonActionState, FormData>(action, INITIAL_STATE);

  const showBanner = state.kind !== "success" && state.message;
  const fe = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="flex flex-col gap-6">
      {showBanner && (
        <Alert
          tone={state.kind === "denied" || state.kind === "conflict" ? "warning" : "danger"}
          title="Không lưu được bài giảng"
        >
          <p>{state.message}</p>
        </Alert>
      )}

      {mode === "edit" && initial && (
        <input type="hidden" name="expected_updated_at" value={initial.updated_at} />
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FormField
          label="Tiêu đề bài giảng"
          htmlFor="title"
          required
          error={state.fieldErrors?.title}
          className="md:col-span-2"
        >
          <Input
            id="title"
            name="title"
            defaultValue={initial?.title ?? ""}
            maxLength={LESSON_TITLE_MAX}
            required
            invalid={!!fe.title}
            aria-describedby={describedBy("title", false, !!fe.title)}
            placeholder="Ví dụ: Task 2 Writing — mở đầu argument"
          />
        </FormField>

        <FormField
          label="Slug (URL-friendly, chữ thường + số + gạch nối)"
          htmlFor="slug"
          required
          error={state.fieldErrors?.slug}
          hint="Ví dụ: task-2-mo-dau-argument. Không đổi được sau khi tạo."
        >
          <Input
            id="slug"
            name="slug"
            defaultValue={initial?.slug ?? ""}
            maxLength={LESSON_SLUG_MAX}
            required
            readOnly={mode === "edit"}
            invalid={!!fe.slug}
            aria-describedby={describedBy("slug", true, !!fe.slug)}
            pattern="^[a-z0-9]+(?:-[a-z0-9]+)*$"
          />
        </FormField>

        <FormField label="Kỹ năng" htmlFor="skill" required error={state.fieldErrors?.skill}>
          <Select
            id="skill"
            name="skill"
            defaultValue={initial?.skill ?? ""}
            required
            invalid={!!fe.skill}
            aria-describedby={describedBy("skill", false, !!fe.skill)}
          >
            <option value="" disabled>
              — Chọn kỹ năng —
            </option>
            {LESSON_SKILLS.map((s) => (
              <option key={s} value={s}>
                {labelLessonSkill(s)}
              </option>
            ))}
          </Select>
        </FormField>

        <FormField label="Trình độ" htmlFor="level" error={state.fieldErrors?.level}>
          <Input
            id="level"
            name="level"
            defaultValue={initial?.level ?? ""}
            placeholder="Ví dụ: B1, B2, IELTS 6.5"
            maxLength={64}
          />
        </FormField>

        <FormField label="Giáo trình" htmlFor="program" error={state.fieldErrors?.program}>
          <Input
            id="program"
            name="program"
            defaultValue={initial?.program ?? ""}
            placeholder="Ví dụ: IELTS Academic"
            maxLength={128}
          />
        </FormField>

        <FormField label="Chủ đề" htmlFor="topic" error={state.fieldErrors?.topic}>
          <Input
            id="topic"
            name="topic"
            defaultValue={initial?.topic ?? ""}
            placeholder="Ví dụ: technology, environment"
            maxLength={128}
          />
        </FormField>

        <FormField
          label="Số thứ tự (không bắt buộc)"
          htmlFor="order_no"
          error={state.fieldErrors?.order_no}
          hint="Dùng để sắp xếp thứ tự hiển thị."
        >
          <Input
            id="order_no"
            name="order_no"
            type="number"
            min={0}
            step={1}
            defaultValue={initial?.order_no ?? ""}
          />
        </FormField>

        <FormField
          label="Mô tả ngắn"
          htmlFor="description"
          error={state.fieldErrors?.description}
          hint="Tối đa 4000 ký tự. Học viên sẽ đọc mô tả này trước khi mở bài."
          className="md:col-span-2"
        >
          <Textarea
            id="description"
            name="description"
            defaultValue={initial?.description ?? ""}
            maxLength={LESSON_DESCRIPTION_MAX}
            rows={4}
          />
        </FormField>

        <FormField
          label="Đường dẫn nguồn (HTTPS)"
          htmlFor="source_url"
          required
          error={state.fieldErrors?.source_url}
          hint="Chỉ chấp nhận HTTPS công khai. Đường dẫn sẽ chỉ hiện với học viên khi họ mở bài."
          className="md:col-span-2"
        >
          <Input
            id="source_url"
            name="source_url"
            type="url"
            defaultValue={initial?.source_url ?? ""}
            maxLength={LESSON_SOURCE_URL_MAX}
            required
            invalid={!!fe.source_url}
            aria-describedby={describedBy("source_url", true, !!fe.source_url)}
            placeholder="https://…"
          />
        </FormField>

        <FormField
          label="Cảnh báo bài công khai"
          htmlFor="is_public_warning"
          error={state.fieldErrors?.is_public_warning}
          className="md:col-span-2"
        >
          <label className="flex items-start gap-3 rounded-[10px] border border-[color:var(--color-border)] bg-white p-3">
            <input
              id="is_public_warning"
              name="is_public_warning"
              type="checkbox"
              value="true"
              defaultChecked={initial ? initial.is_public_warning : true}
              className="mt-1 h-4 w-4 accent-[color:var(--color-brand-navy)]"
            />
            <span className="text-[14px] text-[color:var(--color-text-primary)]">
              Hiển thị nhắc nhở &ldquo;Bài giảng công khai — không chia sẻ đường dẫn ra ngoài
              lớp&rdquo; trên trang chi tiết học viên.
            </span>
          </label>
        </FormField>
      </div>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Link
          href={cancelHref}
          className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-[color:var(--color-border)] px-5 text-[16px] font-medium text-[color:var(--color-text-primary)] hover:bg-[color:var(--color-primary-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)]"
        >
          Huỷ
        </Link>
        <SubmitButton mode={mode} />
      </div>
    </form>
  );
}
