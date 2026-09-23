/**
 * Kiểu dữ liệu chung cho module quản lý lớp (S2B2).
 *
 * Chỉ định nghĩa shape read-only từ SELECT. Đường ghi đi qua RPC S2B1 —
 * không định nghĩa "input row" ở đây để tránh lộ khả năng ghi trực tiếp.
 */

export type ClassStatus = "active" | "archived";
export type MembershipStatus = "active" | "inactive";
export type MembershipRole = "teacher" | "student";
export type ProfileRole = "student" | "teacher" | "admin";

export interface ClassRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  status: ClassStatus;
  start_date: string | null;
  end_date: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
}

export interface ClassListItem extends ClassRow {
  teacher_names: string[];
  active_student_count: number;
}

export interface MembershipRow {
  id: string;
  class_id: string;
  user_id: string;
  membership_role: MembershipRole;
  status: MembershipStatus;
  joined_at: string;
  ended_at: string | null;
  created_at: string;
}

export interface MembershipWithProfile extends MembershipRow {
  full_name: string;
  profile_role: ProfileRole | string;
  profile_is_active: boolean;
}

export interface ProfileCandidate {
  id: string;
  full_name: string;
  role: ProfileRole;
  is_active: boolean;
}

export interface ClassListFilter {
  status: ClassStatus | "all";
  search: string;
  page: number;
  pageSize: number;
}

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 50;
export const MAX_CANDIDATE_RESULTS = 25;

/**
 * Giới hạn số UUID được đưa vào `.not("id", "in", (...))` khi tìm ứng viên.
 * PostgREST đẩy toàn bộ list vào URL; 500 UUID ≈ 500 × 37 ký tự + prefix
 * ≈ 18KB. Vẫn dưới ngưỡng URL length của Supabase Cloud (mặc định ~32KB)
 * và Nginx thông thường. Nếu vượt, `searchCandidates` sẽ ném lỗi kiểm soát
 * và đề xuất cần một RPC đọc mới — không tự lách bằng service-role.
 */
export const MAX_EXCLUDE_IDS = 500;
