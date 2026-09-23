/**
 * Kiểm hành vi UI-level của S2B2 vòng 2 mục III bằng source pattern
 * assertion (không dùng jsdom/RTL để tránh thêm dep). Bao phủ:
 *
 *   - refresh sau thành công (`router.refresh()`);
 *   - không refresh khi thất bại;
 *   - action ném exception → catch, hiển thị message tiếng Việt, không lộ
 *     stack;
 *   - request tìm kiếm cũ trả về sau khi dialog đóng → không setState;
 *   - bấm liên tục không tạo mutation trùng;
 *   - prop `refreshOnSuccess` đã bị xoá (dead prop).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ADMIN = resolve(process.cwd(), "app/(dashboard)/admin/classes");
const CONFIRM = resolve(ADMIN, "_components/confirm-action-button.tsx");
const PICKER = resolve(ADMIN, "_components/candidate-picker.tsx");
const ERR_MSGS = resolve(ADMIN, "error-messages.ts");

const confirmSrc = readFileSync(CONFIRM, "utf8");
const pickerSrc = readFileSync(PICKER, "utf8");
const errSrc = readFileSync(ERR_MSGS, "utf8");

describe("ConfirmActionButton — hành vi vòng 2", () => {
  it("import useRouter và gọi router.refresh() ở khối result.ok", () => {
    expect(confirmSrc).toMatch(/from ["']next\/navigation["']/);
    expect(confirmSrc).toMatch(/useRouter/);
    // router.refresh() phải nằm trong nhánh if(result.ok)
    const refreshBlock = confirmSrc.match(/if\s*\(result\.ok\)\s*{[^}]*router\.refresh\(\)/);
    expect(refreshBlock, "router.refresh() phải nằm trong nhánh result.ok").not.toBeNull();
  });

  it("có try/catch bao quanh gọi action; catch dùng GENERIC_ACTION_ERROR", () => {
    expect(confirmSrc).toMatch(/try\s*{[\s\S]*?await action\([\s\S]*?}\s*catch/);
    expect(confirmSrc).toMatch(/GENERIC_ACTION_ERROR/);
    expect(confirmSrc).toMatch(/import[\s\S]*GENERIC_ACTION_ERROR[\s\S]*error-messages/);
  });

  it("không đóng dialog khi thất bại — closeAndReset chỉ ở nhánh ok", () => {
    // Có ít nhất 1 lần gọi closeAndReset(); nhưng phải nằm trong result.ok
    const okBranch = confirmSrc.match(/if\s*\(result\.ok\)\s*{([\s\S]*?)^\s*}/m);
    expect(okBranch, "phải có nhánh if(result.ok)").not.toBeNull();
    expect(okBranch![1]).toMatch(/closeAndReset|setTimeout/);

    // Không có else/`if (!result.ok)` gọi closeAndReset — chống hồi quy
    expect(confirmSrc).not.toMatch(/if\s*\(\s*!\s*result\.ok\s*\)[\s\S]*closeAndReset/);
  });

  it("prop refreshOnSuccess đã bị xoá (dead prop)", () => {
    expect(confirmSrc).not.toMatch(/refreshOnSuccess/);
  });

  it("chống bấm lặp bằng isPending + disabled", () => {
    expect(confirmSrc).toMatch(/if\s*\(isPending\)\s*return/);
    expect(confirmSrc).toMatch(/disabled=\{isPending\}/);
  });

  it("useTransition được dùng cho pending state", () => {
    expect(confirmSrc).toMatch(/useTransition/);
  });
});

describe("CandidatePicker — hành vi vòng 2", () => {
  it("import useRouter và gọi router.refresh() sau mutation thành công", () => {
    expect(pickerSrc).toMatch(/from ["']next\/navigation["']/);
    expect(pickerSrc).toMatch(/useRouter/);
    // router.refresh() nằm trong nhánh result.ok
    expect(pickerSrc).toMatch(/if\s*\(result\.ok\)\s*{[\s\S]*?router\.refresh\(\)/);
  });

  it("try/catch cho action + hiển thị GENERIC_ACTION_ERROR khi throw", () => {
    // Mutation try/catch
    expect(pickerSrc).toMatch(
      /try\s*{[\s\S]*?await action\([\s\S]*?}\s*catch[\s\S]*?GENERIC_ACTION_ERROR/,
    );
    // Search try/catch
    expect(pickerSrc).toMatch(
      /try\s*{[\s\S]*?searchCandidatesAction[\s\S]*?}\s*catch[\s\S]*?GENERIC_SEARCH_ERROR/,
    );
  });

  it("abortedRef được dùng để chống stale setState sau khi dialog đóng", () => {
    expect(pickerSrc).toMatch(/abortedRef/);
    // closeDialog set aborted=true
    expect(pickerSrc).toMatch(/closeDialog[\s\S]*?abortedRef\.current\s*=\s*true/);
    // Callback tìm kiếm check aborted trước khi setState
    expect(pickerSrc).toMatch(/if\s*\(abortedRef\.current[\s\S]*?\)\s*return/);
  });

  it("seqRef được dùng để bỏ callback của request cũ", () => {
    expect(pickerSrc).toMatch(/seqRef/);
    expect(pickerSrc).toMatch(/mySeq\s*!==\s*seqRef\.current/);
  });

  it("không đóng dialog khi mutation thất bại — closeDialog chỉ trong nhánh onSubmit result.ok", () => {
    // Trích khối `startSubmit(async () => { ... })` để scope assertion vào
    // flow mutation. `doSearch` có `if (!result.ok)` cho flow SEARCH — không
    // phải flow mutation.
    const submitBlock = pickerSrc.match(/startSubmit\(async \(\) => {([\s\S]*?)^\s*}\);/m);
    expect(submitBlock, "phải có startSubmit block").not.toBeNull();
    const body = submitBlock![1];
    // Trong body: closeDialog() phải nằm trong nhánh if (result.ok)
    const okBranch = body.match(/if\s*\(result\.ok\)\s*{([\s\S]*?)^\s*}/m);
    expect(okBranch, "phải có nhánh if(result.ok) trong startSubmit").not.toBeNull();
    expect(okBranch![1]).toMatch(/closeDialog\(\)/);
    // Không có nhánh `if (!result.ok)` nào trong body mutation kèm closeDialog
    expect(body).not.toMatch(/if\s*\(\s*!\s*result\.ok\s*\)[\s\S]*closeDialog\(\)/);
  });

  it("chống bấm submit lặp bằng isSubmitting + disabled", () => {
    expect(pickerSrc).toMatch(/if\s*\(!selected \|\| isSubmitting\)\s*return/);
    expect(pickerSrc).toMatch(/disabled=\{[^}]*isSubmitting/);
  });

  it("dialog không đóng khi isSubmitting (chống mất trạng thái)", () => {
    // 2 onClose handler + 1 nút Huỷ đều check isSubmitting
    const isSubmittingGuards = pickerSrc.match(/if\s*\(isSubmitting\)\s*return/g) ?? [];
    expect(isSubmittingGuards.length).toBeGreaterThanOrEqual(2);
    // closeOnBackdrop cũng phụ thuộc isSubmitting
    expect(pickerSrc).toMatch(/closeOnBackdrop=\{!isSubmitting\}/);
  });

  it("loading state luôn thoát trong finally (chống stuck spinner)", () => {
    expect(pickerSrc).toMatch(/finally\s*{[\s\S]*?setLoading\(false\)/);
  });
});

describe("error-messages module — không lộ chi tiết nội bộ", () => {
  it("GENERIC_ACTION_ERROR + GENERIC_SEARCH_ERROR export tiếng Việt", async () => {
    const { GENERIC_ACTION_ERROR, GENERIC_SEARCH_ERROR } =
      await import("@/app/(dashboard)/admin/classes/error-messages");
    // 2 chuỗi export phải bằng tiếng Việt (có ít nhất 1 ký tự Unicode Việt)
    // và KHÔNG chứa từ khoá kỹ thuật nội bộ.
    for (const msg of [GENERIC_ACTION_ERROR, GENERIC_SEARCH_ERROR]) {
      expect(typeof msg).toBe("string");
      expect(msg.length).toBeGreaterThan(10);
      expect(msg).not.toMatch(/stack|traceback|SQL|schema|error:|Error:/i);
    }
    expect(GENERIC_ACTION_ERROR).toMatch(/thử lại/i);
    expect(GENERIC_SEARCH_ERROR).toMatch(/thử lại|không tải/i);
  });

  it("module có declaration cho cả 2 hằng", () => {
    expect(errSrc).toMatch(/export const GENERIC_ACTION_ERROR/);
    expect(errSrc).toMatch(/export const GENERIC_SEARCH_ERROR/);
  });
});
