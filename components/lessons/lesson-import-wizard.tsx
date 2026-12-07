"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";

import type { ReactNode } from "react";

import { AdminIcon } from "@/components/shell/admin-icons";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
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

const cancelLinkClass = "a-btn a-btn--secondary";

/** Tiêu đề bước: ô số mật ong + tiêu đề panel (skin V3). */
function StepTitle({ step, children }: { step: number; children: ReactNode }) {
  return (
    <h2 className="a-panel__title flex items-center gap-3">
      <span
        aria-hidden="true"
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-[color:var(--a-gold-dark)] bg-[color:var(--a-gold)] text-[15px] font-semibold text-[color:var(--a-gold-ink)]"
      >
        {step}
      </span>
      <span className="min-w-0">{children}</span>
    </h2>
  );
}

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
 *
 * Skin V3: mỗi bước là một panel kem `a-panel`, metadata đọc được hiện bằng
 * pill lavender (kiểu URL: pill mật ong), nút chính mật ong.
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
      <section className="a-panel a-panel--pad flex flex-col gap-4">
        <div className="border-b border-[color:var(--a-gold-line)] pb-4">
          <StepTitle step={1}>Bước 1 · Dán URL bài giảng</StepTitle>
          <p className="a-muted mt-2 text-[14px] leading-relaxed">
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

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
          <Link href={cancelHref} className={cancelLinkClass}>
            Huỷ
          </Link>
          <Button
            type="button"
            variant="primary"
            onClick={handleParse}
            leadingIcon={<AdminIcon name="link" size={18} />}
            className="sm:order-first"
          >
            Phân tích URL
          </Button>
        </div>
      </section>
    );
  }

  // Phase 2 — preview + form
  return (
    <ImportFormPhase
      parsed={parseResult}
      action={formAction}
      state={state}
      onBack={handleReset}
      cancelHref={cancelHref}
    />
  );
}

/* ----------------------------------------------------------------- Phase 2 */

interface ImportFormPhaseProps {
  parsed: ParsedLessonUrl;
  action: (fd: FormData) => void;
  state: LessonActionState;
  onBack: () => void;
  cancelHref: string;
}

function ImportFormPhase({ parsed, action, state, onBack, cancelHref }: ImportFormPhaseProps) {
  const { metadata, suggestions, source_url, pattern } = parsed;
  const showBanner = state.kind !== "success" && state.message;
  const fe = state.fieldErrors ?? {};

  return (
    <div className="flex flex-col gap-4">
      {/* Metadata preview — read-only */}
      <section className="a-panel a-panel--pad flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[color:var(--a-gold-line)] pb-4">
          <StepTitle step={2}>Bước 2 · Xác nhận metadata</StepTitle>
          <Button type="button" variant="ghost" onClick={onBack} className="a-btn--sm">
            Đổi URL
          </Button>
        </div>

        <div className="flex flex-wrap gap-2">
          <span className="a-pill a-pill--gold">{patternLabel(pattern)}</span>
          {metadata.exam_type && <span className="a-pill">{metadata.exam_type.toUpperCase()}</span>}
          {metadata.kind && <span className="a-pill">{kindLabel(metadata.kind)}</span>}
          {metadata.cefr_level && <span className="a-pill">{metadata.cefr_level}</span>}
          {metadata.task_number !== null && (
            <span className="a-pill">Task {metadata.task_number}</span>
          )}
          {metadata.unit_number !== null && (
            <span className="a-pill">Unit {metadata.unit_number}</span>
          )}
          {metadata.exam_class_code && (
            <span className="a-pill">Lớp {metadata.exam_class_code}</span>
          )}
          {metadata.student_code && <span className="a-pill">HV {metadata.student_code}</span>}
          {metadata.exam_date && <span className="a-pill">Ngày {metadata.exam_date}</span>}
          {metadata.language_code && (
            <span className="a-pill">
              {metadata.language_code === "vi" ? "Tiếng Việt" : "English"}
            </span>
          )}
        </div>

        <p className="a-muted break-all text-[13px]">URL nguồn: {source_url}</p>
      </section>

      {/* Form — pre-filled + editable */}
      <section className="a-panel a-panel--pad">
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

          <div className="flex items-start gap-3 rounded-[10px] border border-[color:var(--a-border-lav)] bg-[color:var(--a-lav-50)] p-3">
            <input
              id="is_public_warning"
              name="is_public_warning"
              type="checkbox"
              value="true"
              defaultChecked
              className="a-check mt-0.5"
            />
            <label htmlFor="is_public_warning" className="cursor-pointer text-[14px] leading-6">
              Hiển thị cảnh báo &quot;link công khai&quot; cho học viên khi mở bài.
            </label>
          </div>

          <div className="flex flex-col-reverse gap-3 border-t border-[color:var(--a-gold-line)] pt-5 sm:flex-row sm:items-center sm:justify-end">
            <Link href={cancelHref} className={`${cancelLinkClass} a-btn--lg`}>
              Huỷ
            </Link>
            <Button type="button" variant="secondary" size="lg" onClick={onBack}>
              Quay lại
            </Button>
            <SubmitButton />
          </div>
        </form>
      </section>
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
