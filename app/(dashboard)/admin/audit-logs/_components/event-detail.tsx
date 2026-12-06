/**
 * Nội dung "Chi tiết sự kiện" — dùng cho panel bên phải (desktop) và phần
 * mở rộng của timeline (mobile). Server-safe.
 */
import type { ReactNode } from "react";

import { AdminIcon, type AdminIconName } from "@/components/shell/admin-icons";
import { labelRole } from "@/lib/audit-logs/labels";
import type { AuditLogItem } from "@/lib/audit-logs/types";
import {
  changesOf,
  formatDateTime,
  metaEntries,
  objectLabel,
  reasonOf,
  type MetaEntry,
} from "./format";

export function actorDisplay(item: AuditLogItem): string {
  return item.actor_name ?? "Hệ thống / tài khoản đã xoá";
}

/** Danh sách thông tin chính có icon (Người thực hiện, Thời gian, …). */
export function EventFacts({ item }: { item: AuditLogItem }) {
  const reason = reasonOf(item);
  return (
    <dl className="m-0 flex flex-col gap-4">
      <Fact icon="user" label="Người thực hiện">
        {actorDisplay(item)}
        {item.actor_role && (
          <span className="ml-2 align-middle text-[13px] font-semibold text-[color:var(--a-text-on-cream-muted)]">
            ({labelRole(item.actor_role)})
          </span>
        )}
      </Fact>
      <Fact icon="calendar" label="Thời gian">
        <span className="tabular-nums">{formatDateTime(item.created_at)}</span>
      </Fact>
      <Fact icon="layers" label="Đối tượng">
        {objectLabel(item)}
      </Fact>
      <Fact icon="file-text" label="Lý do">
        {reason ?? (
          <span className="font-normal text-[color:var(--a-text-on-cream-muted)]">
            Không ghi lý do
          </span>
        )}
      </Fact>
    </dl>
  );
}

function Fact({
  icon,
  label,
  children,
}: {
  icon: AdminIconName;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-4">
      <span className="mt-0.5 text-[color:var(--a-text-on-cream)]">
        <AdminIcon name={icon} size={24} strokeWidth={1.6} />
      </span>
      <div className="min-w-0">
        <dt className="text-[14px] text-[color:var(--a-text-on-cream-muted)]">{label}</dt>
        <dd className="m-0 break-words text-[16px] font-semibold">{children}</dd>
      </div>
    </div>
  );
}

/** "Thay đổi dữ liệu": hộp Trước → Sau nếu meta có ghi, kèm dữ liệu khác. */
export function EventChanges({ item, compact = false }: { item: AuditLogItem; compact?: boolean }) {
  const changes = changesOf(item);
  const extra = metaEntries(item);

  return (
    <div className="flex flex-col gap-3">
      {changes ? (
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-3">
          <ChangeBox tone="before" title="Trước" rows={changes.before} compact={compact} />
          <span className="text-[color:var(--a-text-on-cream)]" aria-label="chuyển thành">
            <AdminIcon name="arrow-right" size={22} />
          </span>
          <ChangeBox tone="after" title="Sau" rows={changes.after} compact={compact} />
        </div>
      ) : (
        <p className="m-0 text-[14px] text-[color:var(--a-text-on-cream-muted)]">
          Sự kiện này không ghi nhận dữ liệu trước / sau.
        </p>
      )}

      {extra.length > 0 && (
        <div>
          <div className="mb-1 text-[13px] font-semibold">Dữ liệu kèm theo</div>
          <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px]">
            {extra.map((e) => (
              <div key={e.key} className="contents">
                <dt className="text-[color:var(--a-text-on-cream-muted)]">{e.label}</dt>
                <dd className="m-0 break-words text-[12px]">{e.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}

function ChangeBox({
  tone,
  title,
  rows,
  compact,
}: {
  tone: "before" | "after";
  title: string;
  rows: MetaEntry[];
  compact: boolean;
}) {
  const head =
    tone === "before"
      ? "bg-[color:var(--a-muted-bg)] text-[color:var(--a-text-on-cream)]"
      : "bg-[color:var(--a-lav-200)] text-[color:var(--a-plum-700)]";
  return (
    <div className="min-w-0 overflow-hidden rounded-[10px] border border-[color:var(--a-border-lav)] bg-white">
      <div className={`px-3 py-1.5 text-[14px] font-semibold ${head}`}>{title}</div>
      <div className={compact ? "px-3 py-2 text-[13px]" : "px-3 py-3 text-[14px]"}>
        {rows.length === 0 ? (
          <span className="text-[color:var(--a-text-on-cream-muted)]">Không ghi nhận</span>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {rows.map((r) => (
              <li key={r.key} className="break-words">
                {r.label !== "Giá trị" && (
                  <span className="text-[color:var(--a-text-on-cream-muted)]">{r.label}: </span>
                )}
                <span
                  className={
                    tone === "after"
                      ? "a-pill a-pill--ok !whitespace-normal"
                      : "a-pill a-pill--muted !whitespace-normal"
                  }
                >
                  {r.value}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
