import { describe, it, expect } from "vitest";
import { safeRedirect, safeRedirectForRole } from "@/lib/auth/safe-redirect";

const FALLBACK = "/student";

describe("safeRedirect — chỉ cho phép đường dẫn nội bộ tuyệt đối", () => {
  it("giữ nguyên đường dẫn tương đối bắt đầu bằng /", () => {
    expect(safeRedirect("/student/assignments", FALLBACK)).toBe("/student/assignments");
    expect(safeRedirect("/teacher/review", FALLBACK)).toBe("/teacher/review");
  });

  it("chấp nhận query string trên đường dẫn nội bộ", () => {
    expect(safeRedirect("/admin/accounts?tab=teachers", FALLBACK)).toBe(
      "/admin/accounts?tab=teachers",
    );
  });

  it("chặn đường dẫn protocol-relative //evil.com", () => {
    expect(safeRedirect("//evil.com/steal", FALLBACK)).toBe(FALLBACK);
  });

  it("chặn URL tuyệt đối http/https", () => {
    expect(safeRedirect("http://evil.com/", FALLBACK)).toBe(FALLBACK);
    expect(safeRedirect("https://evil.com/x", FALLBACK)).toBe(FALLBACK);
  });

  it("chặn scheme javascript:, data:, file:, mailto:", () => {
    expect(safeRedirect("javascript:alert(1)", FALLBACK)).toBe(FALLBACK);
    expect(safeRedirect("data:text/html,<script>", FALLBACK)).toBe(FALLBACK);
    expect(safeRedirect("file:///etc/passwd", FALLBACK)).toBe(FALLBACK);
    expect(safeRedirect("mailto:a@b.com", FALLBACK)).toBe(FALLBACK);
  });

  it("chặn khi có backslash (Windows/newline attack)", () => {
    expect(safeRedirect("/\\evil.com", FALLBACK)).toBe(FALLBACK);
    expect(safeRedirect("\\evil.com", FALLBACK)).toBe(FALLBACK);
    expect(safeRedirect("/foo\\bar", FALLBACK)).toBe(FALLBACK);
  });

  it("chặn control char (CR, LF, NUL, TAB)", () => {
    expect(safeRedirect("/foo\r\nSet-Cookie:bad", FALLBACK)).toBe(FALLBACK);
    expect(safeRedirect("/foo\0bar", FALLBACK)).toBe(FALLBACK);
    expect(safeRedirect("/foo\nbar", FALLBACK)).toBe(FALLBACK);
    expect(safeRedirect("/foo\tbar", FALLBACK)).toBe(FALLBACK);
  });

  it("chặn khi rỗng/null/undefined/không phải string", () => {
    expect(safeRedirect(null, FALLBACK)).toBe(FALLBACK);
    expect(safeRedirect(undefined, FALLBACK)).toBe(FALLBACK);
    expect(safeRedirect("", FALLBACK)).toBe(FALLBACK);
  });

  it("chặn đường tương đối không có / dẫn đầu (relative-only)", () => {
    expect(safeRedirect("foo", FALLBACK)).toBe(FALLBACK);
    expect(safeRedirect("./foo", FALLBACK)).toBe(FALLBACK);
    expect(safeRedirect("../foo", FALLBACK)).toBe(FALLBACK);
  });

  it("chặn URL cực dài > 512 ký tự", () => {
    const long = "/" + "a".repeat(600);
    expect(safeRedirect(long, FALLBACK)).toBe(FALLBACK);
  });
});

describe("safeRedirectForRole — chấp nhận đúng vùng role", () => {
  it("student → /student và sub-route được chấp nhận", () => {
    expect(safeRedirectForRole("/student", "student")).toBe("/student");
    expect(safeRedirectForRole("/student/assignments", "student")).toBe("/student/assignments");
    expect(safeRedirectForRole("/student/account?tab=info", "student")).toBe(
      "/student/account?tab=info",
    );
  });

  it("teacher chỉ vào /teacher/*", () => {
    expect(safeRedirectForRole("/teacher", "teacher")).toBe("/teacher");
    expect(safeRedirectForRole("/teacher/classes", "teacher")).toBe("/teacher/classes");
  });

  it("admin chỉ vào /admin/*", () => {
    expect(safeRedirectForRole("/admin", "admin")).toBe("/admin");
    expect(safeRedirectForRole("/admin/audit-logs", "admin")).toBe("/admin/audit-logs");
  });

  it("fallback custom được dùng khi input không hợp lệ", () => {
    expect(safeRedirectForRole("/admin", "student", "/student/account")).toBe("/student/account");
    expect(safeRedirectForRole(null, "teacher", "/teacher/review")).toBe("/teacher/review");
  });
});

