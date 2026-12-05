// EARS-UP-001 — CV upload action with doubles.
// Characterisation tests: written after src/lib/actions/candidates.ts existed.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  session: { id: 'u0000001-0000-4000-a000-000000000001', email: 'owner@example.test' } as { id: string; email: string } | null,
  quota: { count: 0, error: null as { message: string } | null },
  storageError: null as { message: string } | null,
  insertError: null as { message: string } | null,
  updateError: null as { message: string } | null,
  extraction: null as Record<string, unknown> | null,
  extractionError: null as Error | null,
  auditError: null as Error | null,
  attemptAuditError: null as Error | null,
  quotaIn: [] as { column: string; values: unknown[] }[],
  quotaEq: [] as { column: string; value: unknown }[],
  inserts: [] as Record<string, unknown>[],
  updates: [] as Record<string, unknown>[],
  uploads: [] as { path: string; contentType: unknown }[],
  audits: [] as Record<string, unknown>[],
  afterCallbacks: [] as (() => unknown)[],
  matchingCalls: [] as string[],
}));

vi.mock('next/server', () => ({ after: (fn: () => unknown) => state.afterCallbacks.push(fn) }));
vi.mock('@/lib/auth/session', () => ({ getSessionUser: async () => state.session }));
vi.mock('@/lib/ai/claude', () => ({
  requestJson: vi.fn(async () => {
    if (state.extractionError) throw state.extractionError;
    return state.extraction;
  }),
}));
vi.mock('@/lib/audit/events', () => ({
  recordAuditEvent: vi.fn(async (e: Record<string, unknown>) => {
    if (e.action === 'cv.upload_attempted' && state.attemptAuditError) throw state.attemptAuditError;
    if (e.action === 'cv.uploaded' && state.auditError) throw state.auditError;
    state.audits.push(e);
  }),
}));
vi.mock('@/lib/matching/engine', () => ({
  runMatchingForCandidate: vi.fn(async (id: string) => {
    state.matchingCalls.push(id);
    return { success: true };
  }),
}));

vi.mock('@/lib/supabase/service', () => {
  class Query {
    private op: 'select' | 'insert' | 'update' = 'select';
    private payload: Record<string, unknown> = {};
    private isCount = false;
    constructor(private table: string) {}
    select(_c?: string, opts?: { count?: string }) { this.isCount = opts?.count === 'exact'; return this; }
    eq(column: string, value: unknown) { if (this.table === 'audit_events') state.quotaEq.push({ column, value }); return this; }
    in(column: string, values: unknown[]) { if (this.table === 'audit_events') state.quotaIn.push({ column, values }); return this; }
    gte() { return this; }
    insert(p: Record<string, unknown>) { this.op = 'insert'; this.payload = p; return this; }
    update(p: Record<string, unknown>) { this.op = 'update'; this.payload = p; return this; }
    single() { return this; }
    then<T1, T2>(ok: (v: unknown) => T1, fail?: (e: unknown) => T2) {
      return Promise.resolve(this.resolve()).then(ok, fail);
    }
    private resolve() {
      if (this.table === 'audit_events') {
        return { count: state.quota.count, error: state.quota.error };
      }
      if (this.table === 'candidates' && this.op === 'insert') {
        state.inserts.push(this.payload);
        if (state.insertError) return { data: null, error: state.insertError };
        return { data: { id: 'c0000001-0000-4000-a000-000000000001' }, error: null };
      }
      if (this.table === 'candidates' && this.op === 'update') {
        state.updates.push(this.payload);
        return { data: null, error: state.updateError };
      }
      return { data: null, error: null };
    }
  }
  return {
    getServiceClient: () => ({
      from: (t: string) => new Query(t),
      storage: {
        from: () => ({
          upload: async (path: string, _buf: unknown, opts: { contentType: unknown }) => {
            state.uploads.push({ path, contentType: opts.contentType });
            return state.storageError ? { data: null, error: state.storageError } : { data: { path }, error: null };
          },
        }),
      },
    }),
  };
});

import { uploadAndExtractCv } from '@/lib/actions/candidates';

const PDF_BYTES = new TextEncoder().encode('%PDF-1.4\nsynthetic cv\n%%EOF');
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const TEXT_BYTES = new TextEncoder().encode('just plain text, not a CV');

const VALID_EXTRACTION = {
  full_name: 'Ana Muster',
  email: 'ana@example.test',
  phone: null,
  top_skills: ['SQL', 'Python', 'Reporting'],
  raw_confidence: 0.9,
};

