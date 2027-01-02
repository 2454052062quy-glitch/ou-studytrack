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
  buildPostExamComfortCopyGas_: (
    task: Record<string, unknown>,
    remainingExamsCount: number,
  ) => { title: string; body: string };
  evaluateLmsLinkExpiryGas_: (
    lmsUrl: string,
    updatedAtIso: string,
    semesterKey: string,
    now: Date,
  ) => { stage: string; title: string; body: string } | null;
  getHolidayPushForDateGas_: (
    ymd: string,
    nowHour: number,
  ) => { id: string; year: number; title: string; body: string } | null;
  evaluateEveningTimingGas_: (
    nowMs: number,
    todayYmd: string,
    targetTime: string,
  ) => { mode: string; waitMs: number; targetEpochMs: number; targetHm: string };
  checkSeasonalHolidayPush_: (
    cfg: Record<string, unknown>,
    forceTest: boolean,
  ) => { sent: number; summary: string };
  checkDeadlineReminders_: (cfg: Record<string, unknown>) => { notified: number };
  checkEveningBriefing_: (
    cfg: Record<string, unknown>,
    forceSend: boolean,
    opts?: Record<string, unknown>,
  ) => { sent: boolean; sleptMs: number; summary: string };
  prepareEveningBriefingForUser_: (
    cfg: Record<string, unknown>,
    targetUserId: string,
    forceSend: boolean,
    weatherCache: Record<string, unknown>,
    opts?: Record<string, unknown>,
  ) => { mode: string; summary: string; payload?: Record<string, unknown> };
  ensureFiveMinuteTrigger_: () => boolean;
  ScriptApp?: {
    getProjectTriggers: () => Array<{ getHandlerFunction: () => string }>;
    deleteTrigger: (t: unknown) => void;
    newTrigger: (fn: string) => {
      timeBased: () => {
        everyMinutes: (n: number) => { create: () => void };
      };
    };
  };
  dispatchLmsBatchEmail_: (cfg: Record<string, unknown>, items: Record<string, unknown>[]) => boolean;
  PropertiesService?: {
    getScriptProperties: () => {
      getProperty: (k: string) => string | null;
      setProperty: (k: string, v: string) => void;
    };
  };
  supabaseRequest_: (...args: unknown[]) => unknown;
  notifyAllChannels_: (cfg: unknown, msg: Record<string, unknown>) => void;
  MailApp?: { sendEmail: (opts: Record<string, unknown>) => void };
  UrlFetchApp?: {
    fetch?: (...args: unknown[]) => unknown;
    fetchAll?: (reqs: Record<string, unknown>[]) => unknown[];
  };
  Utilities: {
    formatDate: (d: Date, tz: string, fmt: string) => string;
    sleep?: (ms: number) => void;
  };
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
    expect(morningExam.body).not.toMatch(/thi\s+thi/i);

    // 24h exam reminder must NEVER duplicate "Mai thi Thi ..."
    const eveExam = gas.buildSmartReminderCopyGas_(
      {
        title: 'Thi Hệ thống thông tin quản lý (NB.C203)',
        course_code: 'MISY3301',
        source: 'manual',
        external_id: 'oumate-exam-misy',
      },
      24 * 60,
      1440,
      15,
      '15:20 27/12',
    );
    expect(eveExam.body).toContain('Mai thi Hệ thống thông tin quản lý (NB.C203)');
    expect(eveExam.body).not.toMatch(/thi\s+thi/i);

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

  it('merges >= 2 new/updated LMS items in the same sync run into 1 single digest email', () => {
    const sentEmails: Record<string, unknown>[] = [];
    const gas = loadGasSandbox({
      MailApp: {
        sendEmail: (opts: Record<string, unknown>) => {
          sentEmails.push(opts);
        },
      },
    });

    const cfg = {
      alertEmail: 'owner@example.com',
      appUrl: 'https://ou-studytrack.vercel.app',
    };

    // 3 new LMS items from GLAW1315 -> exactly 1 digest email containing all 3 items!
    const ok = gas.dispatchLmsBatchEmail_(cfg, [
      {
        kind: 'new',
        summary: 'Ôn tập lý luận về Nhà nước',
        courseCode: 'GLAW1315',
        dueDate: new Date('2026-12-31T00:00:00+07:00'),
        description: '',
        url: 'https://lms.ou.edu.vn/261/mod/forum/view.php?id=1',
      },
      {
        kind: 'new',
        summary: 'Ôn tập lý luận về Pháp luật',
        courseCode: 'GLAW1315',
        dueDate: new Date('2026-12-31T00:00:00+07:00'),
        description: '',
        url: 'https://lms.ou.edu.vn/261/mod/forum/view.php?id=2',
      },
      {
        kind: 'new',
        summary: 'Thảo luận Bộ luật Dân sự',
        courseCode: 'GLAW1315',
        dueDate: new Date('2026-12-31T00:00:00+07:00'),
        description: '',
        url: 'https://lms.ou.edu.vn/261/mod/forum/view.php?id=3',
      },
    ]);

    expect(ok).toBe(true);
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].subject).toBe('📌 3 bài LMS mới (GLAW1315)');
    expect(String(sentEmails[0].htmlBody)).toContain('Ôn tập lý luận về Nhà nước');
    expect(String(sentEmails[0].htmlBody)).toContain('Ôn tập lý luận về Pháp luật');
    expect(String(sentEmails[0].htmlBody)).toContain('Thảo luận Bộ luật Dân sự');
  });

  it('sends a varied, comforting post-exam Push ~95–240 mins after a final exam finishes and deduplicates with sentinel -999', () => {
    const dispatched: Record<string, unknown>[] = [];
    const patchedBodies: Record<string, unknown>[] = [];
    const started2hAgo = new Date(Date.now() - 120 * 60_000).toISOString();

    const gas = loadGasSandbox({
      supabaseRequest_: (_cfg: unknown, method: unknown, reqPath: unknown, payload: unknown) => {
        if (method === 'GET' && String(reqPath).includes('push_subscriptions')) {
          return [{ user_id: 'owner-1' }];
        }
        if (method === 'GET' && String(reqPath).includes('due_at=gt.')) {
          // 1 more exam coming later in the term
          return [
            {
              id: 'future-exam',
              title: 'Thi Dự báo trong kinh doanh',
              external_id: 'oumate-exam-2',
              course_code: 'BADM3326',
              source: 'manual',
            },
          ];
        }
        if (method === 'GET' && String(reqPath).includes('/rest/v1/tasks')) {
          return [
            {
              id: 'exam-done-1',
              title: 'Thi Hệ thống thông tin quản lý (NB.C203)',
              external_id: 'oumate-exam-1',
              course_code: 'MISY3301',
              source: 'manual',
              due_at: started2hAgo,
              reminder_offsets: [10080, 4320, 1440, 120],
              sent_reminders: [10080, 4320, 1440, 120],
            },
          ];
        }
        if (method === 'PATCH') {
          patchedBodies.push(payload as Record<string, unknown>);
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

    expect(res.notified).toBe(1);
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0].skipEmail).toBe(true);
    expect(dispatched[0].title).toBe('🎉 Xong • MISY3301');
    expect(String(dispatched[0].title).length).toBeLessThanOrEqual(24);
    expect(String(dispatched[0].body)).toContain('Hệ thống thông tin quản lý');
    expect(String(dispatched[0].body)).toContain('Giả lập điểm');
    expect(String(dispatched[0].body)).not.toContain('(NB.C203)');
    expect(dispatched[0].url).toBe('https://ou-studytrack.vercel.app/?tab=grades&sub=simulator');
    expect(patchedBodies[0].sent_reminders).toContain(-999);

    // Final exam of the semester gets a special celebration message
    const lastExamMsg = gas.buildPostExamComfortCopyGas_(
      {
        title: 'Thi Dự báo trong kinh doanh (NB.C207)',
        course_code: 'BADM3326',
        source: 'manual',
        external_id: 'oumate-exam-last',
      },
      0,
    );
    expect(lastExamMsg.title).toBe('🎊 Xong kỳ thi rồi!!');
    expect(lastExamMsg.body).toContain('môn cuối (Dự báo trong kinh doanh)');
    expect(lastExamMsg.body).toContain('Giả lập điểm');
  });

  it('evaluates LMS .ics link expiry in GAS with compact iPhone-safe titles (<= 24 chars)', () => {
    const gas = loadGasSandbox();
    const url =
      'https://lms.ou.edu.vn/261/calendar/export_execute.php?userid=1529&authtoken=xyz&preset_time=recentupcoming';

    // Fresh (20 days used) -> null (no alert)
    expect(
      gas.evaluateLmsLinkExpiryGas_(
        url,
        '2026-10-01T00:00:00Z',
        '20261',
        new Date('2026-10-21T00:00:00Z'),
      ),
    ).toBeNull();

    // 55 days used -> warn_7d
    const warn7 = gas.evaluateLmsLinkExpiryGas_(
      url,
      '2026-10-01T00:00:00Z',
      '20261',
      new Date('2026-11-25T00:00:00Z'),
    );
    expect(warn7?.stage).toBe('warn_7d');
    expect(warn7?.title.length).toBeLessThanOrEqual(24);
    expect(warn7?.body).toContain('còn 5 ngày');

    // 62 days used -> expired
    const expired = gas.evaluateLmsLinkExpiryGas_(
      url,
      '2026-10-01T00:00:00Z',
      '20261',
      new Date('2026-12-02T00:00:00Z'),
    );
    expect(expired?.stage).toBe('expired');
    expect(expired?.title).toBe('⚠️ Link LMS đã hết hạn!');
    expect(expired?.title.length).toBeLessThanOrEqual(24);

    // Semester mismatch (/261/ vs 20262) -> mismatch alert
    const mismatch = gas.evaluateLmsLinkExpiryGas_(
      url,
      '2026-12-20T00:00:00Z',
      '20262',
      new Date('2026-12-27T00:00:00Z'),
    );
    expect(mismatch?.stage).toBe('mismatch_261_262');
    expect(mismatch?.title.length).toBeLessThanOrEqual(24);

    // preset_time=custom (1-year custom range) stays healthy at day 90 (does NOT expire at 60 days!)
    const customUrl = url.replace('preset_time=recentupcoming', 'preset_time=custom');
    expect(
      gas.evaluateLmsLinkExpiryGas_(
        customUrl,
        '2026-12-23T00:00:00Z',
        '20261',
        new Date('2027-03-23T00:00:00Z'),
      ),
    ).toBeNull();
  });

  it('triggers seasonal Vietnamese holiday Push greetings at proper hours with iPhone-safe titles (<= 24 chars)', () => {
    const gas = loadGasSandbox();

    // New Year morning 08:00+ (blocked before 08:00 so it never wakes students)
    expect(gas.getHolidayPushForDateGas_('2027-01-01', 6)).toBeNull();
    const ny = gas.getHolidayPushForDateGas_('2027-01-01', 8);
    expect(ny?.id).toBe('new_year');
    expect(ny?.title).toBe('🎆 Năm mới 2027!');
    expect(ny!.title.length).toBeLessThanOrEqual(24);

    // Exact VN Lunar Tết 2027 = 2027-02-06
    const tet = gas.getHolidayPushForDateGas_('2027-02-06', 9);
    expect(tet?.id).toBe('tet');
    expect(tet?.title).toBe('🌼 Chúc Mừng Tết 2027');
    expect(tet!.title.length).toBeLessThanOrEqual(24);

    // Exact VN Lunar Mid-Autumn 2027 = 2027-09-15 (evening 18:00+ only)
    expect(gas.getHolidayPushForDateGas_('2027-09-15', 14)).toBeNull();
    const mid = gas.getHolidayPushForDateGas_('2027-09-15', 18);
    expect(mid?.id).toBe('mid_autumn');
    expect(mid!.title.length).toBeLessThanOrEqual(24);

    // Christmas Eve 24/12 (evening 18:00+ only)
    expect(gas.getHolidayPushForDateGas_('2026-12-24', 10)).toBeNull();
    const xmas = gas.getHolidayPushForDateGas_('2026-12-24', 18);
    expect(xmas?.id).toBe('christmas');
    expect(xmas!.title.length).toBeLessThanOrEqual(24);

    // All remaining fixed holidays have titles <= 24 chars
    for (const ymd of ['2027-03-08', '2027-04-30', '2027-09-02', '2027-10-20', '2027-11-20']) {
      const h = gas.getHolidayPushForDateGas_(ymd, 8);
      expect(h).not.toBeNull();
      expect(h!.title.length).toBeLessThanOrEqual(24);
    }

    // Regular day -> null
    expect(gas.getHolidayPushForDateGas_('2027-06-10', 10)).toBeNull();
  });

  it('covers 100% of a 5-minute trigger cycle (including GAS jitter up to 5m15s) for exact 21:00:00 delivery', () => {
    const gas = loadGasSandbox();
    const ymd = '2026-12-28';
    const targetMs = new Date('2026-12-28T21:00:00+07:00').getTime();

    // 20:54:30 -> 330s before 21:00 -> skip (next 5-min tick lands safely inside 315s pre-wait window!)
    expect(gas.evaluateEveningTimingGas_(targetMs - 330_000, ymd, '21:00').mode).toBe('skip');

    // Every trigger landing in [20:54:45 .. 20:59:59] enters 'prewait' to sleep cleanly until 21:00:00!
    for (const secsBefore of [315, 290, 270, 240, 180, 120, 60, 10]) {
      const res = gas.evaluateEveningTimingGas_(targetMs - secsBefore * 1000, ymd, '21:00');
      expect(res.mode).toBe('prewait');
      expect(res.waitMs).toBe(secsBefore * 1000);
      expect(res.targetEpochMs).toBe(targetMs);
    }

    // 21:00:00 .. 22:30:00 -> send_now immediately
    expect(gas.evaluateEveningTimingGas_(targetMs, ymd, '21:00').mode).toBe('send_now');
    expect(gas.evaluateEveningTimingGas_(targetMs + 15_000, ymd, '21:00').mode).toBe('send_now');

    // Past 90-minute window -> skip
    expect(gas.evaluateEveningTimingGas_(targetMs + 95 * 60_000, ymd, '21:00').mode).toBe('skip');
  });

  it('bulk-loads evening briefing data and dispatches multi-user pushes in parallel via UrlFetchApp.fetchAll', () => {
    const fetchAllBatches: Record<string, unknown>[][] = [];
    const propsStore = new Map<string, string>();
    let supabaseCalls = 0;

    const gas = loadGasSandbox({
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (k: string) => propsStore.get(k) ?? null,
          setProperty: (k: string, v: string) => {
            propsStore.set(k, v);
          },
        }),
      },
      Utilities: {
        formatDate: (_d: Date, _tz: string, fmt: string) => {
          if (fmt === 'yyyy-MM-dd') return '2026-12-28';
          if (fmt === 'dd/MM') return '29/12';
          if (fmt === 'u') return '2';
          return '07:00';
        },
        sleep: () => {},
      },
      UrlFetchApp: {
        fetchAll: (reqs: Record<string, unknown>[]) => {
          fetchAllBatches.push(reqs);
          return reqs.map(() => ({ getResponseCode: () => 200 }));
        },
      },
      evaluateEveningTimingGas_: () => ({
        mode: 'send_now',
        waitMs: 0,
        targetEpochMs: Date.now(),
        targetHm: '21:00',
      }),
      supabaseRequest_: (_cfg: unknown, _method: unknown, reqPath: unknown) => {
        supabaseCalls += 1;
        const p = String(reqPath);
        if (p.includes('push_subscriptions')) {
          return [{ user_id: 'u-1' }, { user_id: 'u-2' }, { user_id: 'u-3' }];
        }
        if (p.includes('user_settings')) {
          return [
            { user_id: 'u-1', evening_report_enabled: true, evening_report_time: '21:00' },
            { user_id: 'u-2', evening_report_enabled: true, evening_report_time: '21:00' },
            { user_id: 'u-3', evening_report_enabled: true, evening_report_time: '21:00' },
          ];
        }
        if (p.includes('class_sessions')) {
          return [
            {
              user_id: 'u-1',
              course_code: 'ITEC2303',
              course_name: 'Phân tích dữ liệu',
              start_at: '2026-12-29T07:00:00+07:00',
              end_at: '2026-12-29T11:30:00+07:00',
              room: 'NBS_ONLINE001',
              is_online: true,
              start_period: 1,
            },
            {
              user_id: 'u-2',
              course_code: 'MISY3301',
              course_name: 'HTTTQL',
              start_at: '2026-12-29T07:00:00+07:00',
              end_at: '2026-12-29T11:30:00+07:00',
              room: 'NBS_ONLINE002',
              is_online: true,
              start_period: 1,
            },
            {
              user_id: 'u-3',
              course_code: 'BADM2304',
              course_name: 'Quản trị chiến lược',
              start_at: '2026-12-29T07:00:00+07:00',
              end_at: '2026-12-29T11:30:00+07:00',
              room: 'NBS_ONLINE003',
              is_online: true,
              start_period: 1,
            },
          ];
        }
        return [];
      },
    });

    const res = gas.checkEveningBriefing_(
      {
        supabaseUserId: 'u-1',
        pushApiUrl: 'https://oumate.vercel.app/api/push-send',
        pushWebhookSecret: 'secret-123',
        appUrl: 'https://oumate.vercel.app',
      },
      false,
    );

    expect(res.sent).toBe(true);
    expect(res.summary).toContain('3 tài khoản');
    // Bulk loading uses only 5 total Supabase queries for 3 users (instead of 1 + 3*4 = 13+ sequential queries!)
    expect(supabaseCalls).toBeLessThanOrEqual(6);
    // All 3 users dispatched simultaneously in 1 parallel fetchAll batch!
    expect(fetchAllBatches).toHaveLength(1);
    expect(fetchAllBatches[0]).toHaveLength(3);
  });

  it('skips automatic evening push and avoids "Trống lịch học" on test send when user has not imported TKB', () => {
    const gas = loadGasSandbox({
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: () => null,
          setProperty: () => {},
        }),
      },
      Utilities: {
        formatDate: (_d: Date, _tz: string, fmt: string) => {
          if (fmt === 'yyyy-MM-dd') return '2026-12-28';
          if (fmt === 'dd/MM') return '29/12';
          if (fmt === 'u') return '2';
          return '21:00';
        },
      },
      evaluateEveningTimingGas_: () => ({
        mode: 'send_now',
        waitMs: 0,
        targetEpochMs: Date.now(),
        targetHm: '21:00',
      }),
      supabaseRequest_: (_cfg: unknown, _method: unknown, reqPath: unknown) => {
        if (String(reqPath).includes('user_settings')) {
          return [{ evening_report_enabled: true, evening_report_time: '21:00', evening_report_email: false }];
        }
        return [];
      },
    });

    const cfg = { supabaseUserId: 'new-user-1', appUrl: 'https://ou-studytrack.vercel.app' };
    // Automatic scheduled push -> skipped cleanly (no misleading "Trống lịch học" spam!)
    const autoRes = gas.prepareEveningBriefingForUser_(cfg, 'new-user-1', false, {});
    expect(autoRes.mode).toBe('skip');
    expect(autoRes.summary).toContain('chưa nạp TKB');

    // Manual "Gửi thử báo cáo tối" -> honest prompt to import TKB instead of "Trống lịch học"
    const testRes = gas.prepareEveningBriefingForUser_(cfg, 'new-user-1', true, {});
    expect(testRes.mode).toBe('send_now');
    expect(testRes.payload?.title).toBe('📋 Chưa nhập thời khóa biểu');
    expect(String(testRes.payload?.body)).toContain('chưa nhập thời khóa biểu');
    expect(String(testRes.payload?.body)).not.toContain('Không có tiết học');
  });

  it('automatically upgrades a legacy 10-minute Apps Script trigger to 5 minutes once on next tick', () => {
    const propsStore = new Map<string, string>();
    let deletedCount = 0;
    const createdIntervals: number[] = [];

    const gas = loadGasSandbox({
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (k: string) => propsStore.get(k) ?? null,
          setProperty: (k: string, v: string) => {
            propsStore.set(k, v);
          },
        }),
      },
      ScriptApp: {
        getProjectTriggers: () => [
          { getHandlerFunction: () => 'runScheduledSync' },
          { getHandlerFunction: () => 'otherHandler' },
        ],
        deleteTrigger: () => {
          deletedCount += 1;
        },
        newTrigger: () => ({
          timeBased: () => ({
            everyMinutes: (n: number) => ({
              create: () => {
                createdIntervals.push(n);
              },
            }),
          }),
        }),
      },
    });

    // First run upgrades 10m -> 5m automatically
    expect(gas.ensureFiveMinuteTrigger_()).toBe(true);
    expect(deletedCount).toBe(1);
    expect(createdIntervals).toEqual([5]);
    expect(propsStore.get('OUMATE_TRIGGER_INTERVAL_V2')).toBe('5m');

    // Subsequent runs are a fast no-op
    expect(gas.ensureFiveMinuteTrigger_()).toBe(false);
    expect(createdIntervals).toEqual([5]);
  });
});
