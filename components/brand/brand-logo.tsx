import Image from "next/image";
import { cn } from "@/lib/ui/cn";

/*
 * BrandLogo — chỉ render nguyên file logo đã chốt (không crop, không đổi tỉ lệ).
 * Nguồn: design/logo.png → public/brand/logo.png (2172×724, có alpha).
 * Slogan “Learn with clarity · Write with confidence” đã nằm trong file ảnh gốc.
 * KHÔNG tạo variant icon-only / KHÔNG tạo favicon ở đợt này.
 */

interface BrandLogoProps {
  /** Cỡ hiển thị. `sm` cho sidebar, `md` cho auth header, `lg` cho landing hero. */
  size?: "sm" | "md" | "lg";
  /** Ưu tiên load (LCP) khi đặt ở màn hình đầu tiên. */
  priority?: boolean;
  className?: string;
}

// Codex S2C3.10 Bước 6 — thêm `max-w-full object-contain` để logo không
// bị tràn container hẹp (vd mobile sidebar collapsible hoặc card width <
// 300px). Giữ aspect ratio 3:1 bằng object-contain. `sm:` tăng kích thước
// trên desktop.
const SIZE_CLASS: Record<NonNullable<BrandLogoProps["size"]>, string> = {
  sm: "h-8 sm:h-9 w-auto max-w-full object-contain",
  md: "h-10 sm:h-12 w-auto max-w-full object-contain",
  lg: "h-14 sm:h-20 w-auto max-w-full object-contain",
};

export function BrandLogo({ size = "md", priority = false, className }: BrandLogoProps) {
  return (
    <Image
      src="/brand/logo.png"
      alt="levienlanhuong.com — Learn with clarity · Write with confidence"
      width={2172}
      height={724}
      priority={priority}
      className={cn(SIZE_CLASS[size], "select-none", className)}
    />
  );
}