describe("safeRedirectForRole — chặn prefix bug (student-evil)", () => {
  it("student KHÔNG được nhận /student-evil (Codex vòng 3 case bắt buộc)", () => {
    expect(safeRedirectForRole("/student-evil", "student")).toBe("/student");
    expect(safeRedirectForRole("/studentmalicious", "student")).toBe("/student");
    expect(safeRedirectForRole("/studentx/leak", "student")).toBe("/student");
  });

  it("teacher-fake không được nhận cho teacher", () => {
    expect(safeRedirectForRole("/teacher-fake", "teacher")).toBe("/teacher");
    expect(safeRedirectForRole("/teacherxyz", "teacher")).toBe("/teacher");
  });

  it("admin-panel không được nhận cho admin", () => {
    expect(safeRedirectForRole("/admin-panel", "admin")).toBe("/admin");
    expect(safeRedirectForRole("/administrator", "admin")).toBe("/admin");
  });
});

describe("safeRedirectForRole — chặn path traversal (Codex vòng 3 case bắt buộc)", () => {
  it("dot segment `..` bị WHATWG URL chuẩn hoá → chặn cross-role", () => {
    // `/student/../admin` normalize → `/admin` → student không match /admin
    expect(safeRedirectForRole("/student/../admin", "student")).toBe("/student");
    // Ngược lại — teacher không được vào admin qua ..
    expect(safeRedirectForRole("/teacher/../admin", "teacher")).toBe("/teacher");
    // Admin có thể "traversal" nhưng kết quả vẫn phải thuộc /admin
    expect(safeRedirectForRole("/admin/../admin/audit-logs", "admin")).toBe("/admin/audit-logs");
  });

  it("percent-encoded dot segment `%2e%2e` bị reject (case-insensitive)", () => {
    expect(safeRedirectForRole("/student/%2e%2e/admin", "student")).toBe("/student");
    expect(safeRedirectForRole("/student/%2E%2E/admin", "student")).toBe("/student");
    expect(safeRedirectForRole("/student/%2e/admin", "student")).toBe("/student");
  });

  it("encoded backslash `%5c` trong path bị reject", () => {
    expect(safeRedirectForRole("/student/%5c../admin", "student")).toBe("/student");
    expect(safeRedirectForRole("/student/%5C../admin", "student")).toBe("/student");
  });

  it("encoded slash `%2f` trong path bị reject", () => {
    expect(safeRedirectForRole("/student%2f..%2fadmin", "student")).toBe("/student");
  });

  it("bất kỳ percent-encoding nào trong path đều bị reject cho S1C", () => {
    expect(safeRedirectForRole("/student/%41", "student")).toBe("/student");
    expect(safeRedirectForRole("/student/foo%20bar", "student")).toBe("/student");
  });

  it("percent-encoding trong query KHÔNG bị reject (query hợp pháp có %)", () => {
    // `%20` trong query là hợp lệ.
    expect(safeRedirectForRole("/student/assignments?q=hello%20world", "student")).toBe(
      "/student/assignments?q=hello%20world",
    );
  });
});

describe("safeRedirectForRole — chặn open redirect trước khi kiểm role", () => {
  it("//evil.example → fallback", () => {
    expect(safeRedirectForRole("//evil.example", "student")).toBe("/student");
    expect(safeRedirectForRole("//evil.example/student", "student")).toBe("/student");
  });

  it("URL tuyệt đối bị chặn", () => {
    expect(safeRedirectForRole("https://evil.example", "student")).toBe("/student");
    expect(safeRedirectForRole("http://evil.example/student", "student")).toBe("/student");
  });

  it("backslash / control char / scheme khác bị chặn", () => {
    expect(safeRedirectForRole("/\\student", "student")).toBe("/student");
    expect(safeRedirectForRole("javascript:alert(1)", "student")).toBe("/student");
    expect(safeRedirectForRole("data:text/html", "student")).toBe("/student");
  });

  it("chặn quay lại /login (không thuộc khu vực role)", () => {
    expect(safeRedirectForRole("/login", "student")).toBe("/student");
    expect(safeRedirectForRole("/login", "admin")).toBe("/admin");
  });

  it("chặn student vào /admin, /teacher", () => {
    expect(safeRedirectForRole("/admin", "student")).toBe("/student");
    expect(safeRedirectForRole("/admin/accounts", "student")).toBe("/student");
    expect(safeRedirectForRole("/teacher/review", "student")).toBe("/student");
  });

  it("chặn teacher vào /admin và /student", () => {
    expect(safeRedirectForRole("/admin", "teacher")).toBe("/teacher");
    expect(safeRedirectForRole("/student", "teacher")).toBe("/teacher");
  });

  it("chặn admin vào /teacher và /student (giao diện tách bạch)", () => {
    expect(safeRedirectForRole("/student", "admin")).toBe("/admin");
    expect(safeRedirectForRole("/teacher", "admin")).toBe("/admin");
  });
});

describe("safeRedirectForRole — giữ query/hash hợp lệ sau normalize", () => {
  it("query được giữ nguyên", () => {
    expect(safeRedirectForRole("/student/assignments?tab=all", "student")).toBe(
      "/student/assignments?tab=all",
    );
  });

  it("hash được giữ nguyên", () => {
    expect(safeRedirectForRole("/student/lessons#section-1", "student")).toBe(
      "/student/lessons#section-1",
    );
  });

  it("cả query + hash", () => {
    expect(safeRedirectForRole("/student/progress?range=7d#chart", "student")).toBe(
      "/student/progress?range=7d#chart",
    );
  });
});
