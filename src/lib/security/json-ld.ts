// ============================================================================
// MatchPoint AI — JSON-LD serialisation
// src/lib/security/json-ld.ts
//
// Job descriptions are untrusted (agencies can post them). Plain JSON.stringify
// does not escape "<", so a value containing "</script>" would break out of the
// <script> element. This escapes the characters that matter inside HTML.
// ============================================================================

export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
