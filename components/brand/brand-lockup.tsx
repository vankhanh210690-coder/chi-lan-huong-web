import Image from "next/image";
import { cn } from "@/lib/ui/cn";

/*
 * BrandLockup — cách thể hiện logo trên nền tím đậm (cô Hương gửi 06/12/2026,
 * chỉnh lại cùng ngày: logo to + nổi hơn, quầng sáng như ảnh mẫu):
 *
 *        (quầng sáng tím)
 *           biểu tượng JH
 *       LEVIENLANHUONG.COM      ← chữ hoa giãn cách, lavender nhạt (chỉ `stack`)
 *      ─────── ✦ ───────         ← vạch vàng + sao 4 cánh, cùng tông vàng
 *                                   với ngôi sao và vòng nhẫn trên logo
 *
 * Nguồn biểu tượng: public/brand/logo-mark.png (800×620, nền trong suốt,
 * cắt sát từ file gốc cô Hương gửi). Chỉ dùng trên nền tối; nền sáng vẫn dùng
 * `BrandLogo` (logo ngang có chữ).
 *
 *  - `stack`: dọc, căn giữa (sidebar admin).
 *  - `inline`: chỉ biểu tượng, cỡ nhỏ (top bar + drawer mobile).
 */

export const LOGO_MARK = { src: "/brand/logo-mark.png", width: 800, height: 620 } as const;

/** Vàng lấy theo ngôi sao + vòng nhẫn trên logo. */
const GOLD = "#f3c04f";
const GOLD_DEEP = "#d99a2b";

/** Viền sáng trắng + toả lavender quanh logo (như ảnh mẫu cô Hương). */
const MARK_GLOW =
  "drop-shadow(0 0 2px rgba(255, 255, 255, 0.85)) drop-shadow(0 0 10px rgba(255, 236, 255, 0.7)) drop-shadow(0 0 26px rgba(214, 170, 250, 0.6))";

/** Bản nhỏ cho thanh mobile: viền sáng mảnh, không dùng mảng quầng mờ. */
const MARK_GLOW_SM =
  "drop-shadow(0 0 1.5px rgba(255, 255, 255, 0.8)) drop-shadow(0 0 8px rgba(240, 210, 255, 0.55))";

interface BrandLockupProps {
  variant?: "stack" | "inline";
  /** Chiều rộng biểu tượng (px) cho `stack`. */
  markWidth?: number;
  /** Ẩn vạch sao bên dưới. */
  divider?: boolean;
  priority?: boolean;
  className?: string;
}

export function BrandLockup({
  variant = "stack",
  markWidth = 168,
  divider = true,
  priority = false,
  className,
}: BrandLockupProps) {
  if (variant === "inline") {
    return (
      <span className={cn("relative inline-flex items-center", className)}>
        <Image
          src={LOGO_MARK.src}
          alt=""
          width={LOGO_MARK.width}
          height={LOGO_MARK.height}
          priority={priority}
          className="relative h-12 w-auto select-none"
          style={{ filter: MARK_GLOW_SM }}
        />
        <span className="sr-only">levienlanhuong.com</span>
      </span>
    );
  }

  const markHeight = Math.round((markWidth * LOGO_MARK.height) / LOGO_MARK.width);

  return (
    <span className={cn("relative flex flex-col items-center text-center", className)}>
      {/* Quầng sáng lớn sau biểu tượng: lõi gần trắng → lavender → tan vào nền */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
        style={{
          width: markWidth * 2.3,
          height: markHeight * 2.15,
          marginTop: divider ? -30 : -14,
          background:
            "radial-gradient(ellipse, rgba(255, 248, 255, 0.95) 0%, rgba(238, 210, 255, 0.78) 16%, rgba(200, 146, 244, 0.45) 36%, rgba(150, 92, 212, 0.16) 56%, transparent 74%)",
          filter: "blur(6px)",
        }}
      />
      <Image
        src={LOGO_MARK.src}
        alt=""
        width={LOGO_MARK.width}
        height={LOGO_MARK.height}
        priority={priority}
        className="relative select-none"
        style={{ width: markWidth, height: markHeight, filter: MARK_GLOW }}
      />
      <span
        className="relative mt-3 text-[12.5px] font-medium tracking-[0.22em] text-[#f3e4ff]"
        style={{ textShadow: "0 0 10px rgba(214, 170, 250, 0.7)" }}
      >
        LEVIENLANHUONG.COM
      </span>
      {divider && <GoldDivider />}
    </span>
  );
}

/** Vạch vàng mảnh + sao 4 cánh ở giữa (giống tia sáng trên ngòi bút). */
function GoldDivider() {
  return (
    <span aria-hidden="true" className="relative mt-2.5 flex items-center gap-2.5">
      <span
        className="h-px w-[92px]"
        style={{ background: `linear-gradient(90deg, transparent, ${GOLD_DEEP} 45%, ${GOLD})` }}
      />
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        style={{ filter: `drop-shadow(0 0 6px ${GOLD}aa)` }}
      >
        <path
          d="M12 1Q13.4 10.6 23 12Q13.4 13.4 12 23Q10.6 13.4 1 12Q10.6 10.6 12 1Z"
          fill={GOLD}
        />
      </svg>
      <span
        className="h-px w-[92px]"
        style={{ background: `linear-gradient(270deg, transparent, ${GOLD_DEEP} 45%, ${GOLD})` }}
      />
    </span>
  );
}
