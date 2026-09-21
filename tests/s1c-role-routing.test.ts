import { describe, it, expect } from "vitest";
import { homeForRole, canAccessRoute } from "@/lib/auth/redirect-role";
import type { Role } from "@/lib/auth/roles";

describe("homeForRole — mapping role → dashboard chính xác", () => {
  it("student → /student", () => {
    expect(homeForRole("student")).toBe("/student");
  });
  it("teacher → /teacher", () => {
    expect(homeForRole("teacher")).toBe("/teacher");
  });
  it("admin → /admin", () => {
    expect(homeForRole("admin")).toBe("/admin");
  });
});

describe("canAccessRoute — student chỉ vào /student/*", () => {
  it("student cho phép /student và mọi sub-route", () => {
    expect(canAccessRoute("student", "/student")).toBe(true);
    expect(canAccessRoute("student", "/student/assignments")).toBe(true);
    expect(canAccessRoute("student", "/student/progress")).toBe(true);
    expect(canAccessRoute("student", "/student/account")).toBe(true);
  });
  it("student KHÔNG được vào /teacher hoặc /admin", () => {
    expect(canAccessRoute("student", "/teacher")).toBe(false);
    expect(canAccessRoute("student", "/teacher/classes")).toBe(false);
    expect(canAccessRoute("student", "/admin")).toBe(false);
    expect(canAccessRoute("student", "/admin/accounts")).toBe(false);
  });
});

describe("canAccessRoute — teacher chỉ vào /teacher/*", () => {
  it("teacher cho phép /teacher và sub-routes", () => {
    expect(canAccessRoute("teacher", "/teacher")).toBe(true);
    expect(canAccessRoute("teacher", "/teacher/classes")).toBe(true);
    expect(canAccessRoute("teacher", "/teacher/review")).toBe(true);
  });
  it("teacher KHÔNG được vào /admin", () => {
    expect(canAccessRoute("teacher", "/admin")).toBe(false);
    expect(canAccessRoute("teacher", "/admin/audit-logs")).toBe(false);
  });
  it("teacher KHÔNG được vào /student", () => {
    expect(canAccessRoute("teacher", "/student")).toBe(false);
  });
});

describe("canAccessRoute — admin chỉ vào /admin/*", () => {
  it("admin cho phép /admin và sub-routes", () => {
    expect(canAccessRoute("admin", "/admin")).toBe(true);
    expect(canAccessRoute("admin", "/admin/accounts")).toBe(true);
    expect(canAccessRoute("admin", "/admin/audit-logs")).toBe(true);
  });
  it("admin KHÔNG được vào /student hoặc /teacher (giao diện tách bạch)", () => {
    expect(canAccessRoute("admin", "/student")).toBe(false);
    expect(canAccessRoute("admin", "/teacher")).toBe(false);
  });
});

describe("canAccessRoute — trang chủ / public cho mọi role", () => {
  it.each(["student", "teacher", "admin"] as Role[])("%s vào / được", (r) => {
    expect(canAccessRoute(r, "/")).toBe(true);
  });
});

describe("canAccessRoute — chặn prefix bug (Codex vòng 4 case bắt buộc)", () => {
  it("student KHÔNG được nhận /student-evil, /studentmalicious, /studentx/leak", () => {
    expect(canAccessRoute("student", "/student-evil")).toBe(false);
    expect(canAccessRoute("student", "/studentmalicious")).toBe(false);
    expect(canAccessRoute("student", "/studentx/leak")).toBe(false);
    expect(canAccessRoute("student", "/students")).toBe(false);
  });

  it("teacher KHÔNG được nhận /teacher-fake, /teacherxyz", () => {
    expect(canAccessRoute("teacher", "/teacher-fake")).toBe(false);
    expect(canAccessRoute("teacher", "/teacherxyz")).toBe(false);
    expect(canAccessRoute("teacher", "/teachers")).toBe(false);
  });

  it("admin KHÔNG được nhận /admin-panel, /administrator", () => {
    expect(canAccessRoute("admin", "/admin-panel")).toBe(false);
    expect(canAccessRoute("admin", "/administrator")).toBe(false);
    expect(canAccessRoute("admin", "/administration")).toBe(false);
  });
});

describe("canAccessRoute — tách query và hash trước khi so sánh", () => {
  it("query giữ nguyên hành vi (không ảnh hưởng path)", () => {
    expect(canAccessRoute("student", "/student?tab=all")).toBe(true);
    expect(canAccessRoute("student", "/student/assignments?filter=due")).toBe(true);
  });
  it("hash giữ nguyên hành vi", () => {
    expect(canAccessRoute("student", "/student#top")).toBe(true);
    expect(canAccessRoute("student", "/student/lessons#section-1")).toBe(true);
  });
  it("cross-role với query/hash vẫn bị từ chối", () => {
    expect(canAccessRoute("student", "/admin?tab=x")).toBe(false);
    expect(canAccessRoute("student", "/administrator?a=1")).toBe(false);
    expect(canAccessRoute("student", "/student-evil?a=1")).toBe(false);
    expect(canAccessRoute("student", "/student-evil#x")).toBe(false);
  });
});

describe("canAccessRoute — input không hợp lệ", () => {
  it("chuỗi rỗng → false", () => {
    expect(canAccessRoute("student", "")).toBe(false);
  });
});
