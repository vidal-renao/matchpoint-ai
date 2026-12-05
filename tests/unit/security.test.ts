import { describe, expect, it } from 'vitest';
import { isAdminEmail, parseAdminEmails } from '@/lib/auth/admin';
import { safeRedirectPath } from '@/lib/security/redirect';
import { serializeJsonLd } from '@/lib/security/json-ld';
import { detectCvFileType, mimeTypeFor } from '@/lib/security/file-signature';

describe('admin allow-list (fail-closed)', () => {
  it('denies everyone when ADMIN_EMAILS is unset or empty', () => {
    expect(isAdminEmail('vidal@example.com', undefined)).toBe(false);
    expect(isAdminEmail('vidal@example.com', '')).toBe(false);
    expect(isAdminEmail('vidal@example.com', ' , ,')).toBe(false);
  });

  it('denies users without an e-mail address', () => {
    expect(isAdminEmail(null, 'admin@example.com')).toBe(false);
    expect(isAdminEmail(undefined, 'admin@example.com')).toBe(false);
  });

  it('matches listed addresses case-insensitively and ignores whitespace', () => {
    expect(isAdminEmail('Admin@Example.com', ' admin@example.com , cto@example.com')).toBe(true);
    expect(isAdminEmail('other@example.com', 'admin@example.com')).toBe(false);
  });

  it('parses into a normalised set', () => {
    expect([...parseAdminEmails('A@x.ch, b@x.ch,,')]).toEqual(['a@x.ch', 'b@x.ch']);
  });
});

describe('safeRedirectPath', () => {
  const fallback = '/es/matches';

  it.each([
    ['/en/jobs', '/en/jobs'],
    ['/de/profile?tab=cv', '/de/profile?tab=cv'],
  ])('keeps same-origin path %s', (input, expected) => {
    expect(safeRedirectPath(input, fallback)).toBe(expected);
  });

  it.each([
    ['https://evil.example/phish', fallback],
    ['//evil.example', fallback],
    ['/\\evil.example', fallback],
    ['javascript:alert(1)', fallback],
    ['/ok\nSet-Cookie: x', fallback],
    ['', fallback],
    [null, fallback],
    [undefined, fallback],
  ])('rejects %j', (input, expected) => {
    expect(safeRedirectPath(input as string | null | undefined, fallback)).toBe(expected);
  });
});

describe('serializeJsonLd', () => {
  it('cannot close the surrounding script element', () => {
    const out = serializeJsonLd({ description: '</script><script>alert(1)</script>' });
    expect(out).not.toContain('</script');
    expect(out).not.toContain('<script');
  });

  it('still round-trips to the original value', () => {
    const value = { title: 'Dev & Ops <b>', n: 3 };
    expect(JSON.parse(serializeJsonLd(value))).toEqual(value);
  });
});

describe('detectCvFileType (magic bytes)', () => {
  const enc = (s: string) => new TextEncoder().encode(s);

  it('recognises PDF, PNG, JPEG and WebP', () => {
    expect(detectCvFileType(enc('%PDF-1.7\n'))).toBe('pdf');
    expect(detectCvFileType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('png');
    expect(detectCvFileType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg');
    expect(detectCvFileType(enc('RIFF\u0000\u0000\u0000\u0000WEBPVP8 '))).toBe('webp');
  });

  it('rejects HTML, scripts and truncated input', () => {
    expect(detectCvFileType(enc('<html><script>x</script></html>'))).toBeNull();
    expect(detectCvFileType(new Uint8Array([0x25, 0x50]))).toBeNull();
    expect(detectCvFileType(new Uint8Array([]))).toBeNull();
  });

  it('maps detected types to MIME types', () => {
    expect(mimeTypeFor('pdf')).toBe('application/pdf');
    expect(mimeTypeFor('webp')).toBe('image/webp');
  });
});
