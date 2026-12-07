import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";

import { AdminDraftNotice, AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { AdminIcon } from "@/components/shell/admin-icons";
import { Alert } from "@/components/ui/alert";
import {
  categoryCodeForNullProgram,
  getLibraryViewForCurrentUser,
  type LibraryCategory,
} from "@/lib/library/queries";
import { getReportOverview } from "@/lib/reports/queries";
import { loadAllSettings, type LoadedSetting } from "@/lib/settings/queries";
import type { SettingSchema } from "@/lib/settings/types";
import { EmptyState, InfoBar, StatusPill } from "../_components/admin-ui";
import { SettingForm } from "./_components/setting-form";

export const metadata: Metadata = {
  title: "Cài đặt",
  robots: { index: false, follow: false },
};

/**
 * Cài đặt hệ thống (V3 theo mockup cô Hương). Tab qua `?tab=`.
 *
 *  - Vai trò: 3 vai trò cố định + số tài khoản THẬT (chỉ đọc).
 *  - Giáo trình: giáo trình đang dùng = `lessons.program` + số bài THẬT
 *    (chỉ đọc). Form chỉnh sửa bị khoá — chưa có bảng giáo trình.
 *  - Dạng bài: chưa có dữ liệu → trạng thái trống, nút khoá.
 *  - Thông báo / Cảnh báo: khoá cấu hình THẬT trong `system_settings`, lưu
 *    qua `updateSettingAction` (upsert + audit log).
 */

const TABS = [
  { key: "vai-tro", label: "Vai trò" },
  { key: "giao-trinh", label: "Giáo trình" },
  { key: "dang-bai", label: "Dạng bài" },
  { key: "thong-bao", label: "Thông báo" },
  { key: "canh-bao", label: "Cảnh báo" },
] as const;

type TabKey = (typeof TABS)[number]["key"];
const DEFAULT_TAB: TabKey = "giao-trinh";

function parseTab(raw: string | string[] | undefined): TabKey {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return TABS.some((t) => t.key === v) ? (v as TabKey) : DEFAULT_TAB;
}

/** Nhóm khoá cấu hình thật hiển thị trong từng tab. */
const SETTING_PANELS: Record<
  "thong-bao" | "canh-bao",
  Array<{ group: SettingSchema["group"]; title: string; subtitle: string }>
> = {
  "thong-bao": [
    {
      group: "site",
      title: "Thông tin hiển thị & liên hệ",
      subtitle: "Tên, email hỗ trợ và khẩu hiệu mà học viên, giáo viên nhìn thấy.",
    },
  ],
  "canh-bao": [
    {
      group: "maintenance",
      title: "Chế độ bảo trì",
      subtitle: "Bật thông báo bảo trì cho học viên và giáo viên.",
    },
    {
      group: "policy",
      title: "Thời hạn duyệt bài",
      subtitle: "Mốc thời gian mặc định cho một lượt chấm bài.",
    },
  ],
};

interface PageProps {
  searchParams: Promise<{ tab?: string | string[] }>;
}

export default async function AdminSettingsPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const tab = parseTab(sp.tab);

  return (
    <>
      <AdminPageHeader
        showSite
        breadcrumb="Cài đặt"
        title="Cài đặt hệ thống"
        description="Thiết lập cấu hình vận hành chung"
      />

      <div className="flex flex-col gap-5 lg:gap-6">
        <nav className="a-tabs a-tabs--bar" aria-label="Nhóm cài đặt">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={t.key === DEFAULT_TAB ? "/admin/settings" : `/admin/settings?tab=${t.key}`}
              className="a-tab max-lg:!min-h-[36px] max-lg:!px-3 max-lg:!text-[13px]"
              aria-current={t.key === tab ? "page" : undefined}
              scroll={false}
            >
              {t.label}
            </Link>
          ))}
        </nav>

        {tab === "vai-tro" && <RolesTab />}
        {tab === "giao-trinh" && <ProgramsTab />}
        {tab === "dang-bai" && <ExerciseTypesTab />}
        {(tab === "thong-bao" || tab === "canh-bao") && <SettingsTab tab={tab} />}

        <InfoBar tone="lav">Các thay đổi cấu hình cần được kiểm tra trước khi áp dụng.</InfoBar>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- Vai trò */

const ROLES = [
  {
    key: "admin",
    label: "Quản trị",
    description: "Quản lý tài khoản, lớp, bài giảng, cài đặt và xem nhật ký hệ thống.",
  },
  {
    key: "teacher",
    label: "Giáo viên",
    description: "Dạy các lớp được phân công, dùng bài giảng được cấp và theo dõi học viên.",
  },
  {
    key: "student",
    label: "Học viên",
    description: "Học bài giảng được cấp quyền và làm bài tập của lớp.",
  },
] as const;