function form(bytes: Uint8Array, name = 'cv.pdf', type = 'application/pdf', extra: Record<string, string> = {}) {
  const fd = new FormData();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  fd.set('cv', new File([copy], name, { type }));
  for (const [k, v] of Object.entries(extra)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  state.session = { id: 'u0000001-0000-4000-a000-000000000001', email: 'owner@example.test' };
  state.quota = { count: 0, error: null };
  state.storageError = null;
  state.insertError = null;
  state.updateError = null;
  state.extraction = { ...VALID_EXTRACTION };
  state.extractionError = null;
  state.auditError = null;
  state.attemptAuditError = null;
  state.quotaIn = [];
  state.quotaEq = [];
  state.inserts = [];
  state.updates = [];
  state.uploads = [];
  state.audits = [];
  state.afterCallbacks = [];
  state.matchingCalls = [];
});

describe('EARS-UP-001 CV upload — rejection before any write', () => {
  it('requires a session', async () => {
    state.session = null;
    const r = await uploadAndExtractCv(form(PDF_BYTES));
    expect(r).toEqual({ success: false, error: 'Not authenticated.' });
    expect(state.uploads).toHaveLength(0);
    expect(state.inserts).toHaveLength(0);
  });

  it('rejects a missing or empty file', async () => {
    const empty = await uploadAndExtractCv(form(new Uint8Array(0)));
    expect(empty.success).toBe(false);
    const none = await uploadAndExtractCv(new FormData());
    expect(none.error).toBe('No file provided.');
  });

  it('rejects files over 10 MB before reading the content', async () => {
    const big = new Uint8Array(10 * 1024 * 1024 + 1);
    big.set(PDF_BYTES, 0);
    const r = await uploadAndExtractCv(form(big));
    expect(r).toEqual({ success: false, error: 'File too large (max 10 MB).' });
    expect(state.uploads).toHaveLength(0);
  });

  it('rejects a file whose magic bytes do not match a supported type', async () => {
    const r = await uploadAndExtractCv(form(TEXT_BYTES, 'cv.pdf', 'application/pdf'));
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/Unsupported file type/);
    expect(state.uploads).toHaveLength(0);
  });

  it('ignores a declared MIME type that contradicts the content', async () => {
    const r = await uploadAndExtractCv(form(TEXT_BYTES, 'cv.png', 'image/png'));
    expect(r.error).toMatch(/Unsupported file type/);
  });

  it('enforces the daily quota of five uploads', async () => {
    state.quota = { count: 5, error: null };
    const r = await uploadAndExtractCv(form(PDF_BYTES));
    expect(r).toEqual({ success: false, error: 'Daily upload limit reached. Please try again tomorrow.' });
    expect(state.uploads).toHaveLength(0);
  });

  it('fails closed when the quota check itself errors', async () => {
    state.quota = { count: 0, error: { message: 'db timeout' } };
    const r = await uploadAndExtractCv(form(PDF_BYTES));
    expect(r.error).toBe('Upload temporarily unavailable. Please try again later.');
    expect(state.uploads).toHaveLength(0);
  });
});

describe('EARS-UP-001 CV upload — storage and record creation', () => {
  it('returns a generic error when storage fails and creates no candidate', async () => {
    state.storageError = { message: 'bucket policy detail' };
    const r = await uploadAndExtractCv(form(PDF_BYTES));
    expect(r).toEqual({ success: false, error: 'Storage upload failed.' });
    expect(state.inserts).toHaveLength(0);
  });

  it('stores under the session user folder, with a sanitised name and a private content type', async () => {
    await uploadAndExtractCv(form(PDF_BYTES, '../../evil name?.pdf'));
    expect(state.uploads[0].path).toMatch(/^cvs\/u0000001-0000-4000-a000-000000000001\/\d+_/);
    // Path separators are removed from the name, so it cannot leave the user's folder.
    const fileSegment = state.uploads[0].path.split('/').slice(2).join('/');
    expect(fileSegment).not.toContain('/');
    expect(fileSegment).toMatch(/^[A-Za-z0-9._-]+$/);
    expect(state.uploads[0].contentType).toBe('application/pdf');
  });

  it('returns a generic error when the candidate insert fails', async () => {
    state.insertError = { message: 'constraint detail' };
    const r = await uploadAndExtractCv(form(PDF_BYTES));
    expect(r).toEqual({ success: false, error: 'Could not create candidate record.' });
  });

  it('ignores a candidate id supplied by the client and binds the row to the session user', async () => {
    await uploadAndExtractCv(form(PDF_BYTES, 'cv.pdf', 'application/pdf', {
      candidate_id: 'f0000001-0000-4000-a000-000000000009',
      user_id: 'f0000001-0000-4000-a000-000000000009',
    }));
    expect(state.inserts[0]).toMatchObject({ user_id: 'u0000001-0000-4000-a000-000000000001', source: 'upload' });
    expect(JSON.stringify(state.inserts[0])).not.toContain('f0000001');
  });
});

