import { describe, expect, it } from 'vitest';
import {
  normalizeFeedbackCategory,
  parseFeedbackPayload,
} from '../src/lib/feedbackClient';

describe('feedbackClient (User Feedback & Owner Inbox helpers)', () => {
  it('normalizes valid and unknown feedback categories cleanly', () => {
    expect(normalizeFeedbackCategory('bug')).toBe('bug');
    expect(normalizeFeedbackCategory('feature')).toBe('feature');
    expect(normalizeFeedbackCategory('ui')).toBe('ui');
    expect(normalizeFeedbackCategory('other')).toBe('other');
    expect(normalizeFeedbackCategory('invalid')).toBe('other');
    expect(normalizeFeedbackCategory(null)).toBe('other');
  });

  it('parses structured JSON feedback details and falls back gracefully on plain text', () => {
    const parsed = parseFeedbackPayload(
      JSON.stringify({
        category: 'bug',
        message: 'Bàn phím bị zoom nhẹ trên iPhone.',
        senderName: 'Thảo',
        senderEmail: 'thao@example.com',
        device: 'iPhone',
        appPath: '/?tab=settings',
        resolved: true,
        resolvedAt: '2026-12-28T00:10:00Z',
      }),
      '[Báo lỗi] Bàn phím...',
    );

    expect(parsed).toEqual({
      category: 'bug',
      message: 'Bàn phím bị zoom nhẹ trên iPhone.',
      senderName: 'Thảo',
      senderEmail: 'thao@example.com',
      device: 'iPhone',
      appPath: '/?tab=settings',
      resolved: true,
      resolvedAt: '2026-12-28T00:10:00Z',
    });

    const plain = parseFeedbackPayload('Góp ý ngắn không có JSON', 'Fallback');
    expect(plain.category).toBe('other');
    expect(plain.message).toBe('Góp ý ngắn không có JSON');
    expect(plain.resolved).toBe(false);
  });
});
