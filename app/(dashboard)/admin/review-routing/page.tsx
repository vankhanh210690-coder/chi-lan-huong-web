import { ShellPage } from "@/components/shell/shell-page";

export default function AdminReviewRoutingPage() {
  return (
    <ShellPage
      title="Điều phối duyệt"
      description="Chuyển bài giữa các giáo viên khi cần điều phối."
      purpose="Xem người duyệt hiện tại, chuyển sang người mới và ghi rõ lý do vào nhật ký."
      nextStep="Sẽ bàn giao ở sprint điều phối duyệt."
    />
  );
}
