"use client";

import { useActionState, useMemo } from "react";
import { useFormStatus } from "react-dom";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { Textarea } from "@/components/ui/textarea";
import { provisionedRowsToCsv, type ProvisionedRow } from "@/lib/students/bulk-provision";

import { bulkProvisionStudentsAction } from "./actions";
import { INITIAL_BULK_STATE, type BulkProvisionState } from "./types";

const PLACEHOLDER = `# Mỗi dòng: Họ tên, Email, Mã HV (tuỳ chọn)
# Dòng bắt đầu bằng # là chú thích.
Nguyễn Văn A, nva@example.com, A1
Trần Thị B, ttb@example.com, A2
Lê Quốc C, lqc@example.com, B9`;

export function BulkProvisionForm({ classId }: { classId: string }) {
  const [state, formAction] = useActionState<BulkProvisionState, FormData>(
    bulkProvisionStudentsAction,
    INITIAL_BULK_STATE,
  );

  if (state.kind === "success") {
    return <ResultTable state={state} classId={classId} />;
  }

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="class_id" value={classId} />

      {state.kind === "denied" && (
        <Alert tone="warning" title="Không có quyền">
          <p>{state.message}</p>
        </Alert>
      )}

      {state.kind === "validation_error" && (
        <Alert tone="danger" title={state.message}>
          {state.errors.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-[13px]">
              {state.errors.map((e, i) => (
                <li key={i}>
                  {e.kind === "invalid_row"
                    ? `Dòng ${e.lineNumber}: ${e.reason} (raw: ${e.raw})`
                    : e.message}
                </li>
              ))}
            </ul>
          )}
        </Alert>
      )}

      <Card className="flex flex-col gap-4">
        <FormField
          label="Danh sách học viên"
          htmlFor="roster"
          hint="Mỗi dòng: Họ tên, Email, Mã HV (tuỳ chọn). Mã HV dạng A1, B9, C12."
          required
        >
          <Textarea
            id="roster"
            name="roster"
            rows={14}
            placeholder={PLACEHOLDER}
            required
            aria-describedby="roster-hint"
          />
        </FormField>

        <SubmitButton />
      </Card>
    </form>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <div className="flex items-center gap-3">
      <Button
        type="submit"
        variant="primary"
        size="lg"
        loading={pending}
        loadingText="Đang cấp phát…"
      >
        Tạo tài khoản + thêm vào lớp
      </Button>
      <p className="text-[12px] text-[color:var(--color-text-muted)]">
        Thao tác không thể undo. Mật khẩu chỉ hiển thị 1 lần.
      </p>
    </div>
  );
}

/* --------------------------------------------- Result */

function ResultTable({
  state,
  classId,
}: {
  state: Extract<BulkProvisionState, { kind: "success" }>;
  classId: string;
}) {
  const csv = useMemo(() => provisionedRowsToCsv(state.rows), [state.rows]);

  const handleDownload = () => {
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bulk-provision-${classId}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(csv);
    } catch {
      // Clipboard API đôi khi bị chặn (iframe). Fallback: chọn tất cả qua download.
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Alert tone={state.failureCount === 0 ? "success" : "warning"} title={state.message}>
        <p className="text-[13px]">
          <strong>Quan trọng:</strong> mật khẩu chỉ hiển thị ở màn này. Vui lòng Tải CSV hoặc Copy
          ngay để chuyển cho giáo viên. Mật khẩu KHÔNG lưu plain text ở hệ thống.
        </p>
      </Alert>

      <div className="flex gap-3">
        <Button type="button" variant="primary" onClick={handleDownload}>
          Tải CSV
        </Button>
        <Button type="button" variant="ghost" onClick={handleCopy}>
          Copy CSV vào clipboard
        </Button>
      </div>

      <Card className="overflow-x-auto">
        <table className="min-w-full text-[14px]">
          <thead>
            <tr className="border-b border-[color:var(--color-border)] text-left">
              <th className="py-2 pr-3 font-semibold">Họ tên</th>
              <th className="py-2 pr-3 font-semibold">Email</th>
              <th className="py-2 pr-3 font-semibold">Mật khẩu</th>
              <th className="py-2 pr-3 font-semibold">Mã HV</th>
              <th className="py-2 pr-3 font-semibold">Trạng thái</th>
              <th className="py-2 pr-3 font-semibold">Ghi chú</th>
            </tr>
          </thead>
          <tbody>
            {state.rows.map((r, i) => (
              <ResultRow key={`${r.email}-${i}`} row={r} />
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

function ResultRow({ row }: { row: ProvisionedRow }) {
  const tone =
    row.status === "success" ? "success" : row.status === "duplicate_email" ? "warning" : "danger";
  const label =
    row.status === "success"
      ? "Thành công"
      : row.status === "duplicate_email"
        ? "Email đã tồn tại"
        : row.status === "auth_error"
          ? "Lỗi tạo tài khoản"
          : "Lỗi thêm vào lớp";

  return (
    <tr className="border-b border-[color:var(--color-border)] last:border-b-0">
      <td className="py-2 pr-3">{row.full_name}</td>
      <td className="py-2 pr-3 font-mono text-[13px]">{row.email}</td>
      <td className="py-2 pr-3 font-mono text-[13px]">
        {row.status === "success" ? (
          row.password
        ) : (
          <span className="text-[color:var(--color-text-muted)]">—</span>
        )}
      </td>
      <td className="py-2 pr-3">{row.student_code ?? "—"}</td>
      <td className="py-2 pr-3">
        <StatusBadge tone={tone}>{label}</StatusBadge>
      </td>
      <td className="py-2 pr-3 text-[12px] text-[color:var(--color-text-muted)]">
        {row.error_message ?? ""}
      </td>
    </tr>
  );
}
