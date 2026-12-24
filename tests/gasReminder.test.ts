import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

interface GasContext {
  buildSmartReminderCopyGas_: (
    task: Record<string, unknown>,
    minutesLeft: number,
    urgentThreshold: number,
    nowHour: number,
    dueShort: string,
  ) => { kind: string; title: string; body: string };
  checkDeadlineReminders_: (cfg: Record<string, unknown>) => { notified: number };
  supabaseRequest_: (...args: unknown[]) => unknown;
  notifyAllChannels_: (cfg: unknown, msg: Record<string, unknown>) => void;
  Utilities: { formatDate: (d: Date, tz: string, fmt: string) => string };
  Logger: { log: (...args: unknown[]) => void };
}

function loadGasSandbox(overrides: Partial<GasContext> = {}): GasContext {
  const code = fs.readFileSync(path.resolve(process.cwd(), 'gas/Code.gs'), 'utf8');
  const ctx: Record<string, unknown> = {
    Logger: { log: () => {} },
    Utilities: {
      formatDate: (d: Date, _tz: string, fmt: string) => {
        if (fmt === 'H') return String(d.getHours());
        return '15:20 27/12';
      },
    },
    ...overrides,
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  // Apply function overrides AFTER loading Code.gs so spies intercept calls cleanly
  for (const [k, v] of Object.entries(overrides)) {
    ctx[k] = v;
  }
  return ctx as unknown as GasContext;
}

describe('gas/Code.gs (Push-only smart reminders & time-of-day tone)', () => {
  it('generates friendly morning greeting and late-night sleep reminder tailored to event type', () => {
    const gas = loadGasSandbox();

    // Morning (08:00), 3 days before final exam
    const morningExam = gas.buildSmartReminderCopyGas_(
      {
        title: 'Thi Phân tích dữ liệu (NB.B203)',
        course_code: 'ITEC2303',
        source: 'manual',
        external_id: 'oumate-exam-1',
      },
      3 * 1440,
      4320,
      8,
      '15:20 27/12',
    );
    expect(morningExam.kind).toBe('final_exam');
    expect(morningExam.title).toBe('🎓 Thi • ITEC2303');
    expect(morningExam.title.length).toBeLessThanOrEqual(24);
    expect(morningExam.body.startsWith('Chào buổi sáng! ')).toBe(true);
    expect(morningExam.body).toContain('bạn đã ôn bài chưa');
    expect(morningExam.body).toContain('điểm A');

    // Late night (22:00), 24h before midterm
    const nightMidterm = gas.buildSmartReminderCopyGas_(
      {
        title: '[KIỂM TRA] Quản trị CSDL',
        course_code: 'ITEC4402',
        source: 'manual',
      },
      24 * 60,
      1440,
      22,
      '13:00 25/12',
    );
    expect(nightMidterm.kind).toBe('midterm');
    expect(nightMidterm.title).toBe('📝 Kiểm tra • ITEC4402');
    expect(nightMidterm.title.length).toBeLessThanOrEqual(24);
    expect(nightMidterm.body).toContain('bạn đã ôn bài chưa');
    expect(nightMidterm.body).toContain('Ôn xong nhớ ngủ sớm giữ sức nhé!');

    // Afternoon (14:00), 24h before presentation (no morning prefix, no late-night suffix)
    const afternoonPres = gas.buildSmartReminderCopyGas_(
      {
        title: '[THUYẾT TRÌNH] HTTTQL — Nhóm 4',
        course_code: 'MISY3301',
        source: 'manual',
      },
      24 * 60,
      1440,
      14,
      '07:00 25/12',
    );
    expect(afternoonPres.kind).toBe('presentation');
    expect(afternoonPres.title).toBe('🎤 Thuyết trình');
    expect(afternoonPres.title.length).toBeLessThanOrEqual(24);
    expect(afternoonPres.body).toContain('MISY3301');
    expect(afternoonPres.body).not.toContain('Chào buổi sáng');
    expect(afternoonPres.body).not.toContain('ngủ sớm');
    expect(afternoonPres.body).toContain('thuyết trình');

    // Late night (23:00), 24h before BTL report -> uses "Làm sớm rồi đi ngủ giữ sức nhé!"
    const nightReport = gas.buildSmartReminderCopyGas_(
      {
        title: '[BÁO CÁO BTL] Dự báo kinh doanh',
        course_code: 'BADM3326',
        source: 'manual',
      },
      24 * 60,
      1440,
      23,
      '23:59 25/12',
    );
    expect(nightReport.kind).toBe('report');
    expect(nightReport.title.length).toBeLessThanOrEqual(24);
    expect(nightReport.body).toContain('Làm sớm rồi đi ngủ giữ sức nhé!');

    // Ultra-urgent (30m before deadline at 08:00) -> skips "Chào buổi sáng!" so urgent alert leads immediately
    const urgentLms = gas.buildSmartReminderCopyGas_(
      {
        title: 'Nộp bài tập tuần 5 tới hạn',
        course_code: 'ITEC2303',
        source: 'lms',
      },
      30,
      30,
      8,
      '08:30 24/12',
    );
    expect(urgentLms.title.length).toBeLessThanOrEqual(24);
    expect(urgentLms.body.startsWith('Chào buổi sáng')).toBe(false);
    expect(urgentLms.body).not.toContain('tới hạn');
    expect(urgentLms.body).toContain('chốt nộp ngay');
  });

  it('always sets skipEmail: true on checkDeadlineReminders_ so deadline ticks never spam Gmail', () => {
    const dispatched: Record<string, unknown>[] = [];
    const dueIso = new Date(Date.now() + 2 * 3600_000).toISOString();

    const gas = loadGasSandbox({
      supabaseRequest_: (_cfg: unknown, method: unknown, reqPath: unknown) => {
        if (method === 'GET' && String(reqPath).includes('push_subscriptions')) {
          return [{ user_id: 'owner-1' }, { user_id: 'friend-2' }];
        }
        if (method === 'GET' && String(reqPath).includes('/rest/v1/tasks')) {
          return [
            {
              id: 'task-1',
              title: 'Thi Phân tích dữ liệu (NB.B203)',
              external_id: 'oumate-exam-1',
              course_code: 'ITEC2303',
              source: 'manual',
              due_at: dueIso,
              reminder_offsets: [10080, 4320, 1440, 120],
              sent_reminders: [10080, 4320, 1440],
            },
          ];
        }
        return [];
      },
      notifyAllChannels_: (_cfg: unknown, msg: Record<string, unknown>) => {
        dispatched.push(msg);
      },
    });

    const res = gas.checkDeadlineReminders_({
      supabaseUserId: 'owner-1',
      alertEmail: 'owner@example.com',
      appUrl: 'https://ou-studytrack.vercel.app',
    });

    expect(res.notified).toBe(2);
    expect(dispatched).toHaveLength(2);
    expect(dispatched.every((m) => m.skipEmail === true)).toBe(true);
    expect(dispatched.map((m) => m.targetUserId)).toEqual(['owner-1', 'friend-2']);
  });
});
