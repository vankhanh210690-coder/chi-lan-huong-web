import type { ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";

interface ShellPageProps {
  title: string;
  description: string;
  purpose: string;
  nextStep?: string;
  children?: ReactNode;
}

export function ShellPage({ title, description, purpose, nextStep, children }: ShellPageProps) {
  return (
    <>
      <PageHeader title={title} description={description} />
      <Alert tone="info" title="Chức năng đang được hoàn thiện">
        <p>
          Mục đích: <span className="font-medium">{purpose}</span>
        </p>
        {nextStep && (
          <p className="mt-1">
            Việc tiếp theo: <span className="font-medium">{nextStep}</span>
          </p>
        )}
        <p className="mt-1 text-[color:var(--color-text-muted)]">
          Màn hình này chưa có dữ liệu thật. Nội dung nghiệp vụ sẽ được bàn giao ở sprint sau.
        </p>
      </Alert>
      {children && <div className="mt-6">{children}</div>}
    </>
  );
}
