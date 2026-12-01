import type { ProvisionedRow, RosterParseError } from "@/lib/students/bulk-provision";

export type BulkProvisionState =
  | { kind: "idle" }
  | {
      kind: "denied";
      message: string;
    }
  | {
      kind: "validation_error";
      message: string;
      errors: RosterParseError[];
    }
  | {
      kind: "success";
      message: string;
      classId: string;
      rows: ProvisionedRow[];
      successCount: number;
      failureCount: number;
    };

export const INITIAL_BULK_STATE: BulkProvisionState = { kind: "idle" };
