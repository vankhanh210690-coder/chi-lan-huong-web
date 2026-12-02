/**
 * Parser URL → metadata bài giảng (S2C3.12).
 *
 * Mục tiêu: admin/teacher dán URL từ GitHub Pages của cô Hương, hệ thống tự
 * nhận diện pattern và đề xuất metadata + title + slug. Admin xác nhận trước
 * khi tạo lesson qua RPC.
 *
 * 3 pattern được hỗ trợ (chốt từ hiện trạng URL cô Hương):
 *   A. CEFR Unit         — `<level>-Unit-<n>-<topic>-<lang>`
 *                          vd. `B2-Unit-1-fashion-matters-en`
 *   B. VSTEP practice    — `vstep-<skill>-task<n>-practice`
 *                          vd. `vstep-writing-task1-practice`
 *   C. VSTEP result      — `vstep-<class>-task<n>-result-<student>-<DD>.<MM>.<YY>`
 *                          vd. `vstep-ck1-51-task1-result-A1-30.09.26`
 *
 * Nguyên tắc parser:
 *   - Pure function, không side-effect, không gọi mạng.
 *   - Case-sensitive match theo slug GitHub Pages thực tế (CEFR dùng chữ hoa
 *     B2 / Unit). Nếu URL khác case → trả `slug_not_recognized`.
 *   - Whitelist host chặt (chống ingest bài giảng từ domain lạ). Thêm host
 *     mới phải sửa mã + PR.
 *   - Protocol phải là HTTPS. HTTP → `not_https`.
 *   - Ngày 2 chữ số (`30.09.26`) hiểu là 20xx (constraint cô Hương dùng
 *     YY = 2 chữ số, năm 2026-2099). Không hỗ trợ 19xx.
 *   - `suggested_slug` lowercase + hyphen, khớp `lessons_slug_charset` ở DB
 *     (`^[a-z0-9]+(?:-[a-z0-9]+)*$`). Dots → hyphen (vd. ngày `30.09.26`).
 *   - `suggested_skill` là best-guess. Admin phải confirm trong wizard —
 *     parser KHÔNG tự chọn skill cho CEFR Unit (vốn đa kỹ năng).
 *   - KHÔNG infer điều không có trong URL (vd. student_name từ student_code).
 *     UI/admin chịu trách nhiệm gán tên học viên khi tạo LUP ở bước sau.
 */

import type { LessonSkill } from "./types";

/* ---------------------------------------------- Host whitelist */

/**
 * Danh sách host được phép ingest. Chỉ domain cô Hương. Thêm host mới → sửa
 * mã (lint + PR review), không thêm từ UI/admin.
 */
export const LESSON_URL_HOST_WHITELIST: readonly string[] = ["levienlanhuongk84.github.io"];

/* ---------------------------------------------- Return shape */

export type LessonUrlPattern = "cefr-unit" | "vstep-practice" | "vstep-result" | "life-pre-unit";

export type LessonUrlExamType = "vstep" | "cefr";

export type LessonUrlKind = "practice" | "unit" | "result";

export type LessonCefrLevel = "A1" | "A2" | "B1" | "B2" | "C1" | "C2";

export type LessonLanguageCode = "en" | "vi";

/**
 * Metadata rút ra từ URL. Tất cả field có thể `null` khi URL không chứa
 * thông tin tương ứng.
 */
export interface ParsedLessonMetadata {
  exam_type: LessonUrlExamType;
  kind: LessonUrlKind;
  task_number: number | null;
  exam_date: string | null; // ISO YYYY-MM-DD
  exam_class_code: string | null;
  cefr_level: LessonCefrLevel | null;
  unit_number: number | null;
  student_code: string | null; // uppercase, vd 'A1'
  language_code: LessonLanguageCode | null;
}

/**
 * Field đề xuất để điền vào form tạo bài giảng. Admin có thể override toàn
 * bộ trước khi submit RPC `create_lesson`.
 *
 * `skill` là best-guess — với CEFR Unit (không encode skill), parser trả về
 * `null` và admin bắt buộc chọn trong wizard.
 */
