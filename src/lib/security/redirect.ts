// ============================================================================
// MatchPoint AI — Safe redirect targets
// src/lib/security/redirect.ts
// ============================================================================

/**
 * Accepts only same-origin relative paths (e.g. "/es/matches").
 * Rejects absolute URLs, protocol-relative "//host", backslash tricks and
 * control characters. Anything else falls back to `fallback`.
 */
export function safeRedirectPath(raw: string | null | undefined, fallback: string): string {
  if (!raw || typeof raw !== 'string') return fallback;
  if (raw.length > 512) return fallback;
  if (!raw.startsWith('/')) return fallback;
  if (raw.startsWith('//') || raw.startsWith('/\\')) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(raw)) return fallback;
  return raw;
}
