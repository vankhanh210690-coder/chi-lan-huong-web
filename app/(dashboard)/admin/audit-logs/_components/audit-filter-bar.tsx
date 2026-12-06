"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { AdminIcon } from "@/components/shell/admin-icons";
import { labelAction, labelRole } from "@/lib/audit-logs/labels";

/**
 * Bộ lọc nhật ký — ghi thẳng vào URL (`actor`, `role`, `action`, `from`,
 * `to`). Server đọc lại qua `normalizeFilter`.
 *
 *  - Ô tìm kiếm: tên hoặc email người thực hiện (debounce 300ms).
 *  - "Người thực hiện": vai trò (Quản trị / Giáo viên / Học viên / Hệ thống).
 *  - "Khoảng thời gian": mốc nhanh → tự đặt from/to; "Tùy chọn" → 2 ô ngày.
 */

interface Props {
  actions: string[];
  defaultAction: string;
  defaultActor: string;
  defaultRole: string;
  defaultFrom: string;
  defaultTo: string;
  /** YYYY-MM-DD theo giờ Việt Nam — server truyền để tránh lệch hydrate. */
  today: string;
}

type RangePreset = "all" | "today" | "7d" | "30d" | "custom";

const ROLE_OPTIONS = ["admin", "teacher", "student"] as const;

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function detectPreset(from: string, to: string, today: string): RangePreset {
  if (!from && !to) return "all";
  if (to === today && from === today) return "today";
  if (to === today && from === addDays(today, -6)) return "7d";
  if (to === today && from === addDays(today, -29)) return "30d";
  return "custom";
}

export function AuditFilterBar({
  actions,
  defaultAction,
  defaultActor,
  defaultRole,
  defaultFrom,
  defaultTo,
  today,
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [actor, setActor] = useState(defaultActor);
  const [role, setRole] = useState(defaultRole);
  const [action, setAction] = useState(defaultAction);
  const [preset, setPreset] = useState<RangePreset>(() =>
    detectPreset(defaultFrom, defaultTo, today),
  );
  const [isPending, startTransition] = useTransition();

  const applyToUrl = useCallback(
    (next: { actor?: string; role?: string; action?: string; from?: string; to?: string }) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(next)) {
        if (v === undefined) continue;
        if (v.length === 0) params.delete(k);
        else params.set(k, v);
      }
      params.delete("page");
      params.delete("selected");
      startTransition(() => {
        router.push(`/admin/audit-logs${params.toString() ? `?${params.toString()}` : ""}`, {
          scroll: false,
        });
      });
    },
    [router, searchParams],
  );

  useEffect(() => {
    if (actor === defaultActor) return;
    const t = setTimeout(() => applyToUrl({ actor }), 300);
    return () => clearTimeout(t);
  }, [actor, defaultActor, applyToUrl]);

  function onPreset(value: RangePreset) {
    setPreset(value);
    if (value === "all") applyToUrl({ from: "", to: "" });
    else if (value === "today") applyToUrl({ from: today, to: today });
    else if (value === "7d") applyToUrl({ from: addDays(today, -6), to: today });
    else if (value === "30d") applyToUrl({ from: addDays(today, -29), to: today });
    // "custom": chờ người dùng chọn ngày.
  }

  const hasFilter =
    action.length > 0 ||
    actor.length > 0 ||
    role.length > 0 ||
    defaultFrom.length > 0 ||
    defaultTo.length > 0;

  return (
    <div className="flex flex-col gap-4" aria-busy={isPending || undefined}>
      <label className="a-search">
        <span className="sr-only">Tìm theo tên hoặc email người thực hiện</span>
        <AdminIcon name="search" size={20} />
        <input
          id="audit-actor"
          type="search"
          inputMode="search"
          className="a-field"
          placeholder="Tìm theo tên hoặc email…"
          value={actor}
          onChange={(e) => setActor(e.target.value)}
        />
      </label>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <div>
          <label htmlFor="audit-role" className="a-label">
            Người thực hiện
          </label>
          <select
            id="audit-role"
            className="a-field"
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              applyToUrl({ role: e.target.value });
            }}
          >
            <option value="">Tất cả</option>
            {ROLE_OPTIONS.map((r) => (
              <option key={r} value={r}>
                {labelRole(r)}
              </option>
            ))}
            <option value="system">Hệ thống / đã xoá</option>
          </select>
        </div>

        <div>
          <label htmlFor="audit-action" className="a-label">
            Hành động
          </label>
          <select
            id="audit-action"
            className="a-field"
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              applyToUrl({ action: e.target.value });
            }}
          >
            <option value="">Tất cả</option>
            {actions.map((a) => (
              <option key={a} value={a}>
                {labelAction(a)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="audit-range" className="a-label">
            Khoảng thời gian
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[color:var(--a-text-on-cream)]">
              <AdminIcon name="calendar" size={20} />
            </span>
            <select
              id="audit-range"
              className="a-field !pl-11"
              value={preset}
              onChange={(e) => onPreset(e.target.value as RangePreset)}
            >
              <option value="all">Toàn bộ thời gian</option>
              <option value="today">Hôm nay</option>
              <option value="7d">7 ngày qua</option>
              <option value="30d">30 ngày qua</option>
              <option value="custom">Tùy chọn…</option>
            </select>
          </div>
        </div>
      </div>

      {preset === "custom" && (
        <div className="grid grid-cols-2 gap-3 sm:max-w-[420px] sm:gap-4">
          <div>
            <label htmlFor="audit-from" className="a-label">
              Từ ngày
            </label>
            <input
              id="audit-from"
              type="date"
              className="a-field"
              defaultValue={defaultFrom}
              max={today}
              onChange={(e) => applyToUrl({ from: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="audit-to" className="a-label">
              Đến ngày
            </label>
            <input
              id="audit-to"
              type="date"
              className="a-field"
              defaultValue={defaultTo}
              max={today}
              onChange={(e) => applyToUrl({ to: e.target.value })}
            />
          </div>
        </div>
      )}

      {hasFilter && (
        <div>
          <button
            type="button"
            className="a-btn a-btn--ghost a-btn--sm"
            disabled={isPending}
            onClick={() => {
              setActor("");
              setRole("");
              setAction("");
              setPreset("all");
              applyToUrl({ actor: "", role: "", action: "", from: "", to: "" });
            }}
          >
            <AdminIcon name="x" size={16} />
            {isPending ? "Đang xoá lọc…" : "Xoá lọc"}
          </button>
        </div>
      )}
    </div>
  );
}
