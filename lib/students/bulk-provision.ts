/**
 * Bulk provisioning học viên — pure helpers (parse + password gen).
 *
 * Phần tạo auth user + membership nằm trong server action
 * `bulkProvisionStudentsAction` (`app/(dashboard)/admin/classes/[classId]/
 * bulk-provision/actions.ts`). File này chỉ chứa logic KHÔNG đụng Supabase/
 * mạng để test được ở Node.
 */

import { randomBytes } from "node:crypto";

/* ---------------------------------------------- Row shape */

export interface RosterInputRow {
  full_name: string;
  email: string;
  student_code: string | null;
}

export type RosterParseError =
  | { kind: "empty"; message: string }
  | { kind: "duplicate_email"; emails: string[]; message: string }
  | { kind: "duplicate_student_code"; codes: string[]; message: string }
  | { kind: "invalid_row"; lineNumber: number; raw: string; reason: string };

export interface RosterParseResult {
  rows: RosterInputRow[];
  errors: RosterParseError[];
}

/* ---------------------------------------------- Email + code validation */

// RFC 5322 "practical" regex — chấp nhận hầu hết email thực tế, chặn space + 2+ @.
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const STUDENT_CODE_RE = /^[A-Z][0-9]{1,9}$/;
const FULL_NAME_MAX = 150;

/* ---------------------------------------------- Parse */

/**
 * Parse textarea CSV-style: mỗi dòng 2-3 field tách bằng phẩy
 *   `<full_name>, <email>[, <student_code>]`
 *
 * - Bỏ dòng trống + dòng bắt đầu bằng `#`.
 * - Trim + validate email + student_code regex.
 * - Dedup email (case-insensitive) + student_code (uppercase).
 * - Trả về {rows, errors}: errors có lineNumber (1-based) để UI highlight.
 */
export function parseRosterText(raw: string): RosterParseResult {
  const errors: RosterParseError[] = [];
  const rows: RosterInputRow[] = [];
  const seenEmails = new Set<string>();
  const seenCodes = new Set<string>();
  const dupEmails = new Set<string>();
  const dupCodes = new Set<string>();

  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const lineNumber = i + 1;
    const line = lines[i].trim();
    if (!line || line.startsWith("#")) continue;

    // Split tối đa 3 field. Full_name có thể chứa phẩy → ta chỉ tách 2 lần
    // từ cuối: email là field cuối (hoặc kế cuối nếu có student_code).
    const parts = line.split(",").map((p) => p.trim());
    if (parts.length < 2) {
      errors.push({
        kind: "invalid_row",
        lineNumber,
        raw: line,
        reason: "Cần ít nhất 2 cột: họ tên, email.",
      });
      continue;
    }

    let fullName: string;
    let email: string;
    let studentCode: string | null;

    if (parts.length >= 3) {
      // Nhận diện cột theo vị trí email. Full_name có thể chứa phẩy nên
      // phải suy từ phía phải:
      //   - Nếu field kế cuối là email → 3-col mode: [name..., email, code]
      //   - Else nếu field cuối là email → 2-col mode có phẩy trong tên
      //   - Else → không tìm thấy email hợp lệ ở 2 vị trí dự đoán → báo lỗi
      const last = parts[parts.length - 1];
      const secondLast = parts[parts.length - 2];
      if (EMAIL_RE.test(secondLast)) {
        email = secondLast;
        studentCode = last.toUpperCase();
        fullName = parts
          .slice(0, parts.length - 2)
          .join(", ")
          .trim();
      } else if (EMAIL_RE.test(last)) {
        email = last;
        studentCode = null;
        fullName = parts
          .slice(0, parts.length - 1)
          .join(", ")
          .trim();
      } else {
        errors.push({
          kind: "invalid_row",
          lineNumber,
          raw: line,
          reason: `Email không nhận diện được ở cột cuối hoặc cột kế cuối.`,
        });
        continue;
      }
    } else {
      fullName = parts[0];
      email = parts[1];
      studentCode = null;
    }

    if (!fullName) {
      errors.push({
        kind: "invalid_row",
        lineNumber,
        raw: line,
        reason: "Thiếu họ tên.",
      });
      continue;
    }
    if (fullName.length > FULL_NAME_MAX) {
      errors.push({
        kind: "invalid_row",
        lineNumber,
        raw: line,
        reason: `Họ tên tối đa ${FULL_NAME_MAX} ký tự.`,
      });
      continue;
    }
    if (!EMAIL_RE.test(email)) {
      errors.push({
        kind: "invalid_row",
        lineNumber,
        raw: line,
        reason: `Email không hợp lệ: '${email}'.`,
      });
      continue;
    }
    if (studentCode && !STUDENT_CODE_RE.test(studentCode)) {
      errors.push({
        kind: "invalid_row",
        lineNumber,
        raw: line,
        reason: `Mã học viên '${studentCode}' sai định dạng (ví dụ A1, B9).`,
      });
      continue;
    }

    const emailLower = email.toLowerCase();
    if (seenEmails.has(emailLower)) {
      dupEmails.add(emailLower);
      continue;
    }
    seenEmails.add(emailLower);

    if (studentCode) {
      if (seenCodes.has(studentCode)) {
        dupCodes.add(studentCode);
        continue;
      }
      seenCodes.add(studentCode);
    }

    rows.push({ full_name: fullName, email: emailLower, student_code: studentCode });
  }

  if (rows.length === 0 && errors.length === 0) {
    errors.push({ kind: "empty", message: "Danh sách rỗng." });
  }

  if (dupEmails.size > 0) {
    errors.push({
      kind: "duplicate_email",
      emails: Array.from(dupEmails),
      message: `Email lặp: ${Array.from(dupEmails).join(", ")}.`,
    });
  }
  if (dupCodes.size > 0) {
    errors.push({
      kind: "duplicate_student_code",
      codes: Array.from(dupCodes),
      message: `Mã học viên lặp: ${Array.from(dupCodes).join(", ")}.`,
    });
  }

  return { rows, errors };
}

