import { AdminPageHeader } from "@/components/shell/admin-shell-v2";
import { ComingSoonPanel } from "../_components/coming-soon-panel";

export default function AdminRubricsPage() {
  return (
    <>
      <AdminPageHeader
        breadcrumb={<span>Rubric</span>}
        title="Rubric chấm bài"
        description="Phiên bản rubric chấm bài đã được duyệt và đang áp dụng."
      />
      <ComingSoonPanel
        purpose="Quản lý phiên bản rubric theo dạng bài; bài đã chấm giữ đúng phiên bản dùng lúc chấm."
        waitingFor="Module Nộp bài và Chấm bài. Rubric sẽ gắn với từng dạng bài (writing task 1 / task 2 / mix) và lưu phiên bản bất biến."
      />
    </>
  );
}
