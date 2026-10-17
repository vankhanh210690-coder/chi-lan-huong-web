import Image from "next/image";

interface LibraryHeroProps {
  title?: string;
  subtitle?: string;
  logoSrc?: string;
}

/**
 * Hero của Thư viện Học liệu (Codex S2C3.10).
 *
 * Thiết kế kế thừa mockup levienlanhuongk84.github.io: nền gradient tím,
 * logo LH ở giữa, tên website dưới logo, tiêu đề lớn "Học liệu Tiếng Anh".
 *
 * KHÔNG copy HTML/CSS từ GitHub Pages — chỉ kế thừa visual direction.
 * KHÔNG dùng ảnh làm background toàn màn hình.
 * KHÔNG dùng iframe.
 */
export function LibraryHero({
  title = "Học liệu Tiếng Anh",
  subtitle = "levienlanhuong.com",
  logoSrc = "/brand/logo.png",
}: LibraryHeroProps) {
  return (
    <header
      className="relative overflow-hidden rounded-[18px] p-6 sm:p-10 text-center"
      style={{
        background:
          "linear-gradient(135deg, var(--color-brand-navy) 0%, var(--color-brand-navy-active) 55%, var(--color-brand-navy-tint) 100%)",
      }}
    >
      <div className="relative mx-auto flex max-w-[520px] flex-col items-center gap-4">
        <div className="relative">
          <Image
            src={logoSrc}
            alt="Logo Lê Viên Lan Hương"
            width={120}
            height={120}
            priority
            className="h-24 w-auto sm:h-32"
          />
        </div>
        <p className="text-[13px] font-medium uppercase tracking-[0.2em] text-white/80">
          {subtitle}
        </p>
        <h1 className="text-[28px] font-bold leading-tight text-white sm:text-[36px]">{title}</h1>
      </div>
    </header>
  );
}
