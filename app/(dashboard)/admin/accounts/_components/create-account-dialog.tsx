"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Alert } from "@/components/ui/alert";
import { FormField } from "@/components/ui/form-field";
import { AdminIcon } from "@/components/shell/admin-icons";
import { createAccountAction } from "../actions";
import { INITIAL_CREATE_ACCOUNT_STATE } from "../types";

export function CreateAccountDialog() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(
    createAccountAction,
    INITIAL_CREATE_ACCOUNT_STATE,
  );

  const close = () => {
    if (!pending) setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        className="a-btn a-btn--primary w-full sm:w-auto"
        onClick={() => setOpen(true)}
      >
        <AdminIcon name="plus" size={20} />
        Tạo tài khoản
      </button>
      <Dialog
        open={open}
        onClose={close}
        title="Tạo tài khoản mới"
        description="Tạo tài khoản với mật khẩu một lần. Người dùng phải đổi mật khẩu khi đăng nhập lần đầu."
        closeOnBackdrop={!pending}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close} disabled={pending}>
              {state.kind === "success" ? "Đóng" : "Huỷ"}
            </Button>
          </div>
        }
      >
        {state.kind === "error" && !state.fieldErrors && (
          <Alert tone="danger" title="Không tạo được" className="mb-3">
            <p>{state.message}</p>
          </Alert>
        )}
        {state.kind === "success" && (
          <Alert tone="success" title="Đã tạo tài khoản">
            <p>{state.message}</p>
            <div className="mt-3 rounded-[8px] border border-[color:var(--color-border)] bg-[color:var(--color-bg)] p-3 font-mono text-[13px]">
              <div>
                <span className="text-[color:var(--color-text-muted)]">Họ tên: </span>
                {state.fullName}
              </div>
              <div className="mt-1">
                <span className="text-[color:var(--color-text-muted)]">Email: </span>
                {state.email}
              </div>
              <div className="mt-1">
                <span className="text-[color:var(--color-text-muted)]">Mật khẩu: </span>
                <span className="font-semibold">{state.password}</span>
              </div>
              <div className="mt-1">
                <span className="text-[color:var(--color-text-muted)]">Vai trò: </span>
                {state.role === "admin"
                  ? "Quản trị"
                  : state.role === "teacher"
                    ? "Giáo viên"
                    : "Học viên"}
              </div>
            </div>
            <p className="mt-2 text-[13px] text-[color:var(--color-text-muted)]">
              Lưu mật khẩu này ngay — không hiển thị lại sau khi đóng hộp thoại.
            </p>
          </Alert>
        )}
        {state.kind !== "success" && (
          <form action={action} className="flex flex-col gap-3">
            <FormField
              label="Họ và tên"
              htmlFor="create-full-name"
              required
              error={state.kind === "error" ? state.fieldErrors?.full_name : undefined}
            >
              <Input
                id="create-full-name"
                name="full_name"
                type="text"
                autoComplete="name"
                required
                maxLength={150}
              />
            </FormField>
            <FormField
              label="Email"
              htmlFor="create-email"
              required
              error={state.kind === "error" ? state.fieldErrors?.email : undefined}
            >
              <Input
                id="create-email"
                name="email"
                type="email"
                autoComplete="off"
                inputMode="email"
                required
              />
            </FormField>
            <FormField
              label="Vai trò"
              htmlFor="create-role"
              required
              error={state.kind === "error" ? state.fieldErrors?.role : undefined}
            >
              <Select id="create-role" name="role" defaultValue="student" required>
                <option value="student">Học viên</option>
                <option value="teacher">Giáo viên</option>
                <option value="admin">Quản trị</option>
              </Select>
            </FormField>
            <div className="pt-2">
              <Button type="submit" variant="primary" loading={pending} loadingText="Đang tạo…">
                Tạo tài khoản
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </>
  );
}
