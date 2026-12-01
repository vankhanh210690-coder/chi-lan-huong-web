import type { BulkCreateResult } from "@/lib/lessons/bulk-import";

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
