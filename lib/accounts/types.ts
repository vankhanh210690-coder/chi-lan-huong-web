/**
 * Shape profile list cho admin.
 */

export const ACCOUNT_DEFAULT_PAGE_SIZE = 25;
export const ACCOUNT_MAX_PAGE_SIZE = 100;

export type AccountRole = "student" | "teacher" | "admin";

export interface AccountRow {
  id: string;
  full_name: string;
  role: AccountRole;
  is_active: boolean;
  must_change_password: boolean;
  mfa_enrolled: boolean;
  created_at: string;
  updated_at: string;
  email: string | null;
}

export type AccountRoleCounts = Record<AccountRole | "all", number>;

export interface AccountFilter {
  role: AccountRole | "all";
  status: "all" | "active" | "inactive";
  search: string;
  page: number;
  pageSize: number;
}
