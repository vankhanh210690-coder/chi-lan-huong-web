"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { Textarea } from "@/components/ui/textarea";
import {
  parseLessonSourceUrl,
  type ParsedLessonUrl,
  type ParseLessonUrlResult,
} from "@/lib/lessons/url-import";
import {
  LESSON_SKILLS,
  LESSON_SLUG_MAX,
  LESSON_TITLE_MAX,
  LESSON_DESCRIPTION_MAX,
  LESSON_SOURCE_URL_MAX,
  type LessonActionState,
} from "@/lib/lessons/types";

import { labelLessonSkill } from "./format";

type LessonFormAction = (prev: LessonActionState, fd: FormData) => Promise<LessonActionState>;

interface LessonImportWizardProps {
  action: LessonFormAction;
  cancelHref: string;
}

const INITIAL_STATE: LessonActionState = { ok: false, kind: "error" };

const cancelLinkClass =
  "inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-[color:var(--color-border)] px-5 text-[16px] font-medium text-[color:var(--color-text-primary)] hover:bg-[color:var(--color-primary-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring)]";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="primary" size="lg" loading={pending} loadingText="Đang tạo…">
      Tạo bài giảng
    </Button>
  );
}

function describedBy(htmlFor: string, hasHint: boolean, hasError: boolean): string | undefined {
  if (hasError) return `${htmlFor}-error`;
  if (hasHint) return `${htmlFor}-hint`;
  return undefined;
}

/**
 * Wizard 2 phase:
 *  1. Nhập URL từ GitHub Pages cô Hương → parse local (pure function).
 *  2. Nếu parse thành công → hiện preview metadata + form đã điền sẵn → admin
 *     confirm (chọn skill nếu URL không encode) → submit `createLessonAction`.
 *
 * Parser chạy client-side (pure, không gọi mạng). `createLessonAction` server
 * action vẫn là nguồn duy nhất tạo lesson → giữ guard + audit.
 */
export function LessonImportWizard({ action, cancelHref }: LessonImportWizardProps) {
  const [rawUrl, setRawUrl] = useState("");
  const [parseResult, setParseResult] = useState<ParseLessonUrlResult | null>(null);
  const [state, formAction] = useActionState<LessonActionState, FormData>(action, INITIAL_STATE);

  const handleParse = () => {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      setParseResult({
        ok: false,
        code: "invalid_url",
        message: "Vui lòng dán URL bài giảng từ GitHub Pages của giáo viên.",
      });
      return;
    }
    setParseResult(parseLessonSourceUrl(trimmed));
  };

  const handleReset = () => {
    setParseResult(null);
    setRawUrl("");
  };

  // Phase 1 — nhập URL
  if (!parseResult || !parseResult.ok) {
    return (
      <Card className="flex flex-col gap-4">
        <div>
          <h2 className="text-[18px] font-semibold text-[color:var(--color-text-primary)]">
            Bước 1 · Dán URL bài giảng
          </h2>
          <p className="mt-1 text-[14px] text-[color:var(--color-text-muted)]">
            Hệ thống nhận diện 3 kiểu URL (CEFR Unit, VSTEP practice, VSTEP result) từ GitHub Pages
            của giáo viên và điền sẵn metadata.
          </p>
        </div>

        {parseResult && !parseResult.ok && (
          <Alert tone="danger" title="Không phân tích được URL">
            <p>{parseResult.message}</p>
          </Alert>
        )}

        <FormField label="URL bài giảng" htmlFor="raw_url">
          <Input
            id="raw_url"
            name="raw_url"
            type="url"
            inputMode="url"
            placeholder="https://levienlanhuongk84.github.io/B2-Unit-1-fashion-matters-en/"
            value={rawUrl}
            onChange={(e) => setRawUrl(e.target.value)}
            maxLength={LESSON_SOURCE_URL_MAX}
          />
        </FormField>

        <div className="flex items-center gap-3">
          <Button type="button" variant="primary" onClick={handleParse}>
            Phân tích URL
          </Button>
          <Link href={cancelHref} className={cancelLinkClass}>
            Huỷ
          </Link>
        </div>
      </Card>
    );
  }

  // Phase 2 — preview + form
  return (
    <ImportFormPhase parsed={parseResult} action={formAction} state={state} onBack={handleReset} />
  );
}

