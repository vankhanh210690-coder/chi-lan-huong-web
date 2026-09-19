/**
 * Truy xuất biến môi trường theo scope (browser vs server-only).
 *
 * Codex S1A yêu cầu (docs/SECURITY.md §4.2 + S1A #4):
 *  - Không import service-role key vào browser code.
 *  - Fail với thông báo cấu hình chung, KHÔNG in giá trị biến.
 */

const readPublic = (name: `NEXT_PUBLIC_${string}`): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Thiếu cấu hình môi trường: biến "${name}" chưa được đặt. Xem docs/SECURITY.md §4.2.`,
    );
  }
  return value;
};

const readServer = (name: string): string => {
  if (typeof window !== "undefined") {
    throw new Error(
      `Biến "${name}" là server-only. Không được đọc trong browser bundle. Xem docs/SECURITY.md §4.2.`,
    );
  }
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Thiếu cấu hình môi trường: biến "${name}" chưa được đặt. Xem docs/SECURITY.md §4.2.`,
    );
  }
  return value;
};

export const getSupabaseUrl = (): string => readPublic("NEXT_PUBLIC_SUPABASE_URL");
export const getSupabaseAnonKey = (): string => readPublic("NEXT_PUBLIC_SUPABASE_ANON_KEY");
export const getSupabaseServiceRoleKey = (): string => readServer("SUPABASE_SERVICE_ROLE_KEY");
