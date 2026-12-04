"use client";

import { useActionState } from "react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { updateSettingAction } from "../actions";
import { INITIAL_SETTINGS_STATE } from "../types";
import type { SettingSchema } from "@/lib/settings/types";

interface Props {
  schema: SettingSchema;
  currentValue: unknown;
  updatedAt: string | null;
  updatedByName: string | null;
}

export function SettingForm({ schema, currentValue, updatedAt, updatedByName }: Props) {
  const [state, action, pending] = useActionState(updateSettingAction, INITIAL_SETTINGS_STATE);
  const isThis = state.kind !== "idle" && "key" in state && state.key === schema.key;
  const isSuccess = state.kind === "success" && state.savedKey === schema.key;
  const errorMsg =
    state.kind === "error" && (state.key === schema.key || state.key === undefined)
      ? state.message
      : undefined;

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="key" value={schema.key} />

      <FormField label={schema.label} htmlFor={`setting-${schema.key}`} error={errorMsg}>
        {renderInput(schema, currentValue)}
      </FormField>
      <p className="text-[13px] text-[color:var(--color-text-muted)]">{schema.description}</p>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="submit"
          className="a-btn a-btn--primary"
          disabled={pending}
          aria-busy={pending || undefined}
        >
          {pending ? "Đang lưu…" : "Lưu"}
        </button>
        {isThis && isSuccess && (
          <span className="text-[13px] font-semibold" style={{ color: "var(--a-ok)" }}>
            ✓ Đã lưu
          </span>
        )}
        {updatedAt && (
          <span className="text-[12px]" style={{ color: "var(--a-text-on-cream-muted)" }}>
            Cập nhật lần cuối: {new Date(updatedAt).toLocaleString("vi-VN")}
            {updatedByName ? ` · ${updatedByName}` : ""}
          </span>
        )}
      </div>
    </form>
  );
}

function renderInput(schema: SettingSchema, currentValue: unknown) {
  const id = `setting-${schema.key}`;

  if (schema.kind === "boolean") {
    const current = currentValue === true ? "true" : "false";
    return (
      <Select id={id} name="value" defaultValue={current}>
        <option value="false">Tắt</option>
        <option value="true">Bật</option>
      </Select>
    );
  }

  if (schema.kind === "textarea") {
    return (
      <Textarea
        id={id}
        name="value"
        rows={3}
        maxLength={schema.maxLength}
        defaultValue={typeof currentValue === "string" ? currentValue : ""}
      />
    );
  }

  if (schema.kind === "integer") {
    return (
      <Input
        id={id}
        name="value"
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
    <Input
      id={id}
      name="value"
      type="text"
      maxLength={schema.maxLength}
      defaultValue={typeof currentValue === "string" ? currentValue : ""}
    />
  );
}
