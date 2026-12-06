"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { AdminIcon } from "@/components/shell/admin-icons";

interface FilterBarProps {
  defaultStatus: "all" | "active" | "archived";
  defaultSearch: string;
}

/**
 * Thanh lọc danh sách lớp (skin admin V3): ô tìm trắng có kính lúp + select
 * trạng thái, đặt trực tiếp trên nền tím. Trạng thái lọc lưu ở URL.
 */
export function ClassesFilterBar({ defaultStatus, defaultSearch }: FilterBarProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [status, setStatus] = useState(defaultStatus);
  const [search, setSearch] = useState(defaultSearch);
  const [isPending, startTransition] = useTransition();

  const applyToUrl = useCallback(
    (next: { status?: string; search?: string; page?: string }) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next.status !== undefined) {
        if (next.status === "all") params.delete("status");
        else params.set("status", next.status);
      }
      if (next.search !== undefined) {
        if (next.search.length === 0) params.delete("search");
        else params.set("search", next.search);
      }
      // Reset page về 1 khi thay đổi filter; lớp đang chọn có thể không còn
      // trong kết quả → bỏ để trang tự chọn lớp đầu tiên.
      params.delete("page");
      params.delete("selected");
      params.delete("tab");
      startTransition(() => {
        router.push(`/admin/classes${params.toString() ? `?${params.toString()}` : ""}`);
      });
    },
    [router, searchParams],
  );

  // Debounce search 300ms
  useEffect(() => {
    if (search === defaultSearch) return;
    const t = setTimeout(() => applyToUrl({ search }), 300);
    return () => clearTimeout(t);
  }, [search, defaultSearch, applyToUrl]);

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center" aria-busy={isPending}>
      <label className="a-search lg:w-[360px]">
        <span className="sr-only">Tìm kiếm theo tên hoặc mã lớp</span>
        <AdminIcon name="search" size={20} />
        <input
          id="filter-search"
          type="search"
          inputMode="search"
          className="a-field"
          placeholder="Tìm theo tên hoặc mã lớp"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <div className="lg:w-[210px]">
        <label htmlFor="filter-status" className="sr-only">
          Lọc theo trạng thái
        </label>
        <select
          id="filter-status"
          className="a-field"
          value={status}
          onChange={(e) => {
            const next = e.target.value as FilterBarProps["defaultStatus"];
            setStatus(next);
            applyToUrl({ status: next });
          }}
        >
          <option value="all">Tất cả trạng thái</option>
          <option value="active">Đang hoạt động</option>
          <option value="archived">Đã lưu trữ</option>
        </select>
      </div>
      {(status !== "all" || search.length > 0) && (
        <button
          type="button"
          className="a-btn a-btn--on-plum"
          disabled={isPending}
          onClick={() => {
            setStatus("all");
            setSearch("");
            applyToUrl({ status: "all", search: "" });
          }}
        >
          <AdminIcon name="x" size={18} />
          <span>{isPending ? "Đang xoá lọc…" : "Xoá lọc"}</span>
        </button>
      )}
    </div>
  );
}
