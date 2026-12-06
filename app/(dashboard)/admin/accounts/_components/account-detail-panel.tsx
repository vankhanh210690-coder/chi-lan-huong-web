"use client";

/**
 * Nội dung panel "Chi tiết tài khoản": Họ tên + Email (chỉ đọc), Vai trò
 * (đổi qua server action `changeAccountRoleAction`), Đặt lại mật khẩu,
 * Khóa / Mở khóa. Dùng 2 bố cục: `side` (panel phải, desktop) và `compact`
 * (khối gập dưới danh sách, mobile).
 */

import { useActionState, useState } from "react";
import { AdminIcon } from "@/components/shell/admin-icons";
import { changeAccountRoleAction } from "../actions";
import { INITIAL_ACCOUNT_ACTION_STATE } from "../types";
import {
  ResetPasswordDialog,
  ToggleActiveDialog,
  type AccountRole,
  type AccountTarget,
} from "./account-dialogs";

interface Props extends AccountTarget {
  isSelf: boolean;
  layout: "side" | "compact";
}

export function AccountDetailPanel({ isSelf, layout, ...target }: Props) {
  const [dialog, setDialog] = useState<null | "reset" | "lock">(null);
  const [nextRole, setNextRole] = useState<AccountRole>(target.role);
  const [state, action, pending] = useActionState(
    changeAccountRoleAction,
    INITIAL_ACCOUNT_ACTION_STATE,
  );

  const idp = `acc-${layout}-${target.userId}`;
  const roleUnchanged = nextRole === target.role;
  const saveDisabled = isSelf || pending || roleUnchanged;
  const saveTitle = isSelf
    ? "Không thể tự đổi vai trò tài khoản của mình."
    : roleUnchanged
      ? "Chọn vai trò khác để lưu."
      : undefined;

  const roleSelect = (
    <select
      id={`${idp}-role`}
      name="new_role"
      className="a-field"
      value={nextRole}
      onChange={(e) => setNextRole(e.target.value as AccountRole)}
      disabled={isSelf || pending}
      aria-describedby={isSelf ? `${idp}-self` : undefined}
    >
      <option value="student">Học viên</option>
      <option value="teacher">Giáo viên</option>
      <option value="admin">Quản trị</option>
    </select>
  );

  const feedback = (
    <div aria-live="polite">
      {state.kind === "success" && (
        <p className="a-pill a-pill--ok a-pill--dot mt-3 whitespace-normal">{state.message}</p>
      )}
      {state.kind === "error" && (
        <p role="alert" className="mt-3 text-[14px] font-semibold text-[color:var(--a-danger)]">
          {state.message}
        </p>
      )}
    </div>
  );

  const selfNote = isSelf && (
    <p id={`${idp}-self`} className="a-help mt-2">
      Đây là tài khoản của bạn — không thể tự đổi vai trò hoặc tự khóa.
    </p>
  );

  const saveButton = (
    <button
      type="submit"
      className="a-btn a-btn--primary a-btn--block"
      disabled={saveDisabled}
      title={saveTitle}
    >
      <AdminIcon name="save" size={20} />
      {pending ? "Đang lưu…" : "Lưu thay đổi"}
    </button>
  );

  const resetButton = (
    <button
      type="button"
      className="a-btn a-btn--secondary a-btn--block"
      onClick={() => setDialog("reset")}
    >
      <AdminIcon name="rotate" size={20} />
      Đặt lại mật khẩu
    </button>
  );

  const lockButton = (
    <button
      type="button"
      className={`a-btn a-btn--block ${target.isActive ? "a-btn--danger-outline" : "a-btn--secondary"}`}
      onClick={() => setDialog("lock")}
      disabled={isSelf}
      title={isSelf ? "Không thể tự khóa tài khoản của mình." : undefined}
    >
      <AdminIcon name={target.isActive ? "lock" : "unlock"} size={20} />
      {target.isActive ? "Khóa tài khoản" : "Mở khóa tài khoản"}
    </button>
  );

  return (
    <>
      <form action={action}>
        <input type="hidden" name="user_id" value={target.userId} />
        {layout === "side" ? (
          <div className="flex flex-col gap-4">
            <div>
              <label className="a-label" htmlFor={`${idp}-name`}>
                Họ tên
              </label>
              <input
                id={`${idp}-name`}
                className="a-field"
                value={target.fullName}
                readOnly
                aria-describedby={`${idp}-ro`}
              />
            </div>
            <div>
              <label className="a-label" htmlFor={`${idp}-email`}>
                Email
              </label>
              <input
                id={`${idp}-email`}
                className="a-field"
                value={target.email ?? "—"}
                readOnly
                aria-describedby={`${idp}-ro`}
              />
              <p id={`${idp}-ro`} className="a-help mt-1.5">
                Họ tên và email chỉ xem — người dùng tự cập nhật họ tên trong trang tài khoản.
              </p>
            </div>
            <div>
              <label className="a-label" htmlFor={`${idp}-role`}>
                Vai trò
              </label>
              {roleSelect}
              {selfNote}
            </div>
            <div className="a-divider my-1" aria-hidden="true" />
            {saveButton}
          </div>
        ) : (
          <div>
            <dl className="grid grid-cols-[84px_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 text-[14px]">
              <dt className="a-muted">Họ tên:</dt>
              <dd className="m-0 font-semibold">{target.fullName}</dd>
              <dt className="a-muted">Email:</dt>
              <dd className="m-0 break-all">{target.email ?? "—"}</dd>
              <dt className="a-muted">
                <label htmlFor={`${idp}-role`}>Vai trò:</label>
              </dt>
              <dd className="m-0">{roleSelect}</dd>
            </dl>
            {selfNote}
            <div className="mt-4">{saveButton}</div>
          </div>
        )}
        {feedback}
      </form>

      <div
        className={
          layout === "side"
            ? "mt-3 flex flex-col gap-3"
            : "mt-3 grid grid-cols-1 gap-2 min-[440px]:grid-cols-2"
        }
      >
        {resetButton}
        {lockButton}
      </div>

      <ResetPasswordDialog
        open={dialog === "reset"}
        onClose={() => setDialog(null)}
        target={target}
      />
      <ToggleActiveDialog
        open={dialog === "lock"}
        onClose={() => setDialog(null)}
        target={target}
      />
    </>
  );
}
