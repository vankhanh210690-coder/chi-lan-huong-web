# levienlanhuong.com — Hệ thống học và chấm chữa Writing nội bộ

Dự án riêng cho học viên của giáo viên **Lê Viên Lan Hương**. Dùng nội bộ, không mở
đăng ký tự do, không bán khoá học.

Tài liệu thiết kế đầy đủ ở thư mục [`docs/`](./docs/). Trạng thái hiện tại và các
quyết định được ghi trong [`PROJECT_STATUS.md`](./PROJECT_STATUS.md) và
[`DECISIONS.md`](./DECISIONS.md).

## Yêu cầu môi trường

- **Node.js 24 LTS Krypton** (khoá trong `.nvmrc`, hiện là `24.21.0`).
- **pnpm 12.4.2** (khoá trong `package.json` field `packageManager`, kích hoạt qua Corepack).

Cài với `nvm` và `corepack`:

```bash
nvm install --lts=krypton
nvm use
corepack enable
```

## Lệnh chính

```bash
pnpm install       # cài dependency
pnpm dev           # chạy Next.js dev server
pnpm build         # build production
pnpm lint          # ESLint
pnpm typecheck     # TypeScript strict
pnpm test          # Vitest smoke test
pnpm format:check  # Prettier check
pnpm format        # Prettier fix
```

## Biến môi trường

Copy `.env.example` sang `.env.local` và điền giá trị thật khi vào Sprint S1.
**Không commit** `.env.local` (đã trong `.gitignore`).

## Nguyên tắc quan trọng

- Xem [`docs/SECURITY.md`](./docs/SECURITY.md) cho ràng buộc bảo mật + tuân thủ NĐ 13/2023.
- Xem [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) cho kiến trúc.
- Xem [`docs/IMPLEMENTATION_PLAN.md`](./docs/IMPLEMENTATION_PLAN.md) cho lịch triển khai.

## Trạng thái

**Sprint hiện tại: S0** — Khởi tạo dự án. Chưa kết nối Supabase, chưa cài SDK AI,
chưa deploy. Xem `PROJECT_STATUS.md` để biết mốc gần nhất.
