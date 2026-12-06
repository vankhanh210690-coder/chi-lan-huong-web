"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { LoadingSkeleton } from "@/components/ui/loading-skeleton";
import type { LessonStudentCandidate } from "@/lib/lessons/candidates";

import { searchLessonStudentCandidatesAction } from "@/app/(dashboard)/admin/lessons/picker-actions";

interface LessonStudentPickerProps {
  value: LessonStudentCandidate | null;
  onChange: (next: LessonStudentCandidate | null) => void;
  disabled?: boolean;
  busy?: boolean;
  describedById?: string;
  invalid?: boolean;
  /**
   * Nếu cung cấp, picker giới hạn kết quả trong class này (dùng khi UI cho
   * phép lọc trước — chưa dùng ở form Lesson vòng này, nhưng chuẩn bị để
   * mở rộng không phải viết lại component).
   */
  classId?: string | null;
  /**
   * Id gán cho nút trigger "Chọn học viên…". FormField parent dùng id này
   * cho `<label htmlFor={triggerId}>` để click vào label focus/click
   * đúng trigger button (thay vì focus một `<div>` không focusable).
   */
  triggerId?: string;
}

const DEBOUNCE_MS = 250;

/**
 * Dialog picker học viên cho form cấp bài giảng cá nhân (LUP).
 *
 * Dùng RPC `search_lesson_student_candidates` qua
 * `searchLessonStudentCandidatesAction`:
 *  - admin: thấy mọi student active (kể cả chưa thuộc lớp — orphan).
 *  - teacher: chỉ student thuộc ≥ 1 class active mình teach active.
 *
 * Response chỉ chứa 4 cột an toàn: `student_id, display_name, class_ids,
 * class_codes`. KHÔNG email/phone/role.
 */