async function RolesTab() {
  let counts: Record<string, number> | null = null;
  try {
    const o = await getReportOverview();
    counts = { admin: o.profiles.admin, teacher: o.profiles.teacher, student: o.profiles.student };
  } catch {
    counts = null;
  }

  return (
    <section className="a-panel a-panel--pad" aria-labelledby="h-roles">
      <PanelTitle
        id="h-roles"
        title="Danh sách vai trò"
        subtitle="Vai trò được cố định trong hệ thống; số tài khoản cập nhật theo dữ liệu thật."
      />

      <div className="a-table-wrap hidden md:block">
        <table className="a-table">
          <thead>
            <tr>
              <th scope="col">Vai trò</th>
              <th scope="col">Quyền hạn</th>
              <th scope="col">Số tài khoản</th>
              <th scope="col">Trạng thái</th>
              <th scope="col">
                <span className="sr-only">Thao tác</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {ROLES.map((r) => (
              <tr key={r.key}>
                <td className="a-cell-strong whitespace-nowrap">{r.label}</td>
                <td className="text-[14px]">{r.description}</td>
                <td className="tabular-nums">
                  {counts ? counts[r.key].toLocaleString("vi-VN") : "—"}
                </td>
                <td>
                  <StatusPill tone="ok">Đang hoạt động</StatusPill>
                </td>
                <td className="text-right">
                  <DisabledEdit reason="Vai trò cố định, chưa hỗ trợ chỉnh sửa" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="m-0 flex list-none flex-col gap-3 p-0 md:hidden">
        {ROLES.map((r) => (
          <li key={r.key} className="a-card-item">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold">{r.label}</div>
                <p className="m-0 mt-0.5 text-[13px]">{r.description}</p>
                <div className="mt-1 text-[13px] tabular-nums">
                  Số tài khoản:{" "}
                  <span className="font-semibold">
                    {counts ? counts[r.key].toLocaleString("vi-VN") : "—"}
                  </span>
                </div>
                <div className="mt-1.5">
                  <StatusPill tone="ok">Đang hoạt động</StatusPill>
                </div>
              </div>
              <DisabledEdit reason="Vai trò cố định, chưa hỗ trợ chỉnh sửa" />
            </div>
          </li>
        ))}
      </ul>

      {!counts && <p className="a-help mt-3 mb-0">Không tải được số tài khoản theo vai trò.</p>}
    </section>
  );
}

/* ---------------------------------------------------------------- Giáo trình */

async function ProgramsTab() {
  let programs: LibraryCategory[] = [];
  try {
    programs = (await getLibraryViewForCurrentUser()).categories;
  } catch {
    programs = [];
  }

  return (
    <>
      <section className="a-panel a-panel--pad" aria-labelledby="h-programs">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <PanelTitle
            id="h-programs"
            title="Danh sách giáo trình"
            subtitle="Giáo trình đang dùng trong thư viện, tính theo trường “chương trình” của bài giảng đang hoạt động."
          />
          <button
            type="button"
            className="a-btn a-btn--primary"
            disabled
            title="Chưa hỗ trợ thêm giáo trình"
          >
            <AdminIcon name="plus" size={18} />
            Thêm giáo trình
          </button>
        </div>

        {programs.length === 0 ? (
          <EmptyState
            illustration="book"
            compact
            title="Chưa có dữ liệu"
            description="Giáo trình sẽ xuất hiện khi bài giảng được gán chương trình."
          />
        ) : (
          <>
            <div className="a-table-wrap hidden md:block">
              <table className="a-table">
                <thead>
                  <tr>
                    <th scope="col">Tên giáo trình</th>
                    <th scope="col">Mô tả</th>
                    <th scope="col">Số bài giảng</th>
                    <th scope="col">Trạng thái</th>
                    <th scope="col">
                      <span className="sr-only">Thao tác</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {programs.map((p) => (
                    <tr key={p.code}>
                      <td className="a-cell-strong">{p.display_name}</td>
                      <td className="a-muted text-[14px]">Chưa có mô tả</td>
                      <td className="tabular-nums">{p.count.toLocaleString("vi-VN")}</td>
                      <td>
                        <ProgramStatus program={p} />
                      </td>
                      <td className="text-right">
                        <DisabledEdit reason="Chưa hỗ trợ chỉnh sửa giáo trình" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="m-0 flex list-none flex-col gap-3 p-0 md:hidden">
              {programs.map((p) => (
                <li key={p.code} className="a-card-item">
                  <div className="font-semibold">{p.display_name}</div>
                  <div className="text-[13px] tabular-nums">
                    {p.count.toLocaleString("vi-VN")} bài giảng ·{" "}
                    <span className="a-muted">Chưa có mô tả</span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-3">
                    <ProgramStatus program={p} />
                    <DisabledEdit reason="Chưa hỗ trợ chỉnh sửa giáo trình" />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="a-panel a-panel--pad" aria-labelledby="h-program-edit">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <PanelTitle
            id="h-program-edit"
            title="Chỉnh sửa giáo trình"
            subtitle="Cập nhật thông tin giáo trình đã chọn."
          />
          <AdminDraftNotice />
        </div>

        <div>
          <fieldset disabled aria-describedby="program-edit-note" className="m-0 border-0 p-0">
            <legend className="sr-only">Thông tin giáo trình (chưa khả dụng)</legend>
            <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
              <div>
                <label htmlFor="program-name" className="a-label">
                  Tên giáo trình<span className="a-req">*</span>
                </label>
                <input
                  id="program-name"
                  type="text"
                  className="a-field"
                  placeholder="Chọn giáo trình"
                />
              </div>
              <div className="lg:row-span-2">
                <label htmlFor="program-desc" className="a-label">
                  Mô tả<span className="a-req">*</span>
                </label>
                <textarea id="program-desc" className="a-field" rows={3} />
              </div>
              <label htmlFor="program-active" className="flex items-start gap-3">
                <input id="program-active" type="checkbox" className="a-check mt-0.5" />
                <span>
                  <span className="block text-[15px] font-semibold">Đang hoạt động</span>
                  <span className="a-help block">
                    Cho phép sử dụng giáo trình này trong hệ thống.
                  </span>
                </span>
              </label>
            </div>
            <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button type="button" className="a-btn a-btn--secondary">
                Hủy
              </button>
              <button type="button" className="a-btn a-btn--primary">
                Lưu thay đổi
              </button>
            </div>
          </fieldset>
        </div>
        <p id="program-edit-note" className="a-help mt-3 mb-0">
          Chưa có bảng quản lý giáo trình riêng. Tên giáo trình hiện lấy từ trường “chương trình”
          của từng bài giảng — đổi tại{" "}
          <Link href="/admin/lessons" className="a-link">
            Bài giảng
          </Link>
          .
        </p>
      </section>
    </>
  );
}

/* ---------------------------------------------------------------- Dạng bài */

function ExerciseTypesTab() {
  return (
    <section className="a-panel a-panel--pad" aria-labelledby="h-types">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <PanelTitle
          id="h-types"
          title="Danh sách dạng bài"
          subtitle="Các dạng bài dùng khi giao bài tập và chấm điểm."
        />
        <button
          type="button"
          className="a-btn a-btn--primary"
          disabled
          title="Chưa hỗ trợ thêm dạng bài"
        >
          <AdminIcon name="plus" size={18} />
          Thêm dạng bài
        </button>
      </div>
      <div className="mb-4">
        <AdminDraftNotice />
      </div>
      <div className="a-table-wrap hidden md:block">
        <table className="a-table">
          <thead>
            <tr>
              <th scope="col">Tên dạng bài</th>
              <th scope="col">Mô tả</th>
              <th scope="col">Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colSpan={3}>
                <EmptyState illustration="clipboard" compact title="Chưa có dữ liệu" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="md:hidden">
        <EmptyState illustration="clipboard" compact title="Chưa có dữ liệu" />
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Thông báo / Cảnh báo */

async function SettingsTab({ tab }: { tab: "thong-bao" | "canh-bao" }) {
  let settings: LoadedSetting[] = [];
  let loadError: string | null = null;
  try {
    settings = await loadAllSettings();
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Không tải được cài đặt.";
  }

  if (loadError) {
    return (
      <div className="a-panel a-panel--pad">
        <Alert tone="danger" title="Không tải được cài đặt">
          <p>{loadError}</p>
          <p className="mt-1 text-[13px]">
            Có thể migration <code>20261203120000_system_settings.sql</code> chưa chạy trên môi
            trường hiện tại.
          </p>
        </Alert>
      </div>
    );
  }

  return (
    <>
      {SETTING_PANELS[tab].map((panel) => {
        const items = settings.filter((s) => s.schema.group === panel.group);
        if (items.length === 0) return null;
        const hid = `h-settings-${panel.group}`;
        return (
          <section key={panel.group} className="a-panel a-panel--pad" aria-labelledby={hid}>
            <PanelTitle id={hid} title={panel.title} subtitle={panel.subtitle} />
            <div className="flex flex-col">
              {items.map((item, idx) => (
                <div
                  key={item.schema.key}
                  className={
                    idx === 0
                      ? "pb-5"
                      : "border-t border-[color:var(--a-border-cream)] py-5 last:pb-0"
                  }
                >
                  <SettingForm
                    schema={item.schema}
                    currentValue={item.value}
                    updatedAt={item.updatedAt}
                    updatedByName={item.updatedByName}
                  />
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

/* ---------------------------------------------------------------- helpers */

function PanelTitle({ id, title, subtitle }: { id: string; title: string; subtitle?: ReactNode }) {
  return (
    <div className="min-w-0">
      <h2 id={id} className="a-panel__title">
        {title}
      </h2>
      {subtitle && <p className="a-panel__subtitle">{subtitle}</p>}
    </div>
  );
}

function ProgramStatus({ program }: { program: LibraryCategory }) {
  return program.code === categoryCodeForNullProgram ? (
    <StatusPill tone="muted">Bài chưa gán giáo trình</StatusPill>
  ) : (
    <StatusPill tone="ok">Đang hoạt động</StatusPill>
  );
}

function DisabledEdit({ reason }: { reason: string }) {
  return (
    <button type="button" className="a-btn a-btn--secondary a-btn--sm" disabled title={reason}>
      <AdminIcon name="pencil" size={16} />
      Chỉnh sửa
    </button>
  );
}
