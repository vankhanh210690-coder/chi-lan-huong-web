"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { labelAction } from "@/lib/audit-logs/labels";

interface Props {
  actions: string[];
  defaultAction: string;
  defaultActor: string;
  defaultFrom: string;
  defaultTo: string;
}

export function AuditFilterBar({ actions, defaultAction, defaultActor, defaultFrom, defaultTo }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [actor, setActor] = useState(defaultActor);
  const [action, setAction] = useState(defaultAction);
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [isPending, startTransition] = useTransition();

  const applyToUrl = useCallback(
    (next: { actor?: string; action?: string; from?: string; to?: string }) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next.actor !== undefined) {
        if (next.actor.length === 0) params.delete("actor");
        else params.set("actor", next.actor);
      }
      if (next.action !== undefined) {
        if (next.action.length === 0) params.delete("action");
        else params.set("action", next.action);
      }
      if (next.from !== undefined) {
        if (next.from.length === 0) params.delete("from");
        else params.set("from", next.from);
      }
      if (next.to !== undefined) {
        if (next.to.length === 0) params.delete("to");
        else params.set("to", next.to);
      }
      params.delete("page");
      startTransition(() => {
        router.push(`/admin/audit-logs${params.toString() ? `?${params.toString()}` : ""}`);
      });
    },
    [router, searchParams],
  );

  useEffect(() => {
    if (actor === defaultActor) return;
    const t = setTimeout(() => applyToUrl({ actor }), 300);
    return () => clearTimeout(t);
  }, [actor, defaultActor, applyToUrl]);

  const hasFilter =
    action.length > 0 || actor.length > 0 || from.length > 0 || to.length > 0;

  return (
    <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
      <div className="lg:col-span-2">
        <label htmlFor="audit-actor" className="sr-only">
          Tìm theo tên hoặc email người thực hiện
        </label>
        <Input
          id="audit-actor"
          type="search"
          inputMode="search"
          placeholder="Tìm theo tên hoặc email…"
          value={actor}
          onChange={(e) => setActor(e.target.value)}
        />
      </div>
      <div>
        <label htmlFor="audit-action" className="sr-only">
          Loại hành động
        </label>
        <Select
          id="audit-action"
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            applyToUrl({ action: e.target.value });
          }}
        >
          <option value="">Mọi hành động</option>
          {actions.map((a) => (
            <option key={a} value={a}>
              {labelAction(a)}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <label htmlFor="audit-from" className="sr-only">
          Từ ngày
        </label>
        <Input
          id="audit-from"
          type="date"
          value={from}
          onChange={(e) => {
            setFrom(e.target.value);
            applyToUrl({ from: e.target.value });
          }}
          aria-label="Từ ngày"
        />
      </div>
      <div>
        <label htmlFor="audit-to" className="sr-only">
          Đến ngày
        </label>
        <Input
          id="audit-to"
          type="date"
          value={to}
          onChange={(e) => {
            setTo(e.target.value);
            applyToUrl({ to: e.target.value });
          }}
          aria-label="Đến ngày"
        />
      </div>
      {hasFilter && (
        <div className="sm:col-span-2 lg:col-span-5">
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setActor("");
              setAction("");
              setFrom("");
              setTo("");
              applyToUrl({ actor: "", action: "", from: "", to: "" });
            }}
            loading={isPending}
            loadingText="Đang xoá lọc…"
          >
            Xoá lọc
          </Button>
        </div>
      )}
    </div>
  );
}
