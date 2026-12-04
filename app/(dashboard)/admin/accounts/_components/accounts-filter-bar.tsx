"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";

interface Props {
  defaultRole: "all" | "student" | "teacher" | "admin";
  defaultStatus: "all" | "active" | "inactive";
  defaultSearch: string;
}

export function AccountsFilterBar({ defaultRole, defaultStatus, defaultSearch }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [role, setRole] = useState(defaultRole);
  const [status, setStatus] = useState(defaultStatus);
  const [search, setSearch] = useState(defaultSearch);
  const [isPending, startTransition] = useTransition();

  const applyToUrl = useCallback(
    (next: { role?: string; status?: string; search?: string }) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next.role !== undefined) {
        if (next.role === "all") params.delete("role");
        else params.set("role", next.role);
      }
      if (next.status !== undefined) {
        if (next.status === "all") params.delete("status");
        else params.set("status", next.status);
      }
      if (next.search !== undefined) {
        if (next.search.length === 0) params.delete("search");
        else params.set("search", next.search);
      }
      params.delete("page");
      startTransition(() => {
        router.push(`/admin/accounts${params.toString() ? `?${params.toString()}` : ""}`);
      });
    },
    [router, searchParams],
  );

  useEffect(() => {
    if (search === defaultSearch) return;
    const t = setTimeout(() => applyToUrl({ search }), 300);
    return () => clearTimeout(t);
  }, [search, defaultSearch, applyToUrl]);

  const hasFilter = role !== "all" || status !== "all" || search.length > 0;

  return (
    <div className="mt-2 flex flex-col sm:flex-row gap-2">
      <div className="flex-1">
        <label htmlFor="acc-search" className="sr-only">
          Tìm theo tên hoặc email
        </label>
        <Input
          id="acc-search"
          type="search"
          inputMode="search"
          placeholder="Tìm theo tên hoặc email…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="sm:w-44">
        <label htmlFor="acc-role" className="sr-only">
          Vai trò
        </label>
        <Select
          id="acc-role"
          value={role}
          onChange={(e) => {
            const next = e.target.value as Props["defaultRole"];
            setRole(next);
            applyToUrl({ role: next });
          }}
        >
          <option value="all">Tất cả vai trò</option>
          <option value="student">Học viên</option>
          <option value="teacher">Giáo viên</option>
          <option value="admin">Quản trị</option>
        </Select>
      </div>
      <div className="sm:w-44">
        <label htmlFor="acc-status" className="sr-only">
          Trạng thái
        </label>
        <Select
          id="acc-status"
          value={status}
          onChange={(e) => {
            const next = e.target.value as Props["defaultStatus"];
            setStatus(next);
            applyToUrl({ status: next });
          }}
        >
          <option value="all">Tất cả trạng thái</option>
          <option value="active">Đang hoạt động</option>
          <option value="inactive">Đã khoá</option>
        </Select>
      </div>
      {hasFilter && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setRole("all");
            setStatus("all");
            setSearch("");
            applyToUrl({ role: "all", status: "all", search: "" });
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
