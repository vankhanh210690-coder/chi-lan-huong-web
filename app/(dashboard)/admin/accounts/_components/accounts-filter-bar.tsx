"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AdminIcon } from "@/components/shell/admin-icons";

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
      params.delete("selected");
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
    <div className="flex flex-col gap-2.5" aria-busy={isPending}>
      <div className="grid gap-2.5 lg:grid-cols-[minmax(0,1fr)_minmax(150px,190px)_minmax(160px,210px)]">
        <label className="a-search" htmlFor="acc-search">
          <span className="sr-only">Tìm theo tên hoặc email</span>
          <AdminIcon name="search" size={20} />
          <input
            id="acc-search"
            type="search"
            inputMode="search"
            className="a-field"
            placeholder="Tìm theo tên hoặc email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <div>
          <label htmlFor="acc-role" className="sr-only">
            Vai trò
          </label>
          <select
            id="acc-role"
            className="a-field"
            value={role}
            onChange={(e) => {
              const next = e.target.value as Props["defaultRole"];
              setRole(next);
              applyToUrl({ role: next });
            }}
          >
            <option value="all">Vai trò: Tất cả</option>
            <option value="student">Vai trò: Học viên</option>
            <option value="teacher">Vai trò: Giáo viên</option>
            <option value="admin">Vai trò: Quản trị</option>
          </select>
        </div>
        <div>
          <label htmlFor="acc-status" className="sr-only">
            Trạng thái
          </label>
          <select
            id="acc-status"
            className="a-field"
            value={status}
            onChange={(e) => {
              const next = e.target.value as Props["defaultStatus"];
              setStatus(next);
              applyToUrl({ status: next });
            }}
          >
            <option value="all">Trạng thái: Tất cả</option>
            <option value="active">Trạng thái: Hoạt động</option>
            <option value="inactive">Trạng thái: Đã khóa</option>
          </select>
        </div>
      </div>
      {(hasFilter || isPending) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <span className="a-muted" aria-live="polite">
            {isPending
              ? "Đang lọc…"
              : search.length > 0 && !search.includes("@")
                ? "Tìm theo họ tên · nhập “@” để tìm theo email."
                : ""}
          </span>
          {hasFilter && (
            <button
              type="button"
              className="a-btn a-btn--ghost a-btn--sm"
              onClick={() => {
                setRole("all");
                setStatus("all");
                setSearch("");
                applyToUrl({ role: "all", status: "all", search: "" });
              }}
            >
              <AdminIcon name="x" size={16} />
              Xóa lọc
            </button>
          )}
        </div>
      )}
    </div>
  );
}
