"use client";

/**
 * Hộp thoại thao tác tài khoản (đặt lại mật khẩu / khóa–mở khóa / đổi vai
 * trò). Dùng chung cho menu "…" ở từng dòng và panel "Chi tiết tài khoản".
 * Dialog render qua portal ra ngoài `.admin-v2` → dùng component UI chung.
 */

import { useActionState } from "react";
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

export type AccountRole = "student" | "teacher" | "admin";

export interface AccountTarget {
  userId: string;
  fullName: string;
  email: string | null;
  role: AccountRole;
  isActive: boolean;
}

interface DialogProps {
  open: boolean;
  onClose: () => void;
  target: AccountTarget;
}

export function roleLabel(role: AccountRole): string {
  if (role === "admin") return "Quản trị";
  if (role === "teacher") return "Giáo viên";
  return "Học viên";
}

/* -------------------------------------------------- reset password */

export function ResetPasswordDialog({ open, onClose, target }: DialogProps) {
  const [state, action, pending] = useActionState(
    resetAccountPasswordAction,
    INITIAL_ACCOUNT_ACTION_STATE,
  );
  const close = () => {
    if (!pending) onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Đặt lại mật khẩu"
      description={
        <span>
          Tạo mật khẩu mới cho <strong>{target.fullName}</strong> (
          {target.email ?? "(không có email)"}). Người dùng sẽ bị bắt buộc đổi mật khẩu khi đăng
          nhập lần kế tiếp.
        </span>
      }
      closeOnBackdrop={!pending}
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={close} disabled={pending}>
            {state.kind === "success" ? "Đóng" : "Huỷ"}
          </Button>
          {state.kind !== "success" && (
            <form action={action}>
              <input type="hidden" name="user_id" value={target.userId} />
              <Button type="submit" variant="primary" loading={pending} loadingText="Đang đặt lại…">
                Xác nhận đặt lại
              </Button>
            </form>
          )}
        </div>
      }
    >
      {state.kind === "error" && (
        <Alert tone="danger" title="Không đặt lại được">
          <p>{state.message}</p>
        </Alert>
      )}
      {state.kind === "success" && (
        <Alert tone="success" title="Mật khẩu mới">
          <p>{state.message}</p>
          <div className="mt-3 rounded-[8px] border border-[color:var(--color-border)] bg-[color:var(--color-bg)] p-3 font-mono text-[13px]">
            <div>
              <span className="text-[color:var(--color-text-muted)]">Email: </span>
              {state.email}
            </div>
            <div className="mt-1">
              <span className="text-[color:var(--color-text-muted)]">Mật khẩu: </span>
              <span className="font-semibold">{state.password}</span>
            </div>
          </div>
          <p className="mt-2 text-[13px] text-[color:var(--color-text-muted)]">
            Lưu mật khẩu này ngay — mật khẩu không hiển thị lại sau khi đóng hộp thoại.
          </p>
        </Alert>
      )}
      {state.kind === "idle" && (
        <p className="text-[14px] text-[color:var(--color-text-muted)]">
          Mật khẩu một lần sẽ hiển thị sau khi xác nhận. Gửi cho người dùng qua kênh an toàn (Zalo
          riêng, email cá nhân).
        </p>
      )}
    </Dialog>
  );
}

/* -------------------------------------------------- lock / unlock */

export function ToggleActiveDialog({ open, onClose, target }: DialogProps) {
  const [state, action, pending] = useActionState(
    toggleAccountActiveAction,
    INITIAL_ACCOUNT_ACTION_STATE,
  );
  const close = () => {
    if (!pending) onClose();
  };
  const { isActive } = target;

  return (
    <Dialog
      open={open}
      onClose={close}
      title={isActive ? "Khóa tài khoản" : "Mở khóa tài khoản"}
      description={
        <span>
          {isActive ? "Khóa" : "Mở khóa"} tài khoản <strong>{target.fullName}</strong> (
          {target.email ?? "—"}).
          {isActive
            ? " Người dùng sẽ không thể đăng nhập cho đến khi được mở khóa lại."
            : " Người dùng có thể đăng nhập trở lại."}
        </span>
      }
      closeOnBackdrop={!pending}
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={close} disabled={pending}>
            {state.kind === "success" ? "Đóng" : "Huỷ"}
          </Button>
          {state.kind !== "success" && (
            <form action={action}>
              <input type="hidden" name="user_id" value={target.userId} />
              <input type="hidden" name="next_active" value={isActive ? "false" : "true"} />
              <Button
                type="submit"
                variant={isActive ? "danger" : "primary"}
                loading={pending}
                loadingText="Đang xử lý…"
              >
                {isActive ? "Khóa tài khoản" : "Mở khóa"}
              </Button>
            </form>
          )}
        </div>
      }
    >
      {state.kind === "error" && (
        <Alert tone="danger" title="Không thực hiện được">
          <p>{state.message}</p>
        </Alert>
      )}
      {state.kind === "success" && (
        <Alert tone="success" title="Thành công">
          <p>{state.message}</p>
        </Alert>
      )}
    </Dialog>
  );
}

/* -------------------------------------------------- change role */

export function ChangeRoleDialog({ open, onClose, target }: DialogProps) {
  const [state, action, pending] = useActionState(
    changeAccountRoleAction,
    INITIAL_ACCOUNT_ACTION_STATE,
  );
  const close = () => {
    if (!pending) onClose();
  };
  const selectId = `role-dialog-${target.userId}`;

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Đổi vai trò"
      description={
        <span>
          Đổi vai trò cho <strong>{target.fullName}</strong> ({target.email ?? "—"}). Vai trò hiện
          tại: <strong>{roleLabel(target.role)}</strong>.
        </span>
      }
      closeOnBackdrop={!pending}
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={close} disabled={pending}>
            {state.kind === "success" ? "Đóng" : "Huỷ"}
          </Button>
        </div>
      }
    >
      {state.kind === "error" && (
        <Alert tone="danger" title="Không đổi được vai trò" className="mb-3">
          <p>{state.message}</p>
        </Alert>
      )}
      {state.kind === "success" && (
        <Alert tone="success" title="Đã cập nhật" className="mb-3">
          <p>{state.message}</p>
        </Alert>
      )}
      {state.kind !== "success" && (
        <form action={action} className="flex flex-col gap-3">
          <input type="hidden" name="user_id" value={target.userId} />
          <label htmlFor={selectId} className="text-[14px] font-medium">
            Vai trò mới
          </label>
          <Select id={selectId} name="new_role" defaultValue={target.role}>
            <option value="student">Học viên</option>
            <option value="teacher">Giáo viên</option>
            <option value="admin">Quản trị</option>
          </Select>
          <div>
            <Button type="submit" variant="primary" loading={pending} loadingText="Đang cập nhật…">
              Cập nhật vai trò
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
