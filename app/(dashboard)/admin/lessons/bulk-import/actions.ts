"use server";

/**
 * Server action: bulk tạo lesson từ list URL (admin + teacher).
 *
 * Luồng:
 *   1. Guard admin/teacher active (giống createLessonAction).
 *   2. Parse mỗi dòng URL qua `parseBulkLessonUrls`.
 *   3. Với mỗi URL hợp lệ: gọi `callCreateLesson` với suggestions làm input +
 *      metadata URL-import. 1 URL fail không chặn N-1 còn lại.
 *   4. Return bảng kết quả — UI render + revalidatePath để list lesson refresh.
 *
 * Caveat:
 *   - `skill` là required ở CREATE. Với CEFR Unit (parser trả `skill=null`),
 *     server action hiện fallback 'reading' (default). Admin sửa sau nếu lệch.
 *   - VSTEP result cũng có `skill=null` → fallback 'writing' (ngữ cảnh lớp
 *     writing của cô Hương).
 *   - Admin có thể thấy fallback ở bảng kết quả + chỉnh ở trang chi tiết.
 */

import { revalidatePath } from "next/cache";

import { getSessionContext } from "@/lib/auth/session-context";
import { parseBulkLessonUrls, type BulkCreateResult } from "@/lib/lessons/bulk-import";
import { callCreateLesson } from "@/lib/lessons/rpc";
import type { CreateLessonInput, LessonSkill } from "@/lib/lessons/types";

export type BulkImportState =
  | { kind: "idle" }
  | { kind: "denied"; message: string }
  | {
      kind: "validation_error";
      message: string;
      invalid: { lineNumber: number; rawUrl: string; reason: string }[];
    }
  | {
      kind: "success";
      message: string;
      results: BulkCreateResult[];
      successCount: number;
      failureCount: number;
    };

export const INITIAL_BULK_IMPORT_STATE: BulkImportState = { kind: "idle" };

function readString(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}

async function requireManager(): Promise<
  { ok: true } | { ok: false; state: Extract<BulkImportState, { kind: "denied" }> }
> {
  const ctx = await getSessionContext();
  if (ctx.status !== "active" || (ctx.role !== "admin" && ctx.role !== "teacher")) {
    return {
      ok: false,
      state: {
        kind: "denied",
        message: "Chỉ quản trị viên hoặc giáo viên mới nhập URL hàng loạt. Vui lòng đăng nhập lại.",
      },
    };
  }
  return { ok: true };
}

/**
 * Fallback skill khi parser không encode (CEFR Unit, VSTEP result).
 * Admin có thể sửa sau ở trang chi tiết.
 */
function fallbackSkill(pattern: string): LessonSkill {
  switch (pattern) {
    case "cefr-unit":
      return "reading";
    case "vstep-result":
      return "writing";
    default:
      return "writing";
  }
}

export async function bulkImportLessonsAction(
  _prev: BulkImportState,
  fd: FormData,
): Promise<BulkImportState> {
  const guard = await requireManager();
  if (!guard.ok) return guard.state;

  const rawUrls = readString(fd, "urls");
  const { valid, invalid } = parseBulkLessonUrls(rawUrls);

  if (valid.length === 0) {
    return {
      kind: "validation_error",
      message: "Không có URL hợp lệ. Kiểm tra lại format hoặc host whitelist.",
      invalid: invalid.map((x) => ({
        lineNumber: x.lineNumber,
        rawUrl: x.rawUrl,
        reason: x.error.message,
      })),
    };
  }

  const results: BulkCreateResult[] = [];

  for (const row of valid) {
    const { parsed, lineNumber, rawUrl } = row;
    const suggested = parsed.suggestions;
    const metadata = parsed.metadata;

    const input: CreateLessonInput = {
      title: suggested.title,
      slug: suggested.slug,
      description: null,
      program: suggested.program,
      level: suggested.level,
      skill: suggested.skill ?? fallbackSkill(parsed.pattern),
      topic: suggested.topic,
      order_no: null,
      source_url: parsed.source_url,
      is_public_warning: true,
      metadata: {
        exam_type: metadata.exam_type,
        kind: metadata.kind,
        task_number: metadata.task_number,
        exam_date: metadata.exam_date,
        exam_class_code: metadata.exam_class_code,
        cefr_level: metadata.cefr_level,
        unit_number: metadata.unit_number,
        student_code: metadata.student_code,
        language_code: metadata.language_code,
      },
    };

    const res = await callCreateLesson(input);
    if (res.ok) {
      results.push({
        lineNumber,
        rawUrl,
        title: suggested.title,
        slug: suggested.slug,
        lessonId: res.data,
        status: "success",
      });
    } else {
      results.push({
        lineNumber,
        rawUrl,
        title: suggested.title,
        slug: suggested.slug,
        lessonId: null,
        status: res.kind,
        message: res.message,
      });
    }
  }

  // Thêm những URL invalid từ đầu vào kết quả để admin thấy toàn bộ.
  for (const x of invalid) {
    results.push({
      lineNumber: x.lineNumber,
      rawUrl: x.rawUrl,
      title: "—",
      slug: "—",
      lessonId: null,
      status: "validation_error",
      message: x.error.message,
    });
  }

  results.sort((a, b) => a.lineNumber - b.lineNumber);

  const successCount = results.filter((r) => r.status === "success").length;
  const failureCount = results.length - successCount;

  revalidatePath("/admin/lessons");
  revalidatePath("/teacher/lessons");

  return {
    kind: "success",
    message: `Hoàn tất: ${successCount} thành công, ${failureCount} thất bại.`,
    results,
    successCount,
    failureCount,
  };
}
