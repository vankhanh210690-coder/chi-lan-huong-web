/**
 * Supabase client cho browser (Client Components).
 *
 * Chỉ dùng biến NEXT_PUBLIC_* (an toàn ra bundle client).
 * KHÔNG import service-role key ở đây (docs/SECURITY.md §4.2).
 */

import { createBrowserClient } from "@supabase/ssr";

import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/env";

export function createSupabaseBrowserClient() {
  return createBrowserClient(getSupabaseUrl(), getSupabaseAnonKey());
}
