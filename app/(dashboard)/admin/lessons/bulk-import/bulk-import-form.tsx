"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { Textarea } from "@/components/ui/textarea";
import {
  parseBulkLessonUrls,
  type BulkCreateResult,
  type BulkLessonRow,
  type BulkLessonInvalidRow,
} from "@/lib/lessons/bulk-import";

import { bulkImportLessonsAction } from "./actions";
import { INITIAL_BULK_IMPORT_STATE, type BulkImportState } from "./types";

const PLACEHOLDER = `# Mỗi dòng 1 URL. Dòng # là chú thích.
https://levienlanhuongk84.github.io/B2-Unit-1-fashion-matters-en/
https://levienlanhuongk84.github.io/vstep-writing-task1-practice/
https://levienlanhuongk84.github.io/vstep-ck1-51-task1-result-a1-30.09.26/`;

export function BulkImportForm() {
  const [raw, setRaw] = useState("");
  const [preview, setPreview] = useState<{
    valid: BulkLessonRow[];
    invalid: BulkLessonInvalidRow[];
  } | null>(null);
  const [state, formAction] = useActionState<BulkImportState, FormData>(
    bulkImportLessonsAction,
    INITIAL_BULK_IMPORT_STATE,
  );

  const handlePreview = () => {
    const r = parseBulkLessonUrls(raw);
    setPreview({ valid: r.valid, invalid: r.invalid });
  };

  if (state.kind === "success") {
    return <ResultTable state={state} />;
  }

  return (
    <div className="flex flex-col gap-4">
      {state.kind === "denied" && (
        <Alert tone="warning" title="Không có quyền">
          <p>{state.message}</p>
        </Alert>
      )}

      {state.kind === "validation_error" && (
        <Alert tone="danger" title={state.message}>
          {state.invalid.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-[13px]">
              {state.invalid.slice(0, 10).map((e, i) => (
                <li key={i}>
                  Dòng {e.lineNumber}: {e.reason} (`{e.rawUrl}`)
                </li>
              ))}
            </ul>
          )}
        </Alert>
      )}

      <form action={formAction} className="flex flex-col gap-4">
        <Card className="flex flex-col gap-4">
          <FormField label="Danh sách URL bài giảng" htmlFor="urls" required>
            <Textarea
              id="urls"
              name="urls"
              rows={10}
              placeholder={PLACEHOLDER}
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              required
            />
          </FormField>

          <div className="flex items-center gap-3">
            <Button type="button" variant="ghost" onClick={handlePreview}>
              Phân tích &amp; xem trước
            </Button>
            <SubmitButton disabled={!preview || preview.valid.length === 0} />
          </div>
        </Card>

        {preview && <PreviewBlock valid={preview.valid} invalid={preview.invalid} />}
      </form>
    </div>
  );
}

function SubmitButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant="primary"
      size="lg"
      disabled={disabled}
      loading={pending}
      loadingText="Đang tạo…"
    >
      Tạo tất cả
    </Button>
  );
}