/* ----------------------------------------------------------------- Phase 2 */

interface ImportFormPhaseProps {
  parsed: ParsedLessonUrl;
  action: (fd: FormData) => void;
  state: LessonActionState;
  onBack: () => void;
}

function ImportFormPhase({ parsed, action, state, onBack }: ImportFormPhaseProps) {
  const { metadata, suggestions, source_url, pattern } = parsed;
  const showBanner = state.kind !== "success" && state.message;
  const fe = state.fieldErrors ?? {};

  return (
    <div className="flex flex-col gap-4">
      {/* Metadata preview — read-only */}
      <Card className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[18px] font-semibold text-[color:var(--color-text-primary)]">
            Bước 2 · Xác nhận metadata
          </h2>
          <Button type="button" variant="ghost" onClick={onBack}>
            Đổi URL
          </Button>
        </div>

        <div className="flex flex-wrap gap-2">
          <StatusBadge tone="info">{patternLabel(pattern)}</StatusBadge>
          {metadata.exam_type && (
            <StatusBadge tone="neutral">{metadata.exam_type.toUpperCase()}</StatusBadge>
          )}
          {metadata.kind && <StatusBadge tone="neutral">{kindLabel(metadata.kind)}</StatusBadge>}
          {metadata.cefr_level && <StatusBadge tone="neutral">{metadata.cefr_level}</StatusBadge>}
          {metadata.task_number !== null && (
            <StatusBadge tone="neutral">Task {metadata.task_number}</StatusBadge>
          )}
          {metadata.unit_number !== null && (
            <StatusBadge tone="neutral">Unit {metadata.unit_number}</StatusBadge>
          )}
          {metadata.exam_class_code && (
            <StatusBadge tone="neutral">Lớp {metadata.exam_class_code}</StatusBadge>
          )}
          {metadata.student_code && (
            <StatusBadge tone="neutral">HV {metadata.student_code}</StatusBadge>
          )}
          {metadata.exam_date && (
            <StatusBadge tone="neutral">Ngày {metadata.exam_date}</StatusBadge>
          )}
          {metadata.language_code && (
            <StatusBadge tone="neutral">
              {metadata.language_code === "vi" ? "Tiếng Việt" : "English"}
            </StatusBadge>
          )}
        </div>

        <p className="text-[13px] text-[color:var(--color-text-muted)] break-all">
          URL nguồn: {source_url}
        </p>
      </Card>

      {/* Form — pre-filled + editable */}
      <Card>
        <form action={action} className="flex flex-col gap-6">
          {showBanner && (
            <Alert
              tone={state.kind === "denied" || state.kind === "conflict" ? "warning" : "danger"}
              title="Không tạo được bài giảng"
            >
              <p>{state.message}</p>
            </Alert>
          )}

          {/* Hidden metadata — persist sang `meta_*` để createLessonAction đọc. */}
          {metadata.exam_type && (
            <input type="hidden" name="meta_exam_type" value={metadata.exam_type} />
          )}
          {metadata.kind && <input type="hidden" name="meta_kind" value={metadata.kind} />}
          {metadata.task_number !== null && (
            <input type="hidden" name="meta_task_number" value={String(metadata.task_number)} />
          )}
          {metadata.exam_date && (
            <input type="hidden" name="meta_exam_date" value={metadata.exam_date} />
          )}
          {metadata.exam_class_code && (
            <input type="hidden" name="meta_exam_class_code" value={metadata.exam_class_code} />
          )}
          {metadata.cefr_level && (
            <input type="hidden" name="meta_cefr_level" value={metadata.cefr_level} />
          )}
          {metadata.unit_number !== null && (
            <input type="hidden" name="meta_unit_number" value={String(metadata.unit_number)} />
          )}
          {metadata.student_code && (
            <input type="hidden" name="meta_student_code" value={metadata.student_code} />
          )}
          {metadata.language_code && (
            <input type="hidden" name="meta_language_code" value={metadata.language_code} />
          )}

          <input type="hidden" name="source_url" value={source_url} />

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FormField
              label="Tiêu đề bài giảng"
              htmlFor="title"
              required
              hint={`Tối đa ${LESSON_TITLE_MAX} ký tự.`}
              error={fe.title}
            >
              <Input
                id="title"
                name="title"
                type="text"
                required
                defaultValue={suggestions.title}
                maxLength={LESSON_TITLE_MAX}
                aria-describedby={describedBy("title", true, Boolean(fe.title))}
              />
            </FormField>

            <FormField
              label="Slug"
              htmlFor="slug"
              required
              hint="Tự sinh từ URL. Chữ thường + số + dấu gạch."
              error={fe.slug}
            >
              <Input
                id="slug"
                name="slug"
                type="text"
                required
                defaultValue={suggestions.slug}
                maxLength={LESSON_SLUG_MAX}
                aria-describedby={describedBy("slug", true, Boolean(fe.slug))}
              />
            </FormField>

            <FormField label="Kỹ năng" htmlFor="skill" required error={fe.skill}>
              <Select
                id="skill"
                name="skill"
                required
                defaultValue={suggestions.skill ?? ""}
                aria-describedby={describedBy("skill", false, Boolean(fe.skill))}
              >
                <option value="" disabled>
                  — Chọn kỹ năng —
                </option>
                {LESSON_SKILLS.map((s) => (
                  <option key={s} value={s}>
                    {labelLessonSkill(s)}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label="Chương trình" htmlFor="program" hint="Vd. VSTEP, CEFR B2…">
              <Input
                id="program"
                name="program"
                type="text"
                defaultValue={suggestions.program ?? ""}
                maxLength={120}
              />
            </FormField>

            <FormField label="Trình độ" htmlFor="level" hint="Vd. A1, B2, C1…">
              <Input
                id="level"
                name="level"
                type="text"
                defaultValue={suggestions.level ?? ""}
                maxLength={40}
              />
            </FormField>

            <FormField label="Chủ đề" htmlFor="topic">
              <Input
                id="topic"
                name="topic"
                type="text"
                defaultValue={suggestions.topic ?? ""}
                maxLength={120}
              />
            </FormField>
          </div>

          <FormField
            label="Mô tả"
            htmlFor="description"
            hint={`Tối đa ${LESSON_DESCRIPTION_MAX} ký tự.`}
            error={fe.description}
          >
            <Textarea
              id="description"
              name="description"
              rows={4}
              defaultValue=""
              maxLength={LESSON_DESCRIPTION_MAX}
              aria-describedby={describedBy("description", true, Boolean(fe.description))}
            />
          </FormField>

          <div className="flex items-start gap-2">
            <input
              id="is_public_warning"
              name="is_public_warning"
              type="checkbox"
              value="true"
              defaultChecked
              className="mt-[6px] size-4"
            />
            <label htmlFor="is_public_warning" className="text-[14px] leading-6">
              Hiển thị cảnh báo &quot;link công khai&quot; cho học viên khi mở bài.
            </label>
          </div>

          <div className="flex items-center gap-3">
            <SubmitButton />
            <Button type="button" variant="ghost" onClick={onBack}>
              Quay lại
            </Button>
            <Link href="/admin/lessons" className={cancelLinkClass}>
              Huỷ
            </Link>
          </div>
        </form>
      </Card>
    </div>
  );
}

function patternLabel(p: ParsedLessonUrl["pattern"]): string {
  switch (p) {
    case "cefr-unit":
      return "CEFR Unit";
    case "vstep-practice":
      return "VSTEP · Luyện tập";
    case "vstep-result":
      return "VSTEP · Kết quả";
    case "life-pre-unit":
      return "Life Pre-Int Unit";
  }
}

function kindLabel(k: NonNullable<ParsedLessonUrl["metadata"]["kind"]>): string {
  // Parser hiện chỉ trả 'practice' | 'unit' | 'result'. DB CHECK có 'generic' dự phòng
  // nhưng wizard hiện không sinh ra giá trị đó.
  switch (k) {
    case "practice":
      return "Luyện tập";
    case "unit":
      return "Unit";
    case "result":
      return "Kết quả";
  }
}