export function LessonStudentPicker({
  value,
  onChange,
  disabled = false,
  busy = false,
  describedById,
  invalid = false,
  classId = null,
  triggerId,
}: LessonStudentPickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<LessonStudentCandidate[]>([]);
  const [selected, setSelected] = useState<LessonStudentCandidate | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Id duy nhất per picker instance — tránh trùng khi 2 picker cùng render.
  const searchInputId = useId();
  const radioGroupName = useId();

  const seqRef = useRef(0);
  const abortedRef = useRef(false);

  const doSearch = useCallback(
    async (q: string) => {
      const mySeq = ++seqRef.current;
      setLoading(true);
      setLoadError(null);
      try {
        const result = await searchLessonStudentCandidatesAction({
          search: q,
          classId,
        });
        if (abortedRef.current || mySeq !== seqRef.current) return;
        if (!result.ok) {
          setLoadError(result.message);
          setItems([]);
          return;
        }
        setItems(result.items);
      } catch {
        if (abortedRef.current || mySeq !== seqRef.current) return;
        setLoadError("Không tải được danh sách học viên. Vui lòng thử lại.");
        setItems([]);
      } finally {
        if (!abortedRef.current && mySeq === seqRef.current) setLoading(false);
      }
    },
    [classId],
  );

  useEffect(() => {
    if (!open) return;
    abortedRef.current = false;
    const t = setTimeout(() => void doSearch(search), search.length === 0 ? 0 : DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [search, open, doSearch]);

  const openDialog = () => {
    setSelected(value);
    setSearch("");
    setItems([]);
    setLoadError(null);
    setOpen(true);
  };

  const closeDialog = () => {
    abortedRef.current = true;
    seqRef.current++;
    setOpen(false);
  };

  const confirm = () => {
    onChange(selected);
    closeDialog();
  };

  const clearSelection = () => {
    onChange(null);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-start gap-2">
        <Button
          type="button"
          id={triggerId}
          variant="secondary"
          onClick={openDialog}
          disabled={disabled || busy}
          aria-haspopup="dialog"
          aria-describedby={describedById}
          aria-invalid={invalid || undefined}
          className={invalid ? "border-[color:var(--a-danger,var(--color-danger))]" : undefined}
        >
          {value ? "Đổi học viên…" : "Chọn học viên…"}
        </Button>
        {value && (
          <Button
            type="button"
            variant="ghost"
            onClick={clearSelection}
            disabled={disabled || busy}
            aria-label="Bỏ chọn học viên đã chọn"
          >
            Bỏ chọn
          </Button>
        )}
      </div>

      {value && (
        <div
          className="rounded-[10px] border border-[color:var(--a-lav-300)] bg-[color:var(--a-lav-50)] px-3 py-2 text-[14px] text-[color:var(--a-text-on-cream)]"
          aria-live="polite"
        >
          <span className="text-[color:var(--a-text-on-cream-muted)]">Đã chọn:</span>{" "}
          <span className="font-semibold">{value.display_name}</span>
          {value.class_codes.length > 0 && (
            <span className="ml-2 text-[13px] text-[color:var(--a-text-on-cream-muted)]">
              ({value.class_codes.join(", ")})
            </span>
          )}
          {value.class_codes.length === 0 && (
            <span className="ml-2 text-[13px] italic text-[color:var(--a-text-on-cream-muted)]">
              (chưa thuộc lớp nào)
            </span>
          )}
        </div>
      )}

      <Dialog
        open={open}
        onClose={closeDialog}
        title="Chọn học viên để cấp bài giảng"
        description="Gõ tên để lọc. Chỉ hiện học viên đang hoạt động trong phạm vi em được quản lý. Giáo viên chỉ thấy học viên thuộc lớp mình đang dạy."
        footer={
          <>
            <Button type="button" variant="ghost" onClick={closeDialog}>
              Huỷ
            </Button>
            <Button type="button" variant="primary" onClick={confirm} disabled={!selected}>
              Xác nhận chọn
            </Button>
          </>
        }
      >
        <FormField label="Tìm học viên" htmlFor={searchInputId}>
          <Input
            id={searchInputId}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nhập tên học viên…"
            autoFocus
            autoComplete="off"
            maxLength={100}
          />
        </FormField>

        {loadError && (
          <Alert tone="danger" title="Không tải được danh sách học viên" className="mt-3">
            <p>{loadError}</p>
            <Button
              type="button"
              variant="ghost"
              onClick={() => void doSearch(search)}
              className="mt-2"
            >
              Thử lại
            </Button>
          </Alert>
        )}

        <div className="mt-3">
          {loading && (
            <div className="flex flex-col gap-2" aria-label="Đang tải danh sách học viên">
              <LoadingSkeleton className="h-10" />
              <LoadingSkeleton className="h-10" />
              <LoadingSkeleton className="h-10" />
            </div>
          )}
          {!loading && items.length === 0 && !loadError && (
            <p className="py-2 text-center text-[14px] text-[color:var(--a-text-on-cream-muted)]">
              {search.trim().length > 0
                ? "Không tìm thấy học viên phù hợp."
                : "Chưa có học viên hoạt động trong phạm vi em được quản lý."}
            </p>
          )}
          {!loading && items.length > 0 && (
            <ul
              role="radiogroup"
              aria-label="Danh sách học viên"
              className="flex max-h-72 flex-col gap-1 overflow-y-auto"
            >
              {items.map((item) => {
                const isSelected = selected?.student_id === item.student_id;
                return (
                  <li key={item.student_id}>
                    <label
                      className={[
                        "flex min-h-[52px] cursor-pointer items-center gap-3 rounded-[10px] border px-3 py-2",
                        "focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[color:var(--a-plum-400)]",
                        isSelected
                          ? "border-[color:var(--a-lav-300)] bg-[color:var(--a-lav-100)]"
                          : "border-[color:var(--a-border-lav)] bg-white hover:bg-[color:var(--a-lav-50)]",
                      ].join(" ")}
                    >
                      <input
                        type="radio"
                        name={radioGroupName}
                        value={item.student_id}
                        checked={isSelected}
                        onChange={() => setSelected(item)}
                        className="a-check h-[18px]! w-[18px]!"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold">{item.display_name}</span>
                        {item.class_codes.length > 0 ? (
                          <span className="block text-[13px] text-[color:var(--a-text-on-cream-muted)]">
                            Lớp: {item.class_codes.join(", ")}
                          </span>
                        ) : (
                          <span className="block text-[13px] italic text-[color:var(--a-text-on-cream-muted)]">
                            Chưa thuộc lớp nào
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Dialog>
    </div>
  );
}
