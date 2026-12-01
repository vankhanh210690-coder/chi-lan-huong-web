/**
 * Bulk lesson URL import — pure helpers.
 *
 * Nhận textarea chứa list URL (1 dòng/URL), parse từng URL qua
 * `parseLessonSourceUrl`, trả hai nhóm: hợp lệ + không hợp lệ (để preview).
 * KHÔNG gọi mạng/Supabase ở đây.
 */

import {
  parseLessonSourceUrl,
  type ParsedLessonUrl,
  type ParsedLessonUrlError,
} from "./url-import";

export interface BulkLessonRow {
  lineNumber: number;
  rawUrl: string;
  parsed: ParsedLessonUrl;
}

export interface BulkLessonInvalidRow {
  lineNumber: number;
  rawUrl: string;
  error: ParsedLessonUrlError;
}

export interface BulkLessonParseResult {
  valid: BulkLessonRow[];
  invalid: BulkLessonInvalidRow[];
  duplicateUrls: string[];
}

/**
 * Parse textarea URL list.
 *  - Bỏ dòng trống + dòng `#`.
 *  - Dedup URL (so sánh `source_url` sau normalize qua URL constructor).
 *  - Trả về 2 nhóm valid/invalid + danh sách URL lặp.
 */
export function parseBulkLessonUrls(raw: string): BulkLessonParseResult {
  const valid: BulkLessonRow[] = [];
  const invalid: BulkLessonInvalidRow[] = [];
  const seen = new Set<string>();
  const dupes = new Set<string>();

  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const lineNumber = i + 1;
    const line = lines[i].trim();
    if (!line || line.startsWith("#")) continue;

    const parsed = parseLessonSourceUrl(line);
    if (!parsed.ok) {
      invalid.push({ lineNumber, rawUrl: line, error: parsed });
      continue;
    }

    if (seen.has(parsed.source_url)) {
      dupes.add(parsed.source_url);
      continue;
    }
    seen.add(parsed.source_url);
    valid.push({ lineNumber, rawUrl: line, parsed });
  }

  return {
    valid,
    invalid,
    duplicateUrls: Array.from(dupes),
  };
}

/* ------------------------------------------------------------ Create result */

export type BulkCreateStatus =
  "success" | "validation_error" | "conflict" | "denied" | "not_found" | "error";

export interface BulkCreateResult {
  lineNumber: number;
  rawUrl: string;
  title: string;
  slug: string;
  lessonId: string | null;
  status: BulkCreateStatus;
  message?: string;
}
