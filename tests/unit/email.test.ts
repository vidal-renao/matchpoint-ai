import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sendHighScoreMatchEmail } from '@/lib/email/resend';

const sendMock = vi.hoisted(() => vi.fn());
vi.mock('resend', () => ({
  Resend: class {
    emails = { send: sendMock };
  },
}));

const base = { to: 'c@example.com', candidateName: 'Ana Test', jobTitle: 'Engineer', company: 'Acme', overallScore: 92 };

beforeEach(() => {
  process.env.RESEND_API_KEY = 'test-key';
  sendMock.mockReset();
  sendMock.mockResolvedValue({});
});

async function sent() {
  expect(sendMock).toHaveBeenCalledTimes(1);
  return sendMock.mock.calls[0][0] as { subject: string; html: string };
}

describe('sendHighScoreMatchEmail escaping (audit A-02)', () => {
  it('escapes HTML in job title, company and candidate name', async () => {
    await sendHighScoreMatchEmail({
      ...base,
      jobTitle: 'Dev <a href="https://evil.example">click</a>',
      company: '<img src=x onerror=alert(1)>',
      candidateName: '<script>alert(1)</script> Mallory',
    });
    const { html } = await sent();
    expect(html).not.toContain('<a href="https://evil.example">');
    expect(html).toContain('&lt;a href=&quot;https://evil.example&quot;&gt;');
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('<script>alert');
  });

  it('strips CR/LF from the subject and limits it to 200 chars', async () => {
    await sendHighScoreMatchEmail({ ...base, jobTitle: 'Dev\r\nBcc: victim@example.com\n' + 'x'.repeat(500) });
    const { subject } = await sent();
    expect(subject).not.toMatch(/[\r\n]/);
    expect(subject.length).toBeLessThanOrEqual(200);
  });
});
