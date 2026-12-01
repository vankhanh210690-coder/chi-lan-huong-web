/**
 * S2C3.12 Day 2-01 — pure helpers: roster parser + password gen.
 */
import { describe, expect, it } from "vitest";

import {
  generateInitialPassword,
  parseRosterText,
  provisionedRowsToCsv,
  type ProvisionedRow,
} from "@/lib/students/bulk-provision";

describe("parseRosterText — happy path", () => {
  it("parses 3 rows with full_name, email, student_code", () => {
    const input = [
      "Nguyễn Văn A, nva@example.com, A1",
      "Trần Thị B, ttb@example.com, A2",
      "Lê Quốc C, lqc@example.com, B9",
    ].join("\n");

    const { rows, errors } = parseRosterText(input);
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual({
      full_name: "Nguyễn Văn A",
      email: "nva@example.com",
      student_code: "A1",
    });
    expect(rows[2].student_code).toBe("B9");
  });

  it("supports rows without student_code", () => {
    const input = "Alice, alice@example.com";
    const { rows, errors } = parseRosterText(input);
    expect(errors).toEqual([]);
    expect(rows).toEqual([{ full_name: "Alice", email: "alice@example.com", student_code: null }]);
  });

  it("skips empty lines and `#` comments", () => {
    const input = ["# Danh sách CK1-51", "", "Nguyễn A, a@x.com, A1", "   ", "# cuối"].join("\n");
    const { rows, errors } = parseRosterText(input);
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(1);
  });

  it("handles full_name chứa phẩy (vd. 'Trần, Hoàng')", () => {
    const input = "Trần, Hoàng A, trh@example.com, A1";
    const { rows, errors } = parseRosterText(input);
    expect(errors).toEqual([]);
    expect(rows[0].full_name).toBe("Trần, Hoàng A");
    expect(rows[0].email).toBe("trh@example.com");
    expect(rows[0].student_code).toBe("A1");
  });

  it("lowercases email", () => {
    const { rows } = parseRosterText("A, HELLO@Example.COM, A1");
    expect(rows[0].email).toBe("hello@example.com");
  });

  it("uppercases student_code", () => {
    const { rows } = parseRosterText("A, a@x.com, a1");
    expect(rows[0].student_code).toBe("A1");
  });
});

describe("parseRosterText — error cases", () => {
  it("empty input → error kind='empty'", () => {
    const { rows, errors } = parseRosterText("");
    expect(rows).toEqual([]);
    expect(errors[0]).toMatchObject({ kind: "empty" });
  });

  it("row thiếu cột → error kind='invalid_row'", () => {
    const { errors } = parseRosterText("JustName");
    expect(errors[0]).toMatchObject({
      kind: "invalid_row",
      reason: expect.stringContaining("2 cột"),
    });
  });

  it("email không hợp lệ → error kind='invalid_row'", () => {
    const { errors } = parseRosterText("Alice, not-an-email, A1");
    expect(errors[0]).toMatchObject({ kind: "invalid_row" });
    expect(errors[0]).toHaveProperty("reason", expect.stringContaining("Email"));
  });

  it("student_code sai định dạng → error", () => {
    const { errors } = parseRosterText("Alice, a@x.com, 99A");
    expect(errors[0]).toMatchObject({ kind: "invalid_row" });
    expect(errors[0]).toHaveProperty("reason", expect.stringContaining("Mã học viên"));
  });

  it("họ tên quá 150 ký tự → error", () => {
    const longName = "X".repeat(151);
    const { errors } = parseRosterText(`${longName}, a@x.com, A1`);
    expect(errors[0]).toMatchObject({
      kind: "invalid_row",
      reason: expect.stringContaining("150 ký tự"),
    });
  });

  it("email lặp (case-insensitive) → error kind='duplicate_email'", () => {
    const input = ["A, dup@x.com, A1", "B, DUP@x.com, A2"].join("\n");
    const { rows, errors } = parseRosterText(input);
    expect(rows).toHaveLength(1);
    expect(errors.some((e) => e.kind === "duplicate_email")).toBe(true);
  });

  it("student_code lặp → error kind='duplicate_student_code'", () => {
    const input = ["A, a@x.com, A1", "B, b@x.com, A1"].join("\n");
    const { rows, errors } = parseRosterText(input);
    expect(rows).toHaveLength(1);
    expect(errors.some((e) => e.kind === "duplicate_student_code")).toBe(true);
  });

  it("1-based lineNumber khớp dòng trong raw input", () => {
    const input = ["Alice, alice@x.com, A1", "not-two-cols", "C, c@x.com, A3"].join("\n");
    const { errors } = parseRosterText(input);
    const invalid = errors.find((e) => e.kind === "invalid_row");
    expect(invalid).toMatchObject({ lineNumber: 2 });
  });
});

describe("generateInitialPassword", () => {
  it("prefix `Hv-` + 7 chars từ charset an toàn", () => {
    for (let i = 0; i < 100; i += 1) {
      const p = generateInitialPassword();
      expect(p).toMatch(/^Hv-[A-HJ-NP-Za-hj-km-np-z2-9]{7}$/);
      // không có 0/O/o, 1/I/l
      expect(p).not.toMatch(/[0O1Il]/);
    }
  });

  it("không trùng lặp qua 1000 lượt", () => {
    const set = new Set<string>();
    for (let i = 0; i < 1000; i += 1) set.add(generateInitialPassword());
    expect(set.size).toBe(1000);
  });
});

describe("provisionedRowsToCsv", () => {
  it("escapes commas, newlines, and quotes", () => {
    const rows: ProvisionedRow[] = [
      {
        full_name: 'Trần, "A"',
        email: "a@x.com",
        password: "Hv-ABC2DEF",
        student_code: "A1",
        status: "success",
      },
    ];
    const csv = provisionedRowsToCsv(rows);
    expect(csv).toContain('"Trần, ""A"""');
    expect(csv).toContain("a@x.com");
    expect(csv).toContain("Hv-ABC2DEF");
  });

  it("ẩn mật khẩu khi status != success", () => {
    const rows: ProvisionedRow[] = [
      {
        full_name: "B",
        email: "b@x.com",
        password: "secret",
        student_code: null,
        status: "duplicate_email",
        error_message: "đã tồn tại",
      },
    ];
    const csv = provisionedRowsToCsv(rows);
    expect(csv).not.toContain("secret");
    expect(csv).toContain("Email đã tồn tại");
  });

  it("có BOM UTF-8 header", () => {
    const csv = provisionedRowsToCsv([]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
  });
});
