"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { LoadingSkeleton } from "@/components/ui/loading-skeleton";
import { searchCandidatesAction } from "../candidate-actions";
import { assignTeacherAction, addStudentAction, type ActionState } from "../actions";
import { GENERIC_ACTION_ERROR, GENERIC_SEARCH_ERROR } from "../error-messages";
import type { ProfileCandidate } from "@/lib/classes/types";

interface CandidatePickerProps {
  classId: string;
  role: "teacher" | "student";
  triggerLabel: string;
  title: string;
  submitLabel: string;
  className?: string;
  /**
   * Class cho nút mở dialog theo skin admin V3 (vd. `a-btn a-btn--primary
   * a-btn--sm`). Khi có, trigger render `<button>` thuần với class này.
   */
  triggerClassName?: string;
  /** Icon (JSX tĩnh) đặt trước nhãn của nút trigger. */
  triggerIcon?: ReactNode;
}

const initialActionState: ActionState = { ok: false };

/**
 * Dialog tìm và chọn 1 ứng viên (teacher hoặc student) để phân công vào lớp.
 *
 * Hành vi (Codex vòng 2 mục III):
 *  - Bắt exception từ cả `searchCandidatesAction` lẫn mutation
 *    (`assignTeacherAction`/`addStudentAction`); hiển thị thông báo tiếng
 *    Việt thân thiện, không lộ stack/SQL/schema.
 *  - Race-safe: mỗi request tìm kiếm mang `seqRef` tăng dần + `abortedRef`
 *    được set khi dialog đóng. State chỉ cập nhật khi request thuộc
 *    generation đang mở dialog.
 *  - Sau mutation thành công → `router.refresh()` để Server Component
 *    render lại danh sách thành viên → đóng dialog.
 *  - Sau mutation thất bại → giữ dialog mở với Alert lỗi. Người dùng có
 *    thể chỉnh lựa chọn và bấm lại.
 *  - Ngăn gửi lặp: `isSubmitting` (từ `useTransition`) + `disabled` trên
 *    nút submit trong lúc pending.
 *  - Luôn thoát trạng thái loading kể cả khi try khối lỗi.
 */
