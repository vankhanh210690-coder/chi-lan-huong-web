import type { ReactNode } from "react";

/**
 * Panel "chờ feature" dùng cho 3 trang placeholder admin V2.
 * Giữ brand style, không hiển thị hành động giả.
 */
export function ComingSoonPanel({
  purpose,
  waitingFor,
  children,
}: {
  purpose: string;
  waitingFor: string;
  children?: ReactNode;
}) {
  return (
    <div className="a-panel a-panel--pad">
      <div className="flex items-start gap-4">
        <div
          aria-hidden="true"
          className="flex h-12 w-12 flex-none items-center justify-center rounded-full"
          style={{ background: "#efe0bf", color: "#8a4f0f" }}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-6 w-6"
          >
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </svg>
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="a-panel__title">Màn hình đang được thiết kế</h2>
          <p className="mt-1 text-[14px]">
            <span className="font-semibold">Mục đích: </span>
            <span style={{ color: "var(--a-text-on-cream)" }}>{purpose}</span>
          </p>
          <p className="mt-1 text-[14px]">
            <span className="font-semibold">Chờ feature: </span>
            <span style={{ color: "var(--a-text-on-cream-muted)" }}>{waitingFor}</span>
          </p>
          {children && <div className="mt-3">{children}</div>}
        </div>
      </div>
    </div>
  );
}
