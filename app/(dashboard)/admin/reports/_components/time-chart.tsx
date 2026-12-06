/**
 * Khung biểu đồ theo thời gian — thuần CSS, không dùng thư viện chart.
 * Server-safe (không hook).
 *
 *  - `series` rỗng / toàn 0 → lưới trống + thông điệp "Biểu đồ sẽ hiển thị
 *    khi có dữ liệu" (không bịa số).
 *  - Có dữ liệu → cột theo ngày, trục Y chia "tròn" theo giá trị lớn nhất.
 */

import type { ReactNode } from "react";

export interface ChartPoint {
  /** Nhãn trục X (vd. "05/12"). */
  label: string;
  /** Mô tả đầy đủ cho title/aria (vd. "05/12/2026: 3 sự kiện"). */
  title?: string;
  value: number;
}

export function TimeChart({
  points,
  emptyMessage = "Biểu đồ sẽ hiển thị khi có dữ liệu",
  ariaLabel,
  emptyTicks = [50, 40, 30, 20, 10, 0],
}: {
  points: ChartPoint[];
  emptyMessage?: ReactNode;
  ariaLabel: string;
  /** Vạch trục Y khi chưa có dữ liệu (chỉ là lưới, không phải số liệu). */
  emptyTicks?: number[];
}) {
  const max = Math.max(0, ...points.map((p) => p.value));
  const hasData = max > 0;
  const ticks = hasData ? niceTicks(max) : emptyTicks;
  const top = ticks[0] || 1;

  return (
    <figure className="m-0" aria-label={ariaLabel} role="group">
      <div className="flex gap-2 sm:gap-3">
        {/* Trục Y */}
        <div
          className="flex h-[150px] flex-col justify-between text-right text-[11px] tabular-nums text-[color:var(--a-text-on-cream-muted)] sm:h-[180px] sm:text-[13px]"
          aria-hidden="true"
        >
          {ticks.map((t) => (
            <span key={t} className="-my-[7px] leading-[14px]">
              {t}
            </span>
          ))}
        </div>

        <div className="min-w-0 flex-1">
          <div className="relative h-[150px] border-b border-l border-[color:var(--a-border-lav)] sm:h-[180px]">
            {/* Lưới ngang */}
            {ticks.slice(0, -1).map((t, i) => (
              <span
                key={t}
                aria-hidden="true"
                className="absolute inset-x-0 border-t border-[color:var(--a-border-lav)]"
                style={{ top: `${(i / (ticks.length - 1)) * 100}%` }}
              />
            ))}
            {/* Lưới dọc + cột */}
            <div className="absolute inset-0 flex">
              {points.map((p, i) => (
                <div
                  key={`${p.label}-${i}`}
                  className={
                    "relative flex min-w-0 flex-1 items-end justify-center" +
                    (i < points.length - 1 ? " border-r border-[color:var(--a-border-lav)]" : "")
                  }
                  title={hasData ? (p.title ?? `${p.label}: ${p.value}`) : undefined}
                >
                  {hasData && p.value > 0 && (
                    <span
                      className="w-[46%] max-w-[34px] rounded-t-[4px] bg-[color:var(--a-plum-500)]"
                      style={{ height: `${(p.value / top) * 100}%` }}
                    />
                  )}
                </div>
              ))}
            </div>

            {!hasData && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center">
                <BarsIcon />
                <p className="m-0 text-[13px] text-[color:var(--a-plum-600)] sm:text-[16px]">
                  {emptyMessage}
                </p>
              </div>
            )}
          </div>

          {/* Trục X */}
          <div
            className="mt-2 flex text-[10px] tabular-nums text-[color:var(--a-text-on-cream-muted)] sm:text-[13px]"
            aria-hidden="true"
          >
            {points.map((p, i) => (
              <span
                key={`${p.label}-x-${i}`}
                className={
                  "min-w-0 flex-1 truncate text-center" +
                  (points.length > 7 && i % 2 === 1 ? " max-sm:invisible" : "")
                }
              >
                {p.label}
              </span>
            ))}
          </div>
        </div>
      </div>

      {hasData && (
        <figcaption className="sr-only">
          {points.map((p) => p.title ?? `${p.label}: ${p.value}`).join("; ")}
        </figcaption>
      )}
    </figure>
  );
}

/** Chia trục Y thành ~5 khoảng "tròn" (1, 2, 5 × 10^n). Trả mảng giảm dần. */
function niceTicks(max: number): number[] {
  const rough = max / 5;
  const pow = Math.pow(10, Math.floor(Math.log10(rough)));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? 10 * pow;
  const stepInt = Math.max(1, Math.round(step));
  const top = Math.ceil(max / stepInt) * stepInt;
  const out: number[] = [];
  for (let v = top; v >= 0; v -= stepInt) out.push(v);
  return out;
}

function BarsIcon() {
  return (
    <svg
      viewBox="0 0 32 32"
      width="32"
      height="32"
      fill="none"
      stroke="var(--a-plum-500)"
      strokeWidth="3"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M9 26v-8M16 26V10M23 26V5" />
    </svg>
  );
}
