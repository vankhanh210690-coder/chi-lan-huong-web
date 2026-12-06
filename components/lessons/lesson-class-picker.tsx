"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { LoadingSkeleton } from "@/components/ui/loading-skeleton";
import type { LessonClassCandidate } from "@/lib/lessons/candidates";

import { searchLessonClassCandidatesAction } from "@/app/(dashboard)/admin/lessons/picker-actions";

interface LessonClassPickerProps {
  value: LessonClassCandidate | null;
  onChange: (next: LessonClassCandidate | null) => void;
  disabled?: boolean;
  /** Khi true, nút mở picker và nút xoá cùng bị vô hiệu hoá (dùng khi form đang submit). */
  busy?: boolean;
  /** `aria-describedby` của input trigger — gắn với hint/error của FormField parent. */
  describedById?: string;
  /** Có đang invalid (viền đỏ nút) hay không — map từ fieldError server. */
  invalid?: boolean;
  /**
   * Id gán cho nút trigger "Chọn lớp…". FormField parent dùng id này cho
   * `<label htmlFor={triggerId}>` để click vào label focus/click đúng
   * trigger button (thay vì focus một `<div>` không focusable). Nếu omit,
   * nút không có id — label chỉ liên kết bằng text proximity.
   */
  triggerId?: string;
}

const DEBOUNCE_MS = 250;

/**
 * Dialog picker lớp cho form cấp bài giảng. Thay thế input UUID thủ công.
 *
 * Chỉ hiển thị lớp active mà session role được phép quản lý (admin thấy
 * tất cả; teacher chỉ class mình teach — RLS lọc tại DB).
 *
 * Pattern giống `app/(dashboard)/admin/classes/_components/candidate-picker`
 * (dialog + search + debounce + race-safe + a11y) nhưng dùng
 * `searchLessonClassCandidatesAction` thay vì class membership candidates.
 */
export function LessonClassPicker({
  value,
  onChange,
  disabled = false,
  busy = false,
  describedById,
  invalid = false,
  triggerId,
}: LessonClassPickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<LessonClassCandidate[]>([]);
  const [selected, setSelected] = useState<LessonClassCandidate | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Id duy nhất per picker instance — tránh trùng khi 2 picker cùng render
  // trên 1 trang (ví dụ form class + form student mở cùng lúc trong UI
  // tương lai, hoặc dialog của picker này không chèn vào DOM của picker
  // kia nhưng id vẫn phải không trùng để assistive tech lọc đúng).
  const searchInputId = useId();
  const radioGroupName = useId();

  const seqRef = useRef(0);
  const abortedRef = useRef(false);

  const doSearch = useCallback(async (q: string) => {
    const mySeq = ++seqRef.current;
    setLoading(true);
    setLoadError(null);
    try {
      const result = await searchLessonClassCandidatesAction({ search: q });
      if (abortedRef.current || mySeq !== seqRef.current) return;
      if (!result.ok) {
        setLoadError(result.message);
        setItems([]);
        return;
      }
      setItems(result.items);
    } catch {
      if (abortedRef.current || mySeq !== seqRef.current) return;
      setLoadError("Không tải được danh sách lớp. Vui lòng thử lại.");
      setItems([]);
    } finally {
      if (!abortedRef.current && mySeq === seqRef.current) setLoading(false);
    }
  }, []);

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
          {value ? "Đổi lớp…" : "Chọn lớp…"}
        </Button>
        {value && (
          <Button
            type="button"
            variant="ghost"
            onClick={clearSelection}
            disabled={disabled || busy}
            aria-label="Bỏ chọn lớp đã chọn"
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
          <span className="font-semibold">
            {value.code} · {value.name}
          </span>
        </div>
      )}

      <Dialog
        open={open}
        onClose={closeDialog}
        title="Chọn lớp để cấp bài giảng"
        description="Gõ mã lớp hoặc tên lớp để lọc. Chỉ hiện lớp đang hoạt động trong phạm vi em được quản lý."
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
        <FormField label="Tìm lớp" htmlFor={searchInputId}>
          <Input
            id={searchInputId}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nhập mã lớp hoặc tên lớp…"
            autoFocus
            autoComplete="off"
            maxLength={100}
          />
        </FormField>

        {loadError && (
          <Alert tone="danger" title="Không tải được danh sách lớp" className="mt-3">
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
            <div className="flex flex-col gap-2" aria-label="Đang tải danh sách lớp">
              <LoadingSkeleton className="h-10" />
              <LoadingSkeleton className="h-10" />
              <LoadingSkeleton className="h-10" />
            </div>
          )}
          {!loading && items.length === 0 && !loadError && (
            <p className="py-2 text-center text-[14px] text-[color:var(--a-text-on-cream-muted)]">
              {search.trim().length > 0
                ? "Không tìm thấy lớp phù hợp."
                : "Chưa có lớp hoạt động trong phạm vi em được quản lý."}
            </p>
          )}
          {!loading && items.length > 0 && (
            <ul
              role="radiogroup"
              aria-label="Danh sách lớp"
              className="flex max-h-72 flex-col gap-1 overflow-y-auto"
            >
              {items.map((item) => {
                const isSelected = selected?.id === item.id;
                return (
                  <li key={item.id}>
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
                        value={item.id}
                        checked={isSelected}
                        onChange={() => setSelected(item)}
                        className="a-check h-[18px]! w-[18px]!"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold">{item.code}</span>
                        <span className="block text-[13px] text-[color:var(--a-text-on-cream-muted)]">
                          {item.name}
                        </span>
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