export function CandidatePicker({
  classId,
  role,
  triggerLabel,
  title,
  submitLabel,
  className,
  triggerClassName,
  triggerIcon,
}: CandidatePickerProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<ProfileCandidate[]>([]);
  const [selected, setSelected] = useState<ProfileCandidate | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionState, setActionState] = useState<ActionState>(initialActionState);
  const [isSubmitting, startSubmit] = useTransition();

  const seqRef = useRef(0);
  // Khi dialog đóng, `abortedRef.current = true` để callback của các request
  // đang bay không set state lên component nữa (chống stale update).
  const abortedRef = useRef(false);

  const doSearch = useCallback(
    async (q: string) => {
      const mySeq = ++seqRef.current;
      setLoading(true);
      setLoadError(null);
      try {
        const result = await searchCandidatesAction({ classId, role, search: q });
        if (abortedRef.current || mySeq !== seqRef.current) return;
        if (!result.ok) {
          setLoadError(result.message);
          setItems([]);
          return;
        }
        setItems(result.items);
      } catch {
        if (abortedRef.current || mySeq !== seqRef.current) return;
        setLoadError(GENERIC_SEARCH_ERROR);
        setItems([]);
      } finally {
        if (!abortedRef.current && mySeq === seqRef.current) setLoading(false);
      }
    },
    [classId, role],
  );

  useEffect(() => {
    if (!open) return;
    // Reset abort flag mỗi lần mở dialog.
    abortedRef.current = false;
    const t = setTimeout(
      () => {
        void doSearch(search);
      },
      search.length === 0 ? 0 : 250,
    );
    return () => clearTimeout(t);
  }, [search, open, doSearch]);

  const reset = () => {
    setSearch("");
    setItems([]);
    setSelected(null);
    setActionState(initialActionState);
    setLoadError(null);
    setLoading(false);
  };

  const closeDialog = () => {
    // Đánh dấu abort để request tìm kiếm đang bay không set state nữa.
    abortedRef.current = true;
    // Tăng seq để callback cũ so sánh sẽ trượt.
    seqRef.current++;
    setOpen(false);
    reset();
  };

  const onSubmit = () => {
    if (!selected || isSubmitting) return;
    const fd = new FormData();
    fd.set("class_id", classId);
    fd.set(role === "teacher" ? "teacher_id" : "student_id", selected.id);
    startSubmit(async () => {
      const action = role === "teacher" ? assignTeacherAction : addStudentAction;
      let result: ActionState;
      try {
        result = await action(initialActionState, fd);
      } catch {
        setActionState({ ok: false, message: GENERIC_ACTION_ERROR });
        return;
      }
      setActionState(result);
      if (result.ok) {
        router.refresh();
        closeDialog();
      }
      // Nếu !result.ok → GIỮ DIALOG MỞ với Alert lỗi.
    });
  };

  return (
    <>
      {triggerClassName ? (
        <button type="button" className={triggerClassName} onClick={() => setOpen(true)}>
          {triggerIcon}
          <span>{triggerLabel}</span>
        </button>
      ) : (
        <Button
          type="button"
          variant="secondary"
          onClick={() => setOpen(true)}
          className={className}
        >
          {triggerLabel}
        </Button>
      )}
      <Dialog
        open={open}
        onClose={() => {
          if (isSubmitting) return;
          closeDialog();
        }}
        closeOnBackdrop={!isSubmitting}
        title={title}
        description={
          role === "teacher"
            ? "Chọn giáo viên đang hoạt động. Không hiện tài khoản đã bị khoá hoặc đã có phân công đang hoạt động trong lớp."
            : "Chọn học viên đang hoạt động. Không hiện tài khoản đã bị khoá hoặc đã có tư cách thành viên đang hoạt động trong lớp."
        }
        footer={
          <>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                if (isSubmitting) return;
                closeDialog();
              }}
              disabled={isSubmitting}
            >
              Huỷ
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={onSubmit}
              disabled={!selected || isSubmitting}
              loading={isSubmitting}
              loadingText="Đang lưu…"
            >
              {submitLabel}
            </Button>
          </>
        }
      >
        {actionState.message && !actionState.ok && (
          <Alert tone="danger" title="Không thực hiện được" className="mb-3">
            {actionState.message}
          </Alert>
        )}
        <FormField label="Tìm theo họ tên" htmlFor="candidate-search">
          <Input
            id="candidate-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nhập tên để tìm nhanh…"
            autoFocus
          />
        </FormField>

        {loadError && (
          <Alert tone="danger" title="Không tải được danh sách" className="mt-3">
            {loadError}
          </Alert>
        )}

        <div className="mt-3">
          {loading && (
            <div className="flex flex-col gap-2">
              <LoadingSkeleton className="h-10" />
              <LoadingSkeleton className="h-10" />
              <LoadingSkeleton className="h-10" />
            </div>
          )}
          {!loading && items.length === 0 && !loadError && (
            <p className="text-[14px] text-[color:var(--color-text-muted)]">
              {search.trim().length > 0
                ? "Không tìm thấy tài khoản phù hợp."
                : role === "teacher"
                  ? "Chưa có giáo viên khả dụng để phân công vào lớp này."
                  : "Chưa có học viên khả dụng để thêm vào lớp này."}
            </p>
          )}
          {!loading && items.length > 0 && (
            <ul
              role="radiogroup"
              aria-label={role === "teacher" ? "Danh sách giáo viên" : "Danh sách học viên"}
              className="flex flex-col gap-1 max-h-72 overflow-y-auto"
            >
              {items.map((item) => {
                const isSelected = selected?.id === item.id;
                return (
                  <li key={item.id}>
                    <label
                      className={[
                        "flex items-center gap-3 px-3 py-2 rounded-[8px] border cursor-pointer",
                        "hover:bg-[color:var(--color-bg)]",
                        "focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[color:var(--color-focus-ring)]",
                        isSelected
                          ? "border-[color:var(--color-brand-navy)] bg-[color:var(--color-brand-navy-tint)]"
                          : "border-[color:var(--color-border)]",
                      ].join(" ")}
                    >
                      <input
                        type="radio"
                        name="candidate"
                        value={item.id}
                        checked={isSelected}
                        onChange={() => setSelected(item)}
                        className="h-4 w-4"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium text-[15px]">{item.full_name}</span>
                        <span className="block text-[13px] text-[color:var(--color-text-muted)]">
                          {item.role === "teacher" ? "Giáo viên" : "Học viên"}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {selected && (
          <div className="mt-3 p-3 rounded-[10px] bg-[color:var(--color-bg)] text-[14px]">
            Đang chọn:{" "}
            <span className="font-medium text-[color:var(--color-text-primary)]">
              {selected.full_name}
            </span>
          </div>
        )}
      </Dialog>
    </>
  );
}
