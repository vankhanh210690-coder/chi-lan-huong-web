"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";

interface FilterBarProps {
  defaultStatus: "all" | "active" | "archived";
  defaultSearch: string;
}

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
      // Reset page về 1 khi thay đổi filter
      params.delete("page");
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
    <div className="mt-2 flex flex-col sm:flex-row gap-2">
      <div className="flex-1">
        <label htmlFor="filter-search" className="sr-only">
          Tìm kiếm theo tên hoặc mã lớp
        </label>
        <Input
          id="filter-search"
          type="search"
          inputMode="search"
          placeholder="Tìm theo tên hoặc mã lớp…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="sm:w-56">
        <label htmlFor="filter-status" className="sr-only">
          Lọc theo trạng thái
        </label>
        <Select
          id="filter-status"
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
        </Select>
      </div>
      {(status !== "all" || search.length > 0) && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setStatus("all");
            setSearch("");
            applyToUrl({ status: "all", search: "" });
          }}
          loading={isPending}
          loadingText="Đang xoá lọc…"
        >
          Xoá lọc
        </Button>
      )}
    </div>
  );
}