export interface LessonFormSuggestions {
  title: string;
  slug: string;
  program: string | null;
  topic: string | null;
  skill: LessonSkill | null;
  level: string | null;
}

export interface ParsedLessonUrl {
  ok: true;
  source_url: string;
  host: string;
  slug_from_url: string;
  pattern: LessonUrlPattern;
  metadata: ParsedLessonMetadata;
  suggestions: LessonFormSuggestions;
}

export type ParseLessonUrlErrorCode =
  "invalid_url" | "not_https" | "host_not_whitelisted" | "slug_missing" | "slug_not_recognized";

export interface ParsedLessonUrlError {
  ok: false;
  code: ParseLessonUrlErrorCode;
  message: string;
}

export type ParseLessonUrlResult = ParsedLessonUrl | ParsedLessonUrlError;

/* ---------------------------------------------- Pattern regex */

/**
 * CEFR Unit: `([A-C][12])-Unit-(\d+)-(topic)-(en|vi)`.
 * Positional group index: 1=cefr_level, 2=unit, 3=topic, 4=lang.
 * Dùng positional vì tsconfig target ES2017 chưa hỗ trợ named capture group.
 * `topic` non-greedy để lang ở cuối match đúng.
 */
const CEFR_UNIT_RE = /^([A-C][12])-Unit-(\d{1,3})-([a-z0-9]+(?:-[a-z0-9]+)*?)-(en|vi)$/;

/**
 * VSTEP practice hub: `vstep-(skill)-task(n)-practice`.
 * Positional group: 1=skill, 2=task_number.
 * `skill` chỉ accept 3 giá trị khớp lessons.skill whitelist
 * (writing|reading|listening). `speaking` không hỗ trợ (không có trong whitelist).
 */
const VSTEP_PRACTICE_RE = /^vstep-(writing|reading|listening)-task(\d{1,2})-practice$/;

/**
 * VSTEP result per-student: `vstep-(class)-task(n)-result-(student)-(DD).(MM).(YY)`.
 * Positional group: 1=class_code, 2=task, 3=student_code, 4=day, 5=month, 6=year.
 * Class code: `ck<digits>-<digits>` (vd. ck1-51). Student code: letter+digits
 * viết lowercase trong URL, parser normalize uppercase khi lưu.
 */
const VSTEP_RESULT_RE =
  /^vstep-(ck\d{1,3}-\d{1,3})-task(\d{1,2})-result-([a-z]\d{1,9})-(\d{2})\.(\d{2})\.(\d{2})$/;

/**
 * Life Pre-Intermediate Unit: `life-pre-u(\d+)([a-z]*)-topic-(en|vi)`.
 *
 * Positional group: 1=unit_number, 2=unit_suffix (optional, vd "cd"),
 * 3=topic_slug, 4=language_code.
 *
 * Ví dụ URL cô Hương: `life-pre-u10cd-stuff-websites-en`
 *   → unit_number=10, unit_suffix='cd', topic='stuff-websites', lang='en'
 *
 * Giáo trình Life Pre-Intermediate (National Geographic) tương đương CEFR
 * bậc B1. Program = "Life Pre-Int" (khớp PROGRAM_GROUP_MAP ở lib/library/queries).
 */
const LIFE_PRE_UNIT_RE = /^life-pre-u(\d{1,3})([a-z]*)-([a-z0-9]+(?:-[a-z0-9]+)*?)-(en|vi)$/;

/* ---------------------------------------------- Helpers */

function titleCaseFromSlug(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((seg) => seg.charAt(0).toUpperCase() + seg.slice(1))
    .join(" ");
}

function to2DigitYearYYYY(yy: number): number {
  // Convention cô Hương: năm 2 chữ số luôn là 20xx. Không hỗ trợ 19xx.
  return 2000 + yy;
}

