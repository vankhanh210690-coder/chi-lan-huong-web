/**
 * State types cho server actions của /admin/accounts.
 * File tách riêng để không export từ `"use server"` module (chỉ cho async fn).
 */

export type AccountActionState =
  | { kind: "idle" }
  | { kind: "success"; message: string; password?: string; email?: string }
  | { kind: "error"; message: string };

export const INITIAL_ACCOUNT_ACTION_STATE: AccountActionState = { kind: "idle" };

export type CreateAccountState =
  | { kind: "idle" }
  | {
      kind: "success";
      message: string;
      email: string;
      password: string;
      fullName: string;
      role: "student" | "teacher" | "admin";
    }
  | { kind: "error"; message: string; fieldErrors?: Record<string, string> };

export const INITIAL_CREATE_ACCOUNT_STATE: CreateAccountState = { kind: "idle" };