function PreviewBlock({
  valid,
  invalid,
}: {
  valid: BulkLessonRow[];
  invalid: BulkLessonInvalidRow[];
}) {
  if (valid.length === 0 && invalid.length === 0) {
    return (
      <Alert tone="info" title="Chưa có URL nào">
        <p>Dán vài URL rồi bấm &quot;Phân tích &amp; xem trước&quot;.</p>
      </Alert>
    );
  }

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-[16px] font-semibold">
        Xem trước · {valid.length} hợp lệ / {invalid.length} lỗi
      </h2>

      {invalid.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-[14px] font-semibold text-[color:var(--color-danger)]">
            URL không hợp lệ
          </h3>
          <ul className="list-disc pl-5 text-[13px]">
            {invalid.map((x, i) => (
              <li key={i}>
                Dòng {x.lineNumber}: {x.error.message}{" "}
                <code className="text-[color:var(--color-text-muted)]">{x.rawUrl}</code>
              </li>
            ))}
          </ul>
        </div>
      )}

      {valid.length > 0 && (
        <div className="overflow-x-auto">
          <table className="min-w-full text-[13px]">
            <thead>
              <tr className="border-b border-[color:var(--color-border)] text-left">
                <th className="py-2 pr-3">Dòng</th>
                <th className="py-2 pr-3">Pattern</th>
                <th className="py-2 pr-3">Tiêu đề đề xuất</th>
                <th className="py-2 pr-3">Slug</th>
                <th className="py-2 pr-3">Kỹ năng</th>
                <th className="py-2 pr-3">Metadata</th>
              </tr>
            </thead>
            <tbody>
              {valid.map((v) => (
                <tr
                  key={`${v.lineNumber}-${v.parsed.source_url}`}
                  className="border-b border-[color:var(--color-border)] last:border-b-0"
                >
                  <td className="py-2 pr-3">{v.lineNumber}</td>
                  <td className="py-2 pr-3">
                    <StatusBadge tone="info">{v.parsed.pattern}</StatusBadge>
                  </td>
                  <td className="py-2 pr-3">{v.parsed.suggestions.title}</td>
                  <td className="py-2 pr-3 font-mono text-[12px]">{v.parsed.suggestions.slug}</td>
                  <td className="py-2 pr-3">
                    {v.parsed.suggestions.skill ?? (
                      <span className="text-[color:var(--color-text-muted)]">(fallback)</span>
                    )}
                  </td>
                  <td className="py-2 pr-3 text-[12px] text-[color:var(--color-text-muted)]">
                    {summarizeMetadata(v.parsed.metadata)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function summarizeMetadata(m: BulkLessonRow["parsed"]["metadata"]): string {
  const bits: string[] = [];
  if (m.exam_type) bits.push(m.exam_type.toUpperCase());
  if (m.kind) bits.push(m.kind);
  if (m.cefr_level) bits.push(m.cefr_level);
  if (m.task_number) bits.push(`Task ${m.task_number}`);
  if (m.unit_number) bits.push(`Unit ${m.unit_number}`);
  if (m.exam_class_code) bits.push(m.exam_class_code);
  if (m.student_code) bits.push(`HV ${m.student_code}`);
  if (m.exam_date) bits.push(m.exam_date);
  return bits.join(" · ");
}

/* ----------------------------------------- Result */

function ResultTable({ state }: { state: Extract<BulkImportState, { kind: "success" }> }) {
  return (
    <div className="flex flex-col gap-4">
      <Alert tone={state.failureCount === 0 ? "success" : "warning"} title={state.message} />

      <div className="flex gap-3">
        <Link
          href="/admin/lessons"
          className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] bg-[color:var(--color-brand-navy)] px-5 text-[16px] font-medium text-white hover:bg-[color:var(--color-brand-navy-hover)]"
        >
          Về danh sách bài giảng
        </Link>
        <Link
          href="/admin/lessons/bulk-import"
          className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] px-5 text-[16px] font-medium text-[color:var(--color-text-primary)] hover:bg-[color:var(--color-bg)]"
        >
          Nhập tiếp lô khác
        </Link>
      </div>

      <Card className="overflow-x-auto">
        <table className="min-w-full text-[13px]">
          <thead>
            <tr className="border-b border-[color:var(--color-border)] text-left">
              <th className="py-2 pr-3">Dòng</th>
              <th className="py-2 pr-3">Tiêu đề</th>
              <th className="py-2 pr-3">Slug</th>
              <th className="py-2 pr-3">Trạng thái</th>
              <th className="py-2 pr-3">Ghi chú</th>
            </tr>
          </thead>
          <tbody>
            {state.results.map((r, i) => (
              <ResultRow key={`${r.lineNumber}-${i}`} row={r} />
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

function ResultRow({ row }: { row: BulkCreateResult }) {
  const tone =
    row.status === "success"
      ? "success"
      : row.status === "denied" || row.status === "conflict"
        ? "warning"
        : "danger";
  const label =
    row.status === "success"
      ? "Thành công"
      : row.status === "validation_error"
        ? "URL lỗi"
        : row.status === "conflict"
          ? "Trùng slug"
          : row.status === "denied"
            ? "Không quyền"
            : "Lỗi khác";

  return (
    <tr className="border-b border-[color:var(--color-border)] last:border-b-0">
      <td className="py-2 pr-3">{row.lineNumber}</td>
      <td className="py-2 pr-3">{row.title}</td>
      <td className="py-2 pr-3 font-mono text-[12px]">
        {row.lessonId ? (
          <Link
            href={`/admin/lessons/${row.lessonId}`}
            className="text-[color:var(--color-brand-navy)] hover:underline"
          >
            {row.slug}
          </Link>
        ) : (
          row.slug
        )}
      </td>
      <td className="py-2 pr-3">
        <StatusBadge tone={tone}>{label}</StatusBadge>
      </td>
      <td className="py-2 pr-3 text-[12px] text-[color:var(--color-text-muted)]">
        {row.message ?? ""}
      </td>
    </tr>
  );
}