describe('EARS-UP-001 CV upload — extraction, audit and matching', () => {
  it('stores extraction results, audits the upload and schedules matching after the response', async () => {
    const r = await uploadAndExtractCv(form(PDF_BYTES));
    expect(r.success).toBe(true);
    expect(r.extraction?.full_name).toBe('Ana Muster');
    expect(state.updates[0]).toMatchObject({ full_name: 'Ana Muster', processing_status: 'review_needed' });
    expect(state.audits.map((a) => a.action)).toEqual(['cv.upload_attempted', 'cv.uploaded']);
    expect(state.audits[1]).toMatchObject({ actorId: 'u0000001-0000-4000-a000-000000000001', action: 'cv.uploaded' });
    expect(state.afterCallbacks).toHaveLength(1);
    expect(state.matchingCalls).toHaveLength(0);
    await state.afterCallbacks[0]();
    expect(state.matchingCalls).toEqual(['c0000001-0000-4000-a000-000000000001']);
  });

  it('returns a generic error and marks the row failed when extraction fails', async () => {
    state.extractionError = new Error('invalid JSON from provider: <raw text>');
    const r = await uploadAndExtractCv(form(PDF_BYTES));
    expect(r).toEqual({ success: false, error: 'We could not read this CV. Please try another file.' });
    expect(JSON.stringify(r)).not.toContain('raw text');
    expect(state.updates.at(-1)).toMatchObject({ processing_status: 'failed', failure_reason: 'Extraction failed' });
    expect(state.audits.map((a) => a.action)).toEqual(['cv.upload_attempted']);
    expect(state.afterCallbacks).toHaveLength(0);
  });

  it('is fail-closed on audit: no success and no matching when the audit write fails', async () => {
    state.auditError = new Error('audit down');
    const r = await uploadAndExtractCv(form(PDF_BYTES));
    expect(r.success).toBe(false);
    expect(state.updates.at(-1)).toMatchObject({ processing_status: 'failed' });
    expect(state.afterCallbacks).toHaveLength(0);
  });

  it('accepts PNG content with a matching signature', async () => {
    const r = await uploadAndExtractCv(form(PNG_BYTES, 'scan.png', 'image/png'));
    expect(r.success).toBe(true);
    expect(state.uploads[0].contentType).toBe('image/png');
    expect(state.inserts[0]).toMatchObject({ cv_file_type: 'image' });
  });
});

describe('A-03 quota counts attempts, not only successes', () => {
  it('counts both cv.uploaded and cv.upload_attempted in the quota query', async () => {
    await uploadAndExtractCv(form(PDF_BYTES));
    expect(state.quotaIn).toHaveLength(1);
    expect(state.quotaIn[0].column).toBe('action');
    expect(state.quotaIn[0].values).toEqual(expect.arrayContaining(['cv.uploaded', 'cv.upload_attempted']));
    expect(state.quotaEq.some((e) => e.column === 'action')).toBe(false);
  });

  it('records cv.upload_attempted even when extraction fails', async () => {
    state.extractionError = new Error('boom');
    const r = await uploadAndExtractCv(form(PDF_BYTES));
    expect(r.success).toBe(false);
    expect(state.audits).toHaveLength(1);
    expect(state.audits[0]).toMatchObject({ actorId: 'u0000001-0000-4000-a000-000000000001', action: 'cv.upload_attempted', entityType: 'user' });
  });

  it('records the attempt before the model is called', async () => {
    const claude = await import('@/lib/ai/claude');
    const order: string[] = [];
    vi.mocked(claude.requestJson).mockImplementationOnce(async () => {
      order.push(`model(audits=${state.audits.map((a) => a.action).join(',')})`);
      return state.extraction as never;
    });
    await uploadAndExtractCv(form(PDF_BYTES));
    expect(order).toEqual(['model(audits=cv.upload_attempted)']);
  });

  it('does not record an attempt for rejected files', async () => {
    await uploadAndExtractCv(form(TEXT_BYTES));
    expect(state.audits).toHaveLength(0);
  });

  it('is fail-closed: no storage, no model call when the attempt cannot be recorded', async () => {
    state.attemptAuditError = new Error('audit down');
    const r = await uploadAndExtractCv(form(PDF_BYTES));
    expect(r.success).toBe(false);
    expect(state.uploads).toHaveLength(0);
    expect(state.inserts).toHaveLength(0);
  });
});
