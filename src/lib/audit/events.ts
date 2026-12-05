// ============================================================================
// MatchPoint AI — Audit events (server only)
// src/lib/audit/events.ts
//
// Append-only. The table `audit_events` has triggers that reject UPDATE,
// DELETE and TRUNCATE (see sql/007_security_hardening.sql). Writes are
// fail-closed: if the audit row cannot be written, the caller must not
// proceed with the sensitive operation.
// ============================================================================

import { getServiceClient } from '@/lib/supabase/service';

export type AuditAction =
  | 'cv.uploaded'
  | 'cv.upload_attempted'
  | 'matching.completed'
  | 'application.stage_changed'
  | 'admin.elite_list_viewed';

export interface AuditEventInput {
  actorId: string | null;
  action: AuditAction;
  entityType: string;
  entityId: string | null;
  metadata?: Record<string, string | number | boolean | null>;
}

export async function recordAuditEvent(event: AuditEventInput): Promise<void> {
  const { error } = await getServiceClient().from('audit_events').insert({
    actor_id: event.actorId,
    action: event.action,
    entity_type: event.entityType,
    entity_id: event.entityId,
    metadata: event.metadata ?? {},
  });

  if (error) throw new Error(`Audit write failed: ${error.message}`);
}
