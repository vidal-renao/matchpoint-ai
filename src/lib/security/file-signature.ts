// ============================================================================
// MatchPoint AI — CV file signature (magic-byte) detection
// src/lib/security/file-signature.ts
//
// The browser-declared MIME type is untrusted. The first bytes of the upload
// decide what the file really is.
// ============================================================================

export type DetectedCvType = 'pdf' | 'png' | 'jpeg' | 'webp';

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((byte, i) => bytes[offset + i] === byte);
}

export function detectCvFileType(bytes: Uint8Array): DetectedCvType | null {
  // %PDF-
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf';
  // \x89PNG\r\n\x1a\n
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  // JPEG SOI + first marker
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'jpeg';
  // RIFF....WEBP
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return 'webp';
  }
  return null;
}

/** Maps a detected type to the MIME type Claude's API expects. */
export function mimeTypeFor(type: DetectedCvType): string {
  switch (type) {
    case 'pdf': return 'application/pdf';
    case 'png': return 'image/png';
    case 'jpeg': return 'image/jpeg';
    case 'webp': return 'image/webp';
  }
}
