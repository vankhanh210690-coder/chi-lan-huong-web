/**
 * Thành phần giao diện dùng chung cho các trang admin (skin V3).
 * Server-safe: không dùng hook, có thể import từ server component.
 */

import type { ReactNode } from "react";
import Link from "next/link";

import { AdminIcon, type AdminIconName } from "@/components/shell/admin-icons";

/* ---------------------------------------------------------------- Status */

export type StatusTone = "ok" | "warn" | "danger" | "muted" | "lav" | "gold";

export function StatusPill({
  tone,
  children,
  dot = true,
}: {
  tone: StatusTone;
  children: ReactNode;
  dot?: boolean;
}) {
  const toneClass = tone === "lav" ? "" : `a-pill--${tone}`;
  return <span className={`a-pill ${toneClass} ${dot ? "a-pill--dot" : ""}`}>{children}</span>;
}

/* ---------------------------------------------------------------- Panel head */

/** Tiêu đề panel có icon + vạch vàng dưới (Cảnh báo vận hành…). */
export function PanelHead({ icon, children }: { icon: AdminIconName; children: ReactNode }) {
  return (
    <h2 className="a-panel__head">
      <AdminIcon name={icon} size={30} strokeWidth={1.6} />
      <span>{children}</span>
    </h2>
  );
}

/* ---------------------------------------------------------------- Empty state */

export type IllustrationName = "shield" | "inbox" | "chart" | "clipboard" | "book";

export function EmptyState({
  illustration,
  title,
  description,
  compact = false,
}: {
  illustration?: IllustrationName;
  title: ReactNode;
  description?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className="a-empty">
      {illustration && <Illustration name={illustration} size={compact ? 96 : 190} />}
      <div className="a-empty__title">{title}</div>
      {description && <div className="a-empty__desc">{description}</div>}
    </div>
  );
}

/** Minh hoạ nét lavender kèm cành nguyệt quế (theo mockup Tổng quan). */
export function Illustration({ name, size = 180 }: { name: IllustrationName; size?: number }) {
  const h = Math.round(size * 0.66);
  return (
    <svg
      viewBox="0 0 240 160"
      width={size}
      height={h}
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <ellipse cx="120" cy="146" rx="62" ry="8" fill="#ebdff4" />
      <Laurel side="left" />
      <Laurel side="right" />
      {name === "shield" && (
        <g stroke="#5d2487" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
          <path d="M120 22 82 37v28c0 25 16 45 38 52 22-7 38-27 38-52V37l-38-15z" fill="#f1e6f8" />
          <path d="m103 70 12 12 23-25" />
        </g>
      )}
      {name === "inbox" && (
        <g stroke="#5d2487" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
          <path d="M92 40h56v40H92z" fill="#ffffff" />
          <path d="M102 54h36M102 66h26" strokeWidth="4" />
          <path d="M78 74 88 50h64l10 24v46H78V74z" fill="#ece0f5" />
          <path d="M78 84h26l6 12h20l6-12h26" />
          <path d="M160 28l8-10M170 40l12-4M152 22l2-12" strokeWidth="4" />
        </g>
      )}
      {name === "chart" && (
        <g stroke="#5d2487" strokeWidth="6" strokeLinecap="round">
          <path d="M100 112V84M120 112V60M140 112V74" />
        </g>
      )}
      {name === "clipboard" && (
        <g stroke="#5d2487" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
          <rect x="94" y="34" width="52" height="76" rx="6" fill="#f1e6f8" />
          <path d="M108 34v-8h24v8M106 58h28M106 72h28M106 86h18" />
        </g>
      )}
      {name === "book" && (
        <g stroke="#5d2487" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
          <path d="M80 48c13-6 26-6 40 3v60c-14-9-27-9-40-3V48z" fill="#f1e6f8" />
          <path d="M160 48c-13-6-26-6-40 3v60c14-9 27-9 40-3V48z" fill="#f1e6f8" />
        </g>
      )}
    </svg>
  );
}

function Laurel({ side }: { side: "left" | "right" }) {
  const t = side === "left" ? "" : "translate(240 0) scale(-1 1)";
  return (
    <g transform={t} fill="#d7c1ea" stroke="none">
      <path d="M70 132c-14-14-22-32-20-54" stroke="#cdb4e3" strokeWidth="3" fill="none" />
      <ellipse cx="52" cy="84" rx="5" ry="11" transform="rotate(-20 52 84)" />
      <ellipse cx="50" cy="100" rx="5" ry="11" transform="rotate(-40 50 100)" />
      <ellipse cx="55" cy="115" rx="5" ry="11" transform="rotate(-60 55 115)" />
      <ellipse cx="64" cy="127" rx="5" ry="10" transform="rotate(-75 64 127)" />
      <ellipse cx="62" cy="90" rx="4" ry="9" transform="rotate(25 62 90)" />
      <ellipse cx="64" cy="106" rx="4" ry="9" transform="rotate(10 64 106)" />
    </g>
  );
}

/* ---------------------------------------------------------------- Quick link */

export function QuickLink({
  href,
  icon,
  label,
}: {
  href: string;
  icon: AdminIconName;
  label: string;
}) {
  return (
    <Link href={href} className="a-quick">
      <AdminIcon name={icon} size={30} strokeWidth={1.6} />
      <span>{label}</span>
      <AdminIcon name="chevron-right" size={20} />
    </Link>
  );
}

/* ---------------------------------------------------------------- Info bars */

export function InfoBar({
  children,
  tone = "plum",
}: {
  children: ReactNode;
  tone?: "plum" | "lav";
}) {
  return (
    <div className={tone === "lav" ? "a-info-bar a-info-bar--lav" : "a-info-bar"} role="note">
      <AdminIcon name="info" size={24} />
      <span>{children}</span>
    </div>
  );
}

/* ---------------------------------------------------------------- KPI card */

/**
 * Thẻ số liệu: ô icon lavender · nhãn · giá trị (hoặc "—" + chú thích khi
 * chưa có dữ liệu) — theo mockup Lượt AI / Báo cáo.
 */
export function KpiCard({
  icon,
  label,
  value,
  note,
}: {
  icon: AdminIconName;
  label: string;
  value?: ReactNode;
  note?: string;
}) {
  const empty = value === undefined || value === null;
  return (
    <div className="a-panel flex items-center gap-5 px-5 py-5">
      <span className="a-tile-icon">
        <AdminIcon name={icon} size={32} strokeWidth={1.5} />
      </span>
      <span className="h-14 w-px bg-[color:var(--a-gold-line)]" aria-hidden="true" />
      <div className="min-w-0">
        <div className="text-[16px] font-bold lg:text-[19px]">{label}</div>
        <div
          className={
            empty
              ? "my-1 text-[22px] font-bold leading-none"
              : "my-1 font-[family-name:var(--font-serif)] text-[28px] font-bold leading-tight tabular-nums"
          }
        >
          {empty ? "—" : value}
        </div>
        {(empty || note) && (
          <div className="text-[14px] text-[color:var(--a-text-on-cream-muted)] lg:text-[16px]">
            {note ?? "Chưa có dữ liệu"}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Field helpers */

export function SearchField({
  name,
  placeholder,
  defaultValue,
  disabled,
  label,
}: {
  name?: string;
  placeholder: string;
  defaultValue?: string;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <label className="a-search">
      <span className="sr-only">{label ?? placeholder}</span>
      <AdminIcon name="search" size={20} />
      <input
        type="search"
        name={name}
        className="a-field"
        placeholder={placeholder}
        defaultValue={defaultValue}
        disabled={disabled}
      />
    </label>
  );
}
