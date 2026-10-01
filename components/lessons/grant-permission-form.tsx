"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import type { LessonActionState } from "@/lib/lessons/types";

type GrantAction = (prev: LessonActionState, fd: FormData) => Promise<LessonActionState>;

/**
 * Lớp hiển thị trong picker. UI chỉ nhận các cột an toàn (code + name).
 * Server action vẫn validate `class_id` nhận được — dữ liệu client KHÔNG đáng tin.
 */
export interface GrantClassOption {
  id: string;
  code: string;
  name: string;
}

interface GrantClassFormProps {
  lessonId: string;
  action: GrantAction;
  /** Danh sách lớp active trong phạm vi RLS của user hiện tại. */
  availableClasses: GrantClassOption[];
  /**
   * Lỗi khi tải danh sách lớp (từ parent). Nếu không null, form hiện Alert
   * và vô hiệu hoá — KHÔNG hiển thị picker rỗng (gây hiểu nhầm "chưa có lớp").
   */
  availableClassesError?: string | null;
}

const INITIAL: LessonActionState = { ok: false, kind: "error" };

function SubmitButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant="primary"
      size="md"
      loading={pending}
      loadingText="Đang cấp…"
      disabled={disabled}
    >
      Cấp cho lớp
    </Button>
  );
}

/**
 * Form cấp bài giảng cho LỚP — picker tên lớp (code · name), không dán UUID.
 *
 * Codex vòng 2 mục I.1: giáo viên không hiểu kỹ thuật phải chọn được lớp
 * bằng tên; server action vẫn validate UUID vì dữ liệu client không đáng tin.
 *
 * Codex vòng 2 mục III: logic reset sau success chạy trong `useEffect` + ref
 * marker để chỉ chạy ĐÚNG MỘT LẦN cho mỗi `createdId` — tránh refresh loop.
 */
export function GrantClassPermissionForm({
  lessonId,
  action,
  availableClasses,
  availableClassesError,
}: GrantClassFormProps) {
  const router = useRouter();
  const [state, formAction] = useActionState<LessonActionState, FormData>(action, INITIAL);
  const [selectedId, setSelectedId] = useState<string>("");
  const selectId = useId();
  // Marker ID đã handled — chỉ reset + refresh một lần cho mỗi createdId mới.
  const handledIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (state.ok && state.createdId && state.createdId !== handledIdRef.current) {
      handledIdRef.current = state.createdId;
      setSelectedId("");
      router.refresh();
    }
  }, [state.ok, state.createdId, router]);

  if (availableClassesError) {
    return (
      <Alert tone="danger" title="Không tải được danh sách lớp">
        <p>{availableClassesError}</p>
        <p className="mt-1">Vui lòng tải lại trang. Nếu vẫn lỗi, báo cho quản trị viên.</p>
      </Alert>
    );
  }

  if (availableClasses.length === 0) {
    return (
      <Alert tone="info" title="Chưa có lớp phù hợp để cấp bài giảng">
        <p>Hiện không có lớp active nào trong phạm vi em được phép quản lý.</p>
      </Alert>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="lesson_id" value={lessonId} />

      {state.ok && state.createdId && (
        <Alert tone="success" title="Đã cấp quyền cho lớp">
          <p>Bài giảng đã sẵn sàng cho học viên của lớp vừa chọn.</p>
        </Alert>
      )}
      {!state.ok && state.message && (
        <Alert tone={state.kind === "denied" ? "warning" : "danger"} title="Không cấp được quyền">
          <p>{state.message}</p>
        </Alert>
      )}

      <FormField
        label="Chọn lớp"
        htmlFor={selectId}
        error={state.fieldErrors?.class_id}
        hint="Chọn lớp cần cấp quyền xem bài giảng. Chỉ hiện các lớp em được phép quản lý."
        required
      >
        <Select
          id={selectId}
          name="class_id"
          required
          value={selectedId}
          onChange={(event) => setSelectedId(event.currentTarget.value)}
          invalid={Boolean(state.fieldErrors?.class_id)}
          aria-describedby={state.fieldErrors?.class_id ? `${selectId}-error` : undefined}
        >
          <option value="" disabled>
            — Chọn lớp —
          </option>
          {availableClasses.map((cls) => (
            <option key={cls.id} value={cls.id}>
              {cls.code} · {cls.name}
            </option>
          ))}
        </Select>
      </FormField>

      <div>
        <SubmitButton disabled={!selectedId} />
      </div>
    </form>
  );
}
