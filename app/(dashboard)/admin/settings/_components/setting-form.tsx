"use client";

import { useActionState } from "react";

import { AdminIcon } from "@/components/shell/admin-icons";
import { updateSettingAction } from "../actions";
import { INITIAL_SETTINGS_STATE } from "../types";
import type { SettingSchema } from "@/lib/settings/types";

interface Props {
  schema: SettingSchema;
  currentValue: unknown;
  updatedAt: string | null;
  updatedByName: string | null;
}

/**
 * Một khoá cấu hình = một form, lưu qua `updateSettingAction` (upsert +
 * audit). "Hủy" = reset form về giá trị đang lưu (không gọi server).
 */
export function SettingForm({ schema, currentValue, updatedAt, updatedByName }: Props) {
  const [state, action, pending] = useActionState(updateSettingAction, INITIAL_SETTINGS_STATE);
  const isSuccess = state.kind === "success" && state.savedKey === schema.key;
  const errorMsg =
    state.kind === "error" && (state.key === schema.key || state.key === undefined)
      ? state.message
      : undefined;
  const id = `setting-${schema.key}`;
  const helpId = `${id}-help`;
  const errId = `${id}-error`;
  const describedBy = errorMsg ? `${helpId} ${errId}` : helpId;

  return (
    <form
      action={action}
      className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:gap-8"
    >
      <input type="hidden" name="key" value={schema.key} />

      <div className="min-w-0">
        {schema.kind === "boolean" ? (
          <label htmlFor={id} className="flex cursor-pointer items-start gap-3">
            <input
              id={id}
              type="checkbox"
              name="value"
              value="true"
              className="a-check mt-0.5"
              defaultChecked={currentValue === true}
              aria-describedby={describedBy}
            />
            <span>
              <span className="block text-[15px] font-semibold">{schema.label}</span>
              <span id={helpId} className="a-help block">
                {schema.description}
              </span>
            </span>
          </label>
        ) : (
          <>
            <label htmlFor={id} className="a-label">
              {schema.label}
            </label>
            {renderInput(schema, currentValue, describedBy, Boolean(errorMsg))}
            <p id={helpId} className="a-help mt-1.5 mb-0">
              {schema.description}
            </p>
          </>
        )}

        {errorMsg && (
          <p
            id={errId}
            role="alert"
            className="mt-1.5 mb-0 text-[13px] font-semibold text-[color:var(--a-danger)]"
          >
            {errorMsg}
          </p>
        )}

        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[color:var(--a-text-on-cream-muted)]">
          {isSuccess && (
            <span
              role="status"
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-[color:var(--a-ok)]"
            >
              <AdminIcon name="check" size={16} />
              Đã lưu
            </span>
          )}
          {updatedAt ? (
            <span>
              Cập nhật lần cuối: {new Date(updatedAt).toLocaleString("vi-VN")}
              {updatedByName ? ` · ${updatedByName}` : ""}
            </span>
          ) : (
            <span>Đang dùng giá trị mặc định</span>
          )}
        </div>
      </div>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="reset" className="a-btn a-btn--secondary" disabled={pending}>
          Hủy
        </button>
        <button
          type="submit"
          className="a-btn a-btn--primary"
          disabled={pending}
          aria-busy={pending || undefined}
        >
          {pending ? "Đang lưu…" : "Lưu thay đổi"}
        </button>
      </div>
    </form>
  );
}

function renderInput(
  schema: SettingSchema,
  currentValue: unknown,
  describedBy: string,
  invalid: boolean,
) {
  const id = `setting-${schema.key}`;
  const common = {
    id,
    name: "value",
    className: "a-field",
    "aria-describedby": describedBy,
    "aria-invalid": invalid || undefined,
  } as const;

  if (schema.kind === "textarea") {
    return (
      <textarea
        {...common}
        rows={3}
        maxLength={schema.maxLength}
        defaultValue={typeof currentValue === "string" ? currentValue : ""}
      />
    );
  }

  if (schema.kind === "integer") {
    return (
      <input
        {...common}
        type="number"
        inputMode="numeric"
        min={schema.min}
        max={schema.max}
        step={1}
        defaultValue={typeof currentValue === "number" ? String(currentValue) : ""}
      />
    );
  }

  return (
    <input
      {...common}
      type="text"
      maxLength={schema.maxLength}
      defaultValue={typeof currentValue === "string" ? currentValue : ""}
    />
  );
}
