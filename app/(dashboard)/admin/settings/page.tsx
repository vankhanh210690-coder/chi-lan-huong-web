import type { Metadata } from "next";

import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { Alert } from "@/components/ui/alert";
import { loadAllSettings, type LoadedSetting } from "@/lib/settings/queries";
import { SETTING_GROUP_LABELS, type SettingSchema } from "@/lib/settings/types";
import { SettingForm } from "./_components/setting-form";

export const metadata: Metadata = {
  title: "Cài đặt",
  robots: { index: false, follow: false },
};

export default async function AdminSettingsPage() {
  let settings: LoadedSetting[] = [];
  let loadError: string | null = null;
  try {
    settings = await loadAllSettings();
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Không tải được cài đặt.";
  }

  const groups = new Map<SettingSchema["group"], LoadedSetting[]>();
  for (const item of settings) {
    const g = item.schema.group;
    const list = groups.get(g) ?? [];
    list.push(item);
    groups.set(g, list);
  }

  return (
    <>
      <AdminPageHeader
        breadcrumb={<span>Cài đặt</span>}
        title="Cài đặt hệ thống"
        description="Cấu hình hiển thị, bảo trì và chính sách mặc định. Mỗi lần lưu được ghi vào nhật ký."
      />

      {loadError && (
        <div className="a-panel a-panel--pad">
          <Alert tone="danger" title="Không tải được cài đặt">
            <p>{loadError}</p>
            <p className="mt-1 text-[13px]">
              Có thể migration <code>20261203120000_system_settings.sql</code> chưa chạy trên môi
              trường hiện tại.
            </p>
          </Alert>
        </div>
      )}

      {!loadError && (
        <div className="flex flex-col gap-5">
          {Array.from(groups.entries()).map(([group, items]) => (
            <section key={group} aria-labelledby={`g-${group}`} className="a-panel a-panel--pad">
              <h2 id={`g-${group}`} className="a-panel__title">
                {SETTING_GROUP_LABELS[group]}
              </h2>
              <div className="flex flex-col divide-y" style={{ borderColor: "var(--a-border-cream)" }}>
                {items.map((item, idx) => (
                  <div key={item.schema.key} className={idx === 0 ? "pb-4" : "py-4"}>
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
          ))}
        </div>
      )}
    </>
  );
}
