/**
 * Shape audit_logs cho UI admin. KHÔNG phơi trường mật.
 */

export const AUDIT_LOG_DEFAULT_PAGE_SIZE = 25;
export const AUDIT_LOG_MAX_PAGE_SIZE = 100;

export interface AuditLogRow {
  id: string;
  actor_id: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  meta: Record<string, unknown>;
  created_at: string;
}

export interface AuditLogItem extends AuditLogRow {
  actor_name: string | null;
  actor_role: string | null;
}

export interface AuditLogFilter {
  action: string;
  actorSearch: string;
  from: string;
  to: string;
  page: number;
  pageSize: number;
}
