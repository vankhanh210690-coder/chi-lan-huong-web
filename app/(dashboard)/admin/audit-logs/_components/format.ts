/**
 * Định dạng một bản ghi nhật ký cho UI (bảng, timeline, panel chi tiết).
 * Thuần — không truy vấn, không bịa dữ liệu: chỉ đọc từ `meta` thật.
 */
import { labelMetaKey, labelRole, labelTarget } from "@/lib/audit-logs/labels";
import type { AuditLogItem } from "@/lib/audit-logs/types";

const TZ = "Asia/Ho_Chi_Minh";

/** { date: "15/01/2025", time: "14:32" } theo giờ Việt Nam. */
export function splitDateTime(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: TZ,
  }).formatToParts(d);
  const get = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    date: `${get("day")}/${get("month")}/${get("year")}`,
    time: `${get("hour")}:${get("minute")}`,
  };
}

export function formatDateTime(iso: string): string {
  const { date, time } = splitDateTime(iso);
  return `${date} ${time}`;
}

/** Ngày hôm nay (YYYY-MM-DD) theo giờ Việt Nam. */
export function todayVN(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

function str(v: unknown, max = 120): string {
  let s: string;
  if (v === null || v === undefined) s = "—";
  else if (Array.isArray(v))
    s = v.map((x) => (typeof x === "object" ? JSON.stringify(x) : String(x))).join(", ");
  else if (typeof v === "object") s = JSON.stringify(v);
  else s = String(v);
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

function shortId(id: string): string {
  return id.length > 8 ? `${id.slice(0, 8)}…` : id;
}

/** "Lớp: LIFE-01" — ưu tiên mã/tên trong meta, sau đó id rút gọn. */
export function objectLabel(item: AuditLogItem): string {
  if (!item.target_type) return "—";
  const m = item.meta ?? {};
  const name = [m.code, m.name, m.slug, m.key, m.student_code].find(
    (v): v is string => typeof v === "string" && v.length > 0,
  );
  const ref = name ?? (item.target_id ? shortId(item.target_id) : null);
  return ref ? `${labelTarget(item.target_type)}: ${ref}` : labelTarget(item.target_type);
}

export function reasonOf(item: AuditLogItem): string | null {
  const m = item.meta ?? {};
  for (const k of ["reason", "note", "ly_do"]) {
    const v = m[k];
    if (typeof v === "string" && v.trim().length > 0) return v.trim();
  }
  return null;
}

export interface MetaEntry {
  key: string;
  label: string;
  value: string;
}

/** Các cặp khoá/giá trị trong meta (trừ lý do & before/after đã hiển thị riêng). */
export function metaEntries(
  item: AuditLogItem,
  opts: { max?: number; skipIds?: boolean } = {},
): MetaEntry[] {
  const m = item.meta ?? {};
  const skip = new Set(["reason", "note", "ly_do", "before", "after"]);
  return Object.keys(m)
    .filter((k) => !skip.has(k) && !/^(old|new|prev)_/.test(k))
    .filter((k) => !(opts.skipIds && /(^|_)id$/.test(k)))
    .slice(0, opts.max ?? 50)
    .map((k) => ({ key: k, label: labelMetaKey(k), value: valueFor(k, m[k]) }));
}

const ROLE_KEYS = new Set(["role", "membership_role"]);

function valueFor(key: string, v: unknown): string {
  if (ROLE_KEYS.has(key) && typeof v === "string") return labelRole(v);
  return str(v);
}

/** Tóm tắt một dòng cho cột "Chi tiết". */
export function summaryOf(item: AuditLogItem): string {
  const parts: string[] = [];
  const reason = reasonOf(item);
  if (reason) parts.push(reason);
  const changes = changesOf(item);
  if (changes) {
    for (const row of changes.after) parts.push(`${row.label} → ${row.value}`);
  }
  for (const e of metaEntries(item, { max: 3, skipIds: true }))
    parts.push(`${e.label}: ${e.value}`);
  const s = parts.join(" · ");
  return s.length > 160 ? s.slice(0, 159) + "…" : s;
}

export interface ChangeSet {
  before: MetaEntry[];
  after: MetaEntry[];
}

/**
 * Trích "Trước → Sau" từ meta nếu sự kiện có ghi:
 *  - `before` / `after` (object hoặc giá trị đơn);
 *  - cặp khoá `old_*` / `prev_*` ↔ `new_*`.
 * Không có → null (UI ghi rõ "không ghi nhận").
 */
export function changesOf(item: AuditLogItem): ChangeSet | null {
  const m = item.meta ?? {};
  const before: MetaEntry[] = [];
  const after: MetaEntry[] = [];

  const pushSide = (side: MetaEntry[], v: unknown, fallbackLabel: string) => {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        side.push({ key: k, label: labelMetaKey(k), value: str(val) });
      }
    } else if (v !== undefined) {
      side.push({ key: fallbackLabel, label: fallbackLabel, value: str(v) });
    }
  };
  if ("before" in m) pushSide(before, m.before, "Giá trị");
  if ("after" in m) pushSide(after, m.after, "Giá trị");

  for (const [k, v] of Object.entries(m)) {
    const mo = /^(old|prev)_(.+)$/.exec(k);
    if (mo) before.push({ key: mo[2], label: labelMetaKey(mo[2]), value: str(v) });
    const mn = /^new_(.+)$/.exec(k);
    if (mn) after.push({ key: mn[1], label: labelMetaKey(mn[1]), value: str(v) });
  }

  if (before.length === 0 && after.length === 0) return null;
  return { before, after };
}
