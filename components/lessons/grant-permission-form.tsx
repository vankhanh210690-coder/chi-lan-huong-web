"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import type { LessonClassCandidate, LessonStudentCandidate } from "@/lib/lessons/candidates";
import type { LessonActionState } from "@/lib/lessons/types";

import { LessonClassPicker } from "./lesson-class-picker";
import { LessonStudentPicker } from "./lesson-student-picker";

type GrantAction = (prev: LessonActionState, fd: FormData) => Promise<LessonActionState>;

interface GrantClassFormProps {
  lessonId: string;
  action: GrantAction;
}

interface GrantStudentFormProps {
  lessonId: string;
  action: GrantAction;
}

const INITIAL: LessonActionState = { ok: false, kind: "error" };

function ClassSubmitButton({ disabled }: { disabled: boolean }) {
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

function StudentSubmitButton({ disabled }: { disabled: boolean }) {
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
      Cấp cho học viên
    </Button>
  );
}

/**
 * Form cấp bài giảng cho LỚP — dùng dialog picker có tìm kiếm thay cho
 * input UUID / select pre-load. Picker chỉ hiện lớp trong phạm vi RLS của
 * session (admin tất cả; teacher chỉ lớp mình teach).
 *
 * Server action vẫn validate UUID vì dữ liệu client không đáng tin.
 * Reset sau success chạy trong `useEffect` + ref marker để chỉ chạy đúng
 * một lần cho mỗi `createdId` — tránh refresh loop.
 */
export function GrantClassPermissionForm({ lessonId, action }: GrantClassFormProps) {
  const router = useRouter();
  const [state, formAction] = useActionState<LessonActionState, FormData>(action, INITIAL);
  const [selected, setSelected] = useState<LessonClassCandidate | null>(null);
  const fieldId = useId();
  const handledIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (state.ok && state.createdId && state.createdId !== handledIdRef.current) {
      handledIdRef.current = state.createdId;
      setSelected(null);
      router.refresh();
    }
  }, [state.ok, state.createdId, router]);

  const classIdError = state.fieldErrors?.class_id;

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="lesson_id" value={lessonId} />
      <input type="hidden" name="class_id" value={selected?.id ?? ""} />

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
        label="Lớp cần cấp"
        htmlFor={fieldId}
        error={classIdError}
        hint="Bộ chọn chỉ hiện lớp đang hoạt động trong phạm vi em được quản lý."
        required
      >
        {/*
         * `htmlFor` của FormField trỏ tới id của trigger button bên trong
         * LessonClassPicker không khả thi vì button do component tự quản.
         * Thay vì vậy, bọc picker trong div có id — label vẫn associate
         * đúng (click label focus vào vùng picker) + describedById giúp
         * screen reader đọc hint/error khi focus vào nút chọn.
         */}
        <div id={fieldId}>
          <LessonClassPicker
            value={selected}
            onChange={setSelected}
            invalid={Boolean(classIdError)}
            describedById={classIdError ? `${fieldId}-error` : `${fieldId}-hint`}
          />
        </div>
      </FormField>

      <div>
        <ClassSubmitButton disabled={!selected} />
      </div>
    </form>
  );
}

/**
 * Form cấp bài giảng cho TỪNG HỌC VIÊN (LUP). Dùng dialog picker có tìm
 * kiếm; không ép dán UUID.
 *
 * Picker gọi RPC `search_lesson_student_candidates` qua wrapper
 * `searchLessonStudentCandidatesAction`:
 *  - Admin: thấy mọi student active (kể cả orphan chưa thuộc lớp).
 *  - Teacher: chỉ student thuộc ≥ 1 class active mình teach.
 *
 * Server action `grantLessonToStudentAction` vẫn re-validate UUID — client
 * data không đáng tin, kể cả qua picker.
 */
export function GrantStudentPermissionForm({ lessonId, action }: GrantStudentFormProps) {
  const router = useRouter();
  const [state, formAction] = useActionState<LessonActionState, FormData>(action, INITIAL);
  const [selected, setSelected] = useState<LessonStudentCandidate | null>(null);
  const fieldId = useId();
  const handledIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (state.ok && state.createdId && state.createdId !== handledIdRef.current) {
      handledIdRef.current = state.createdId;
      setSelected(null);
      router.refresh();
    }
  }, [state.ok, state.createdId, router]);

  const studentIdError = state.fieldErrors?.student_id;

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="lesson_id" value={lessonId} />
      <input type="hidden" name="student_id" value={selected?.student_id ?? ""} />

      {state.ok && state.createdId && (
        <Alert tone="success" title="Đã cấp quyền cho học viên">
          <p>Học viên vừa chọn đã có quyền xem riêng bài giảng này.</p>
        </Alert>
      )}
      {!state.ok && state.message && (
        <Alert tone={state.kind === "denied" ? "warning" : "danger"} title="Không cấp được quyền">
          <p>{state.message}</p>
        </Alert>
      )}

      <FormField
        label="Học viên cần cấp"
        htmlFor={fieldId}
        error={studentIdError}
        hint="Bộ chọn chỉ hiện học viên đang hoạt động trong phạm vi em được quản lý."
        required
      >
        <div id={fieldId}>
          <LessonStudentPicker
            value={selected}
            onChange={setSelected}
            invalid={Boolean(studentIdError)}
            describedById={studentIdError ? `${fieldId}-error` : `${fieldId}-hint`}
          />
        </div>
      </FormField>

      <div>
        <StudentSubmitButton disabled={!selected} />
      </div>
    </form>
  );
}