function slugifyForLessonsTable(raw: string): string {
  // Convert raw URL slug → `lessons.slug` charset: `^[a-z0-9]+(?:-[a-z0-9]+)*$`.
  // - lowercase
  // - dots → hyphen (date `30.09.26` → `30-09-26`)
  // - collapse consecutive hyphens
  // - strip leading/trailing hyphens
  return raw
    .toLowerCase()
    .replace(/\./g, "-")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/* ---------------------------------------------- Main parser */

/**
 * Parse URL → metadata + suggestions. Không throw: mọi lỗi trả về
 * `{ ok: false, code, message }`.
 */
export function parseLessonSourceUrl(rawUrl: string): ParseLessonUrlResult {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return {
      ok: false,
      code: "invalid_url",
      message: "URL không hợp lệ (không parse được).",
    };
  }

  if (parsed.protocol !== "https:") {
    return {
      ok: false,
      code: "not_https",
      message: "Chỉ chấp nhận HTTPS. Vui lòng dùng URL bắt đầu bằng `https://`.",
    };
  }

  if (!LESSON_URL_HOST_WHITELIST.includes(parsed.hostname)) {
    return {
      ok: false,
      code: "host_not_whitelisted",
      message: `Host '${parsed.hostname}' chưa được phép. Chỉ nhận: ${LESSON_URL_HOST_WHITELIST.join(", ")}.`,
    };
  }

  // Lấy segment slug đầu tiên (GitHub Pages pattern `/<repo-name>/`).
  const segments = parsed.pathname.split("/").filter(Boolean);
  const slugFromUrl = segments[0];
  if (!slugFromUrl) {
    return {
      ok: false,
      code: "slug_missing",
      message:
        "URL thiếu phần tên repo (slug). Vui lòng dùng link GitHub Pages dạng `https://<host>/<repo>/`.",
    };
  }

  // Thử CEFR Unit — positional [1=cefr, 2=unit, 3=topic, 4=lang]
  const cefr = CEFR_UNIT_RE.exec(slugFromUrl);
  if (cefr) {
    const level = cefr[1] as LessonCefrLevel;
    const unit = Number(cefr[2]);
    const topic = cefr[3];
    const lang = cefr[4] as LessonLanguageCode;

    return {
      ok: true,
      source_url: parsed.toString(),
      host: parsed.hostname,
      slug_from_url: slugFromUrl,
      pattern: "cefr-unit",
      metadata: {
        exam_type: "cefr",
        kind: "unit",
        task_number: null,
        exam_date: null,
        exam_class_code: null,
        cefr_level: level,
        unit_number: unit,
        student_code: null,
        language_code: lang,
      },
      suggestions: {
        title: `${level} · Unit ${unit} · ${titleCaseFromSlug(topic)}`,
        slug: slugifyForLessonsTable(slugFromUrl),
        program: `CEFR ${level}`,
        topic: titleCaseFromSlug(topic),
        // Unit CEFR đa kỹ năng — admin chọn trong wizard.
        skill: null,
        level,
      },
    };
  }

  // Thử VSTEP practice — positional [1=skill, 2=task]
  const practice = VSTEP_PRACTICE_RE.exec(slugFromUrl);
  if (practice) {
    const skill = practice[1] as LessonSkill;
    const task = Number(practice[2]);

    return {
      ok: true,
      source_url: parsed.toString(),
      host: parsed.hostname,
      slug_from_url: slugFromUrl,
      pattern: "vstep-practice",
      metadata: {
        exam_type: "vstep",
        kind: "practice",
        task_number: task,
        exam_date: null,
        exam_class_code: null,
        cefr_level: null,
        unit_number: null,
        student_code: null,
        language_code: null,
      },
      suggestions: {
        title: `VSTEP · ${titleCaseFromSlug(skill)} · Task ${task} · Luyện tập`,
        slug: slugifyForLessonsTable(slugFromUrl),
        program: "VSTEP",
        topic: null,
        skill,
        level: null,
      },
    };
  }

  // Thử VSTEP result — positional [1=cls, 2=task, 3=student, 4=day, 5=month, 6=year]
  const result = VSTEP_RESULT_RE.exec(slugFromUrl);
  if (result) {
    const classCode = result[1].toUpperCase(); // 'CK1-51'
    const task = Number(result[2]);
    const studentCode = result[3].toUpperCase(); // 'A1'
    const dayRaw = result[4];
    const monthRaw = result[5];
    const yearRaw = result[6];
    const day = Number(dayRaw);
    const month = Number(monthRaw);
    const yearYY = Number(yearRaw);
    const year = to2DigitYearYYYY(yearYY);

    // Validate date sơ bộ (regex đã guard số, nhưng phòng ngày không hợp lệ).
    const monthStr = String(month).padStart(2, "0");
    const dayStr = String(day).padStart(2, "0");
    const iso = `${year}-${monthStr}-${dayStr}`;
    const d = new Date(iso + "T00:00:00Z");
    if (
      Number.isNaN(d.getTime()) ||
      d.getUTCFullYear() !== year ||
      d.getUTCMonth() + 1 !== month ||
      d.getUTCDate() !== day
    ) {
      return {
        ok: false,
        code: "slug_not_recognized",
        message: `Ngày trong URL (${dayRaw}.${monthRaw}.${yearRaw}) không hợp lệ.`,
      };
    }

    return {
      ok: true,
      source_url: parsed.toString(),
      host: parsed.hostname,
      slug_from_url: slugFromUrl,
      pattern: "vstep-result",
      metadata: {
        exam_type: "vstep",
        kind: "result",
        task_number: task,
        exam_date: iso,
        exam_class_code: classCode,
        cefr_level: null,
        unit_number: null,
        student_code: studentCode,
        language_code: null,
      },
      suggestions: {
        title: `${classCode} · Task ${task} · Kết quả ${studentCode} · ${dayStr}/${monthStr}/${year}`,
        slug: slugifyForLessonsTable(slugFromUrl),
        program: "VSTEP",
        topic: null,
        // Result URL không encode skill. Admin phải chọn trong wizard.
        skill: null,
        level: null,
      },
    };
  }

  // Thử Life Pre-Int unit — positional [1=unit, 2=suffix?, 3=topic, 4=lang]
  const lifePre = LIFE_PRE_UNIT_RE.exec(slugFromUrl);
  if (lifePre) {
    const unit = Number(lifePre[1]);
    const suffix = lifePre[2]; // "" hoặc "cd" / "a" / ...
    const topic = lifePre[3];
    const lang = lifePre[4] as LessonLanguageCode;
    const unitLabel = `${unit}${suffix ? suffix.toUpperCase() : ""}`; // vd "10CD"

    return {
      ok: true,
      source_url: parsed.toString(),
      host: parsed.hostname,
      slug_from_url: slugFromUrl,
      pattern: "life-pre-unit",
      metadata: {
        exam_type: "cefr",
        kind: "unit",
        task_number: null,
        exam_date: null,
        exam_class_code: null,
        cefr_level: "B1", // Life Pre-Int = CEFR B1
        unit_number: unit,
        student_code: null,
        language_code: lang,
      },
      suggestions: {
        title: `Life Pre-Int · Unit ${unitLabel} · ${titleCaseFromSlug(topic)}`,
        slug: slugifyForLessonsTable(slugFromUrl),
        program: "Life Pre-Int",
        topic: titleCaseFromSlug(topic),
        // Life Pre-Int unit đa kỹ năng — admin chọn trong wizard. Default fallback 'reading'.
        skill: null,
        level: "B1",
      },
    };
  }

  return {
    ok: false,
    code: "slug_not_recognized",
    message: `Slug '${slugFromUrl}' không khớp 4 pattern được hỗ trợ (CEFR Unit, VSTEP practice, VSTEP result, Life Pre-Int unit).`,
  };
}
