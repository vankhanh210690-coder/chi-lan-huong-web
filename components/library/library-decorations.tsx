/**
 * Decorative layers (bản cũ của LibrarySidebarPane) — tái hiện "silk uốn
 * cong + lá trong mờ + đốm sáng nhỏ" từ mockup cô Hương (image #4/#7/#8).
 *
 * Từ skin V3 (06/12/2026) không còn trang nào dùng: nền lụa tím do shell V3
 * (`.admin-v2__main::before`, sidebar lụa) đảm nhận, thư viện chỉ còn panel
 * kem. Giữ file cho trang thử nghiệm / tham khảo.
 *
 * Tất cả aria-hidden + pointer-events-none. Không raster asset ngoài — pure
 * SVG để scale sạch và style bằng CSS variables.
 */

export function LibraryHaloBehindLogo() {
  // Quầng sáng tím phía sau logo — radial gradient mềm, không mờ bản thân logo
  // vì nằm ở lớp sau (z-index thấp hơn).
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute left-1/2 -translate-x-1/2"
      style={{
        top: "20px",
        width: "240px",
        height: "240px",
        background:
          "radial-gradient(circle at 50% 45%, rgba(214,174,255,0.55) 0%, rgba(168,118,232,0.28) 32%, rgba(90,40,152,0) 65%)",
        filter: "blur(2px)",
      }}
    />
  );
}

export function LibrarySilkDecorations() {
  return (
    <>
      {/* Silk ribbon trên — cong mềm từ góc trái sang phải */}
      <svg
        aria-hidden="true"
        viewBox="0 0 400 400"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-70"
      >
        <defs>
          <linearGradient id="silk-top" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(218,180,255,0.0)" />
            <stop offset="35%" stopColor="rgba(218,180,255,0.3)" />
            <stop offset="55%" stopColor="rgba(218,180,255,0.18)" />
            <stop offset="100%" stopColor="rgba(218,180,255,0)" />
          </linearGradient>
          <linearGradient id="silk-side-left" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(200,160,240,0.25)" />
            <stop offset="100%" stopColor="rgba(140,80,200,0)" />
          </linearGradient>
          <linearGradient id="silk-side-right" x1="100%" y1="100%" x2="0%" y2="0%">
            <stop offset="0%" stopColor="rgba(220,185,255,0.25)" />
            <stop offset="100%" stopColor="rgba(140,80,200,0)" />
          </linearGradient>
        </defs>
        {/* Silk 1 — ribbon dài uốn gần top */}
        <path
          d="M -20,70 C 60,20 180,130 260,60 C 340,10 420,100 420,100 L 420,160 C 340,90 260,180 180,140 C 100,100 20,170 -20,130 Z"
          fill="url(#silk-top)"
        />
        {/* Leaf trái */}
        <path
          d="M -10,110 C 20,80 80,100 70,160 C 60,220 10,200 -10,170 Z"
          fill="url(#silk-side-left)"
        />
        {/* Leaf phải (bottom-right) */}
        <path
          d="M 420,340 C 390,310 330,330 340,390 C 350,440 400,420 420,400 Z"
          fill="url(#silk-side-right)"
        />
        {/* Leaf dưới trái */}
        <path
          d="M 10,380 C 40,330 100,350 90,400 L -10,400 C -10,400 -10,395 10,380 Z"
          fill="rgba(200,160,240,0.15)"
        />
      </svg>

      {/* Scattered sparkles — 4-point stars */}
      <svg
        aria-hidden="true"
        viewBox="0 0 400 600"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        {[
          { x: 48, y: 60, s: 1 },
          { x: 340, y: 110, s: 1.3 },
          { x: 300, y: 300, s: 0.9 },
          { x: 70, y: 340, s: 1.1 },
          { x: 240, y: 460, s: 1 },
          { x: 360, y: 520, s: 0.85 },
          { x: 30, y: 500, s: 0.9 },
        ].map((p, i) => (
          <g key={i} transform={`translate(${p.x} ${p.y}) scale(${p.s})`} opacity="0.55">
            <path
              d="M0,-8 L2,-2 L8,0 L2,2 L0,8 L-2,2 L-8,0 L-2,-2 Z"
              fill="rgba(255,250,235,0.85)"
            />
          </g>
        ))}
      </svg>
    </>
  );
}

/** Mini 4-point star cho divider giữa tên miền và tiêu đề. */
export function FourPointStar({ size = 10 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="-10 -10 20 20"
      width={size}
      height={size}
      style={{ color: "#F4EAFB" }}
    >
      <path d="M0,-8 L2,-2 L8,0 L2,2 L0,8 L-2,2 L-8,0 L-2,-2 Z" fill="currentColor" />
    </svg>
  );
}