/* ---------------------------------------------- Password gen */

/**
 * Charset tránh ký tự gây nhầm lẫn khi đọc/nhập tay:
 * bỏ 0 O o, 1 I l, dấu phụ, ký tự đặc biệt khó gõ trên bàn phím Việt.
 */
const PASSWORD_CHARSET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";

/**
 * Sinh mật khẩu một lần kiểu `Hv-ABC2DEF`:
 *  - prefix `Hv-` giúp phân biệt mật khẩu tự sinh (học viên biết là tạm thời).
 *  - 7 ký tự random từ 54-ký tự charset (~2^40 entropy) — đủ cho one-time.
 *  - Không có char gây nhầm 0/O, 1/I/l.
 *  - Dùng `crypto.randomBytes` (CSPRNG) — KHÔNG `Math.random`.
 *  - Modulo bias 256 % 54 = 40 → tỉ lệ bias <1%; bù bằng việc đọc dư byte
 *    (chỉ dùng byte < 54 * floor(256/54) = 216).
 */
export function generateInitialPassword(): string {
  const needed = 7;
  const chars: string[] = [];
  const MAX = Math.floor(256 / PASSWORD_CHARSET.length) * PASSWORD_CHARSET.length; // 216
  while (chars.length < needed) {
    const buf = randomBytes(needed * 2); // dư để chống reject
    for (let i = 0; i < buf.length && chars.length < needed; i += 1) {
      const b = buf[i];
      if (b < MAX) chars.push(PASSWORD_CHARSET[b % PASSWORD_CHARSET.length]);
    }
  }
  return `Hv-${chars.join("")}`;
}

/* ---------------------------------------------- CSV export */

/**
 * Format roster result thành CSV để admin download/share qua Zalo cô Hương.
 * Header cố định, encoding UTF-8 BOM để Excel mở không lỗi tiếng Việt.
 */
export interface ProvisionedRow {
  full_name: string;
  email: string;
  password: string;
  student_code: string | null;
  status: "success" | "duplicate_email" | "auth_error" | "membership_error";
  error_message?: string;
}

export function provisionedRowsToCsv(rows: ProvisionedRow[]): string {
  const header = ["Họ tên", "Email", "Mật khẩu ban đầu", "Mã HV", "Trạng thái", "Ghi chú"];
  const body = rows.map((r) =>
    [
      csvCell(r.full_name),
      csvCell(r.email),
      csvCell(r.status === "success" ? r.password : ""),
      csvCell(r.student_code ?? ""),
      csvCell(statusLabel(r.status)),
      csvCell(r.error_message ?? ""),
    ].join(","),
  );
  // BOM U+FEFF để Excel hiểu UTF-8.
  return "﻿" + [header.join(","), ...body].join("\n") + "\n";
}

function csvCell(v: string): string {
  if (/[",\n\r]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

function statusLabel(s: ProvisionedRow["status"]): string {
  switch (s) {
    case "success":
      return "Thành công";
    case "duplicate_email":
      return "Email đã tồn tại";
    case "auth_error":
      return "Lỗi tạo tài khoản";
    case "membership_error":
      return "Lỗi thêm vào lớp";
  }
}
