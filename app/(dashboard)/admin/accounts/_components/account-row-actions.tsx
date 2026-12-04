"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { Alert } from "@/components/ui/alert";
import {
  resetAccountPasswordAction,
  toggleAccountActiveAction,
  changeAccountRoleAction,
} from "../actions";
import { INITIAL_ACCOUNT_ACTION_STATE } from "../types";

interface Props {
  userId: string;
  fullName: string;
  email: string | null;
  role: "student" | "teacher" | "admin";
  isActive: boolean;
  isSelf: boolean;
}

export function AccountRowActions({ userId, fullName, email, role, isActive, isSelf }: Props) {
  const [open, setOpen] = useState<null | "reset" | "lock" | "role">(null);

  const [resetState, resetAction, resetPending] = useActionState(
    resetAccountPasswordAction,
    INITIAL_ACCOUNT_ACTION_STATE,
  );
  const [lockState, lockAction, lockPending] = useActionState(
    toggleAccountActiveAction,
    INITIAL_ACCOUNT_ACTION_STATE,
  );
  const [roleState, roleAction, rolePending] = useActionState(
    changeAccountRoleAction,
    INITIAL_ACCOUNT_ACTION_STATE,
  );

  const close = () => setOpen(null);

  return (
    <>
      <div className="inline-flex flex-wrap gap-2">
        <Button
          type="button"
          variant="ghost"
          size="md"
          className="min-h-[36px] px-3 text-[13px]"
          onClick={() => setOpen("reset")}
        >
          Đặt lại mật khẩu
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="md"
          className="min-h-[36px] px-3 text-[13px]"
          onClick={() => setOpen("role")}
          disabled={isSelf}
          title={isSelf ? "Không thể tự đổi vai trò tài khoản của mình." : undefined}
        >
          Đổi vai trò
        </Button>
        <Button
          type="button"
          variant={isActive ? "ghost" : "secondary"}
          size="md"
          className="min-h-[36px] px-3 text-[13px]"
          onClick={() => setOpen("lock")}
          disabled={isSelf}
          title={isSelf ? "Không thể tự khoá tài khoản của mình." : undefined}
        >
          {isActive ? "Khoá" : "Mở khoá"}
        </Button>
      </div>

      {/* Reset password dialog */}
      <Dialog
        open={open === "reset"}
        onClose={() => {
          if (!resetPending) close();
        }}
        title={`Đặt lại mật khẩu`}
        description={
          <span>
            Tạo mật khẩu mới cho <strong>{fullName}</strong> ({email ?? "(không có email)"}). Người
            dùng sẽ bị bắt buộc đổi mật khẩu khi đăng nhập lần kế tiếp.
          </span>
        }
        closeOnBackdrop={!resetPending}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close} disabled={resetPending}>
              {resetState.kind === "success" ? "Đóng" : "Huỷ"}
            </Button>
            {resetState.kind !== "success" && (
              <form action={resetAction}>
                <input type="hidden" name="user_id" value={userId} />
                <Button
                  type="submit"
                  variant="primary"
                  loading={resetPending}
                  loadingText="Đang đặt lại…"
                >
                  Xác nhận đặt lại
                </Button>
              </form>
            )}
          </div>
        }
      >
        {resetState.kind === "error" && (
          <Alert tone="danger" title="Không đặt lại được">
            <p>{resetState.message}</p>
          </Alert>
        )}
        {resetState.kind === "success" && (
          <Alert tone="success" title="Mật khẩu mới">
            <p>{resetState.message}</p>
            <div className="mt-3 rounded-[8px] border border-[color:var(--color-border)] bg-[color:var(--color-bg)] p-3 font-mono text-[13px]">
              <div>
                <span className="text-[color:var(--color-text-muted)]">Email: </span>
                {resetState.email}
              </div>
              <div className="mt-1">
                <span className="text-[color:var(--color-text-muted)]">Mật khẩu: </span>
                <span className="font-bold">{resetState.password}</span>
              </div>
            </div>
            <p className="mt-2 text-[13px] text-[color:var(--color-text-muted)]">
              Lưu mật khẩu này ngay — mật khẩu không hiển thị lại sau khi đóng hộp thoại.
            </p>
          </Alert>
        )}
        {resetState.kind === "idle" && (
          <p className="text-[14px] text-[color:var(--color-text-muted)]">
            Mật khẩu một lần sẽ hiển thị sau khi xác nhận. Gửi cho người dùng qua kênh an toàn
            (Zalo riêng, email cá nhân).
          </p>
        )}
      </Dialog>

      {/* Lock/unlock dialog */}
      <Dialog
        open={open === "lock"}
        onClose={() => {
          if (!lockPending) close();
        }}
        title={isActive ? "Khoá tài khoản" : "Mở khoá tài khoản"}
        description={
          <span>
            {isActive ? "Khoá" : "Mở khoá"} tài khoản <strong>{fullName}</strong> ({email ?? "—"}).
            {isActive
              ? " Người dùng sẽ không thể đăng nhập cho đến khi được mở khoá lại."
              : " Người dùng có thể đăng nhập trở lại."}
          </span>
        }
        closeOnBackdrop={!lockPending}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close} disabled={lockPending}>
              {lockState.kind === "success" ? "Đóng" : "Huỷ"}
            </Button>
            {lockState.kind !== "success" && (
              <form action={lockAction}>
                <input type="hidden" name="user_id" value={userId} />
                <input type="hidden" name="next_active" value={isActive ? "false" : "true"} />
                <Button
                  type="submit"
                  variant={isActive ? "danger" : "primary"}
                  loading={lockPending}
                  loadingText="Đang xử lý…"
                >
                  {isActive ? "Khoá tài khoản" : "Mở khoá"}
                </Button>
              </form>
            )}
          </div>
        }
      >
        {lockState.kind === "error" && (
          <Alert tone="danger" title="Không thực hiện được">
            <p>{lockState.message}</p>
          </Alert>
        )}
        {lockState.kind === "success" && (
          <Alert tone="success" title="Thành công">
            <p>{lockState.message}</p>
          </Alert>
        )}
      </Dialog>

      {/* Change role dialog */}
      <Dialog
        open={open === "role"}
        onClose={() => {
          if (!rolePending) close();
        }}
        title="Đổi vai trò"
        description={
          <span>
            Đổi vai trò cho <strong>{fullName}</strong> ({email ?? "—"}). Vai trò hiện tại:{" "}
            <strong>{roleLabel(role)}</strong>.
          </span>
        }
        closeOnBackdrop={!rolePending}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close} disabled={rolePending}>
              {roleState.kind === "success" ? "Đóng" : "Huỷ"}
            </Button>
          </div>
        }
      >
        {roleState.kind === "error" && (
          <Alert tone="danger" title="Không đổi được vai trò" className="mb-3">
            <p>{roleState.message}</p>
          </Alert>
        )}
        {roleState.kind === "success" && (
          <Alert tone="success" title="Đã cập nhật" className="mb-3">
            <p>{roleState.message}</p>
          </Alert>
        )}
        {roleState.kind !== "success" && (
          <form action={roleAction} className="flex flex-col gap-3">
            <input type="hidden" name="user_id" value={userId} />
            <label htmlFor={`role-${userId}`} className="text-[14px] font-medium">
              Vai trò mới
            </label>
            <Select id={`role-${userId}`} name="new_role" defaultValue={role}>
              <option value="student">Học viên</option>
              <option value="teacher">Giáo viên</option>
              <option value="admin">Quản trị</option>
            </Select>
            <div>
              <Button
                type="submit"
                variant="primary"
                loading={rolePending}
                loadingText="Đang cập nhật…"
              >
                Cập nhật vai trò
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </>
  );
}

function roleLabel(role: "student" | "teacher" | "admin"): string {
  if (role === "admin") return "Quản trị";
  if (role === "teacher") return "Giáo viên";
  return "Học viên";
}
