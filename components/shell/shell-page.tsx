import type { ReactNode } from "react";
import { AdminIcon } from "./admin-icons";
import { AdminNotice, AdminPageHeader } from "./admin-shell-v2";

interface ShellPageProps {
  title: string;
  description: string;
  purpose: string;
  nextStep?: string;
  children?: ReactNode;
}

/**
 * Trang chưa có chức năng thật (học viên / giáo viên) — skin V3: tiêu đề
 * trên nền lụa tím, dải vàng "đang hoàn thiện", panel kem mô tả màn hình.
 */
export function ShellPage({ title, description, purpose, nextStep, children }: ShellPageProps) {
  return (
    <>
      <AdminPageHeader
        title={title}
        description={description}
        notice={
          <AdminNotice icon="info" inline>
            Chức năng đang được hoàn thiện
          </AdminNotice>
        }
      />
      <section className="a-panel a-panel--pad" aria-labelledby="shell-page-purpose">
        <div className="flex items-start gap-4">
          <span className="a-tile-icon" aria-hidden="true">
            <AdminIcon name="layers" size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="shell-page-purpose" className="a-panel__title">
              Màn hình này sẽ có gì
            </h2>
            <p className="mt-2 text-[15px] leading-relaxed">{purpose}</p>
            {nextStep && (
              <p className="mt-3 text-[15px]">
                <span className="font-semibold">Việc tiếp theo:</span> {nextStep}
              </p>
            )}
            <p className="a-muted mt-3 text-[14px]">
              Màn hình này chưa có dữ liệu thật. Nội dung nghiệp vụ sẽ được bàn giao ở sprint sau.
            </p>
          </div>
        </div>
      </section>
      {children && <div className="mt-6">{children}</div>}
    </>
  );
}
