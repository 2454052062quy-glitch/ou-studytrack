import { describe, expect, it } from 'vitest';
import { evaluateLmsLinkHealth } from '../src/lib/lmsLinkHealth';
import { buildInAppNotifications } from '../src/lib/notifications';

describe('lmsLinkHealth (60-day expiry, short preset & semester mismatch detection)', () => {
  const baseUrl =
    'https://lms.ou.edu.vn/261/calendar/export_execute.php?userid=1529&authtoken=abc&preset_what=all&preset_time=recentupcoming';

  it('reports ok when link is fresh and warns at <= 7 days remaining and >= 60 days expired', () => {
    const updatedAt = '2026-10-01T08:00:00+07:00';

    const fresh = evaluateLmsLinkHealth({
      lmsIcsUrl: baseUrl,
      lmsUrlUpdatedAt: updatedAt,
      semesterKey: '20261',
      now: new Date('2026-10-20T08:00:00+07:00'), // 19 days used
    });
    expect(fresh.status).toBe('ok');
    expect(fresh.daysUsed).toBe(19);
    expect(fresh.daysLeft).toBe(41);

    const expiring = evaluateLmsLinkHealth({
      lmsIcsUrl: baseUrl,
      lmsUrlUpdatedAt: updatedAt,
      semesterKey: '20261',
      now: new Date('2026-11-25T08:00:00+07:00'), // 55 days used -> 5 days left
    });
    expect(expiring.status).toBe('expiring');
    expect(expiring.daysLeft).toBe(5);
    expect(expiring.badge).toContain('5 ngày');

    const expired = evaluateLmsLinkHealth({
      lmsIcsUrl: baseUrl,
      lmsUrlUpdatedAt: updatedAt,
      semesterKey: '20261',
      now: new Date('2026-12-05T08:00:00+07:00'), // 65 days used
    });
    expect(expired.status).toBe('expired');
    expect(expired.badge).toContain('quá 60 ngày');
  });

  it('flags semester mismatch and short 7-day weeknow preset, and surfaces them in the Notification Bell', () => {
    const mismatch = evaluateLmsLinkHealth({
      lmsIcsUrl: baseUrl,
      lmsUrlUpdatedAt: '2026-12-20T08:00:00+07:00',
      semesterKey: '20262',
      now: new Date('2026-12-27T08:00:00+07:00'),
    });
    expect(mismatch.status).toBe('semester_mismatch');
    expect(mismatch.badge).toContain('/261/');

    const weekUrl = baseUrl.replace('preset_time=recentupcoming', 'preset_time=weeknow');
    const shortPreset = evaluateLmsLinkHealth({
      lmsIcsUrl: weekUrl,
      lmsUrlUpdatedAt: '2026-12-26T08:00:00+07:00',
      semesterKey: '20261',
      now: new Date('2026-12-27T08:00:00+07:00'),
    });
    expect(shortPreset.status).toBe('short_preset');
    expect(shortPreset.maxDays).toBe(7);

    const bellItems = buildInAppNotifications({
      tasks: [],
      sessions: [],
      weather: null,
      lmsIcsUrl: baseUrl,
      lmsUrlUpdatedAt: '2026-10-01T08:00:00+07:00',
      semesterKey: '20261',
      now: new Date('2026-11-26T08:00:00+07:00'), // 56 days -> 4 days left
    });
    const lmsAlert = bellItems.find((i) => i.id.startsWith('lms-link-'));
    expect(lmsAlert).toBeDefined();
    expect(lmsAlert?.actionTab).toBe('settings');
    expect(lmsAlert?.title).toContain('sắp hết hạn');
  });
});
