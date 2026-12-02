/**
 * Decorative SVG overlays cho LibrarySidebarPane — họa tiết lá + tia sáng mềm
 * mại khớp mockup Dec-2026. Tất cả pure SVG, không raster, scale sạch mọi DPR.
 *
 * aria-hidden tuyệt đối — chỉ trang trí, không chứa thông tin.
 */

export function LibraryLeafDecorations() {
  return (
    <>
      {/* Top-right light flare */}
      <svg
        aria-hidden="true"
        viewBox="0 0 400 400"
        className="pointer-events-none absolute -right-20 -top-16 h-72 w-72 opacity-50"
      >
        <defs>
          <radialGradient id="light1" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.35)" />
            <stop offset="60%" stopColor="rgba(255,255,255,0.08)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0)" />
          </radialGradient>
        </defs>
        <circle cx="200" cy="200" r="200" fill="url(#light1)" />
      </svg>

      {/* Top-left soft leaves */}
      <svg
        aria-hidden="true"
        viewBox="0 0 200 200"
        className="pointer-events-none absolute -left-6 top-6 h-24 w-24 opacity-40"
      >
        <defs>
          <linearGradient id="leaf1" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(220,180,255,0.4)" />
            <stop offset="100%" stopColor="rgba(140,80,200,0)" />
          </linearGradient>
        </defs>
        <path d="M20,100 Q40,20 120,40 Q80,80 60,160 Q40,140 20,100 Z" fill="url(#leaf1)" />
        <path
          d="M50,120 Q80,60 150,80 Q110,110 90,180 Q60,160 50,120 Z"
          fill="rgba(200,160,255,0.2)"
        />
      </svg>

      {/* Mid-right wisp */}
      <svg
        aria-hidden="true"
        viewBox="0 0 300 200"
        className="pointer-events-none absolute right-0 top-1/3 h-32 w-48 opacity-35"
      >
        <defs>
          <linearGradient id="wisp1" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(255,255,255,0)" />
            <stop offset="50%" stopColor="rgba(220,200,255,0.3)" />
            <stop offset="100%" stopColor="rgba(180,140,230,0)" />
          </linearGradient>
        </defs>
        <path
          d="M0,100 Q80,40 160,80 Q240,120 300,60 L300,100 Q220,160 140,120 Q60,80 0,140 Z"
          fill="url(#wisp1)"
        />
      </svg>

      {/* Bottom-right leaves */}
      <svg
        aria-hidden="true"
        viewBox="0 0 200 200"
        className="pointer-events-none absolute -right-4 bottom-6 h-28 w-28 opacity-45"
      >
        <defs>
          <linearGradient id="leaf2" x1="100%" y1="100%" x2="0%" y2="0%">
            <stop offset="0%" stopColor="rgba(220,180,255,0.45)" />
            <stop offset="100%" stopColor="rgba(140,80,200,0)" />
          </linearGradient>
        </defs>
        <path d="M180,100 Q160,20 80,40 Q120,80 140,160 Q160,140 180,100 Z" fill="url(#leaf2)" />
        <path
          d="M150,130 Q120,70 50,90 Q90,120 110,190 Q140,170 150,130 Z"
          fill="rgba(200,160,255,0.22)"
        />
      </svg>

      {/* Scattered sparkles */}
      <svg
        aria-hidden="true"
        viewBox="0 0 400 600"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-50"
        preserveAspectRatio="xMidYMid slice"
      >
        {[
          [60, 40, 1.5],
          [340, 80, 2],
          [280, 180, 1.2],
          [80, 240, 1.8],
          [200, 360, 1.3],
          [360, 420, 2.2],
          [40, 480, 1.5],
          [240, 540, 1.6],
        ].map(([cx, cy, r], i) => (
          <g key={i}>
            <circle cx={cx} cy={cy} r={r} fill="rgba(255,255,255,0.8)" />
            <circle cx={cx} cy={cy} r={Number(r) * 2.4} fill="rgba(255,255,255,0.15)" />
          </g>
        ))}
      </svg>
    </>
  );
}
