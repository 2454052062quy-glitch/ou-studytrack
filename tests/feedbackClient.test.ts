import { describe, expect, it, vi } from 'vitest';
import {
  buildFeedbackResolvedNoticeCopy,
  normalizeFeedbackCategory,
  parseFeedbackPayload,
} from '../src/lib/feedbackClient';
import { buildInAppNotifications } from '../src/lib/notifications';

describe('feedbackClient (User Feedback, Owner Inbox & Resolved Thank-You Notices)', () => {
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
      status: 'resolved',
      message: 'Bàn phím bị zoom nhẹ trên iPhone.',
      senderName: 'Thảo',
      senderEmail: 'thao@example.com',
      senderUserId: '',
      device: 'iPhone',
      appPath: '/?tab=settings',
      resolved: true,
      resolvedAt: '2026-12-28T00:10:00Z',
      adminReply: '',
      repliedAt: null,
      userConfirm: null,
      userFollowUp: '',
      userConfirmedAt: null,
    });

    const plain = parseFeedbackPayload('Góp ý ngắn không có JSON', 'Fallback');
    expect(plain.category).toBe('other');
    expect(plain.message).toBe('Góp ý ngắn không có JSON');
    expect(plain.resolved).toBe(false);
  });

  it('builds warm thank-you in-app notifications when admin marks a user feedback resolved', () => {
    const now = new Date('2026-12-29T21:10:00+07:00');
    const copy = buildFeedbackResolvedNoticeCopy({
      id: 'fb-1',
      category: 'bug',
      resolvedAt: '2026-12-29T21:05:00+07:00',
      snippet: 'invalid input syntax for type integer: "1.5"',
    });
    expect(copy.title).toContain('Admin đã sửa lỗi');
    expect(copy.body).toContain('Cảm ơn bạn');
    expect(copy.body).toContain('chúc bạn học thật tốt');

    const hasFeatCopy = buildFeedbackResolvedNoticeCopy({
      id: 'fb-2',
      category: 'feature',
      status: 'has_feature',
      resolvedAt: '2026-12-29T21:05:00+07:00',
      adminReply: 'Bạn vào Lịch học -> Xếp ĐKMH -> bấm Đổi nhóm nhé!',
      snippet: 'Muốn đổi riêng 1 môn',
    });
    expect(hasFeatCopy.title).toContain('đã có sẵn');
    expect(hasFeatCopy.body).toContain('bấm Đổi nhóm');

    const declinedCopy = buildFeedbackResolvedNoticeCopy({
      id: 'fb-3',
      category: 'feature',
      status: 'declined',
      resolvedAt: '2026-12-29T21:05:00+07:00',
      adminReply: 'Hiện chưa hỗ trợ tự động đăng nhập cổng trường vì lý do bảo mật.',
      snippet: 'Tự động đăng nhập cổng OU',
    });
    expect(declinedCopy.title).toContain('Phản hồi');
    expect(declinedCopy.body).toContain('lý do bảo mật');

    const bell = buildInAppNotifications({
      tasks: [],
      sessions: [],
      weather: null,
      resolvedFeedbacks: [
        {
          id: 'fb-1',
          category: 'bug',
          resolvedAt: '2026-12-29T21:05:00+07:00',
          snippet: 'invalid input syntax for type integer: "1.5"',
        },
        {
          id: 'fb-old',
          category: 'feature',
          resolvedAt: '2026-11-01T00:00:00+07:00', // > 30 days old -> auto-expired
          snippet: 'Góp ý cũ',
        },
      ],
      now,
    });

    const fbNotif = bell.find((n) => n.id === 'feedback-resolved-fb-1');
    expect(fbNotif).toBeDefined();
    expect(fbNotif?.badge).toBe('Phản hồi từ Admin');
    expect(fbNotif?.body).toContain('admin đã sửa xong lỗi');
    expect(bell.some((n) => n.id === 'feedback-resolved-fb-old')).toBe(false);
  });

  it('sends thank-you push on admin PATCH resolve (once) and scopes GET ?mine=1 strictly to caller without PII', async () => {
    const pushCalls: { userId: string; payload: { title: string; body: string } }[] = [];
    const ownerId = 'owner-uuid-1';
    const studentId = 'student-uuid-2';
    const fb1Id = '11111111-1111-4111-b111-111111111111';
    const fb2Id = '22222222-2222-4222-b222-222222222222';

    const rows = [
      {
        id: fb1Id,
        user_id: ownerId,
        source: 'feedback',
        summary: '[Báo lỗi] Lỗi tín chỉ 1.5',
        created_at: '2026-12-29T13:50:00Z',
        details: JSON.stringify({
          category: 'bug',
          message: 'Lỗi kiểu dữ liệu 1.5 tín chỉ môn thể dục',
          senderName: 'Bạn SV A',
          senderEmail: 'student@ou.edu.vn',
          device: 'iPhone',
          appPath: '/',
          resolved: false,
          resolvedAt: null,
        }),
      },
      {
        id: fb2Id,
        user_id: ownerId,
        source: 'feedback',
        summary: '[Đề xuất] Góp ý người khác',
        created_at: '2026-12-29T13:00:00Z',
        details: JSON.stringify({
          category: 'feature',
          message: 'Góp ý riêng tư của người khác',
          senderName: 'Người khác',
          senderEmail: 'other@ou.edu.vn',
          senderUserId: 'other-user-3',
          device: 'Mac',
          appPath: '/',
          resolved: true,
          resolvedAt: '2026-12-29T13:30:00Z',
        }),
      },
    ];

    let activeCaller: { id: string; email?: string } | null = { id: ownerId, email: 'owner@ou.edu.vn' };

    const mockAdmin = {
      auth: {
        admin: {
          listUsers: vi.fn(async () => ({
            data: { users: [{ id: studentId, email: 'student@ou.edu.vn' }] },
            error: null,
          })),
        },
      },
      from: vi.fn(() => {
        const filters: Record<string, unknown> = {};
        let pendingUpdate: Record<string, unknown> | null = null;
        const builder: any = {
          select: () => builder,
          update: (patch: Record<string, unknown>) => {
            pendingUpdate = patch;
            return builder;
          },
          eq: (col: string, val: unknown) => {
            filters[col] = val;
            return builder;
          },
          order: () => builder,
          limit: async () => ({
            data: rows.filter((r) => (!filters.id || r.id === filters.id)),
            error: null,
          }),
          maybeSingle: async () => ({
            data: rows.find((r) => r.id === filters.id) ?? null,
            error: null,
          }),
          then: (resolve: (v: unknown) => void) => {
            if (pendingUpdate && filters.id) {
              const target = rows.find((r) => r.id === filters.id);
              if (target && typeof pendingUpdate.details === 'string') {
                target.details = pendingUpdate.details;
              }
            }
            resolve({ error: null });
          },
        };
        return builder;
      }),
    };

    vi.resetModules();
    vi.doMock('../api/_shared.js', () => ({
      applyApiCors: () => false,
      getSupabaseAdmin: () => mockAdmin,
      resolveOwnerUserId: async () => ownerId,
      sendPushToUser: async (userId: string, payload: { title: string; body: string }) => {
        pushCalls.push({ userId, payload });
        return { total: 1, sent: 1, failed: 0, removed: 0 };
      },
      verifyUserJwt: async () => activeCaller,
      verifyUserJwtDetailed: async () =>
        activeCaller
          ? { user: activeCaller, reason: 'ok' }
          : { user: null, reason: 'missing_header' },
    }));

    const feedbackModulePath = '../api/feedback.ts';
    const { default: handler } = (await import(/* @vite-ignore */ feedbackModulePath)) as {
      default: (req: any, res: any) => Promise<void>;
    };

    const callApi = async (req: Record<string, unknown>) => {
      let statusCode = 200;
      let body: any = null;
      const res = {
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(data: unknown) {
          body = data;
          return this;
        },
      };
      await handler(req, res);
      return { statusCode, body };
    };

    // 1. Admin responds with "Ghi nhận" + custom reply first -> sends Push with custom reply!
    const patchAck = await callApi({
      method: 'PATCH',
      headers: { authorization: 'Bearer owner-jwt' },
      body: {
        id: fb1Id,
        status: 'acknowledged',
        adminReply: 'Mình đã ghi nhận lỗi 1.5 tín chỉ và đang xử lý nhé!',
      },
    });
    expect(patchAck.statusCode).toBe(200);
    expect(patchAck.body).toMatchObject({
      ok: true,
      id: fb1Id,
      status: 'acknowledged',
      resolved: true,
      adminReply: 'Mình đã ghi nhận lỗi 1.5 tín chỉ và đang xử lý nhé!',
      notifiedPush: 1,
      hasUserTarget: true,
    });
    expect(pushCalls).toHaveLength(1);
    expect(pushCalls[0].userId).toBe(studentId);
    expect(pushCalls[0].payload.body).toContain('đang xử lý nhé');

    // Re-saving unchanged status + reply does NOT duplicate Push spam!
    const patchDup = await callApi({
      method: 'PATCH',
      headers: { authorization: 'Bearer owner-jwt' },
      body: {
        id: fb1Id,
        status: 'acknowledged',
        adminReply: 'Mình đã ghi nhận lỗi 1.5 tín chỉ và đang xử lý nhé!',
      },
    });
    expect(patchDup.body.notifiedPush).toBe(0);
    expect(pushCalls).toHaveLength(1);

    // 2. Admin later upgrades to "Đã sửa" with final message -> DOES send updated Push!
    const patch1 = await callApi({
      method: 'PATCH',
      headers: { authorization: 'Bearer owner-jwt' },
      body: {
        id: fb1Id,
        status: 'resolved',
        adminReply: 'Đã sửa xong lỗi 1.5 tín chỉ rồi, bạn tải lại app nhé!',
      },
    });
    expect(patch1.statusCode).toBe(200);
    expect(patch1.body).toMatchObject({
      ok: true,
      id: fb1Id,
      status: 'resolved',
      resolved: true,
      notifiedPush: 1,
      hasUserTarget: true,
    });
    expect(pushCalls).toHaveLength(2);
    expect(pushCalls[1].payload.body).toContain('admin đã sửa xong lỗi');
    expect(pushCalls[1].payload.body).toContain('tải lại app nhé');

    // 3. Student calls GET ?mine=1 -> receives ONLY their own feedback with adminReply, ZERO PII!
    activeCaller = { id: studentId, email: 'student@ou.edu.vn' };
    const mineRes = await callApi({
      method: 'GET',
      query: { mine: '1' },
      headers: { authorization: 'Bearer student-jwt' },
    });
    expect(mineRes.statusCode).toBe(200);
    expect(mineRes.body.resolvedFeedbacks).toHaveLength(1);
    expect(mineRes.body.resolvedFeedbacks[0]).toMatchObject({
      id: fb1Id,
      category: 'bug',
      status: 'resolved',
      adminReply: 'Đã sửa xong lỗi 1.5 tín chỉ rồi, bạn tải lại app nhé!',
    });
    expect(mineRes.body.resolvedFeedbacks[0].senderEmail).toBeUndefined();
    expect(mineRes.body.resolvedFeedbacks[0].senderName).toBeUndefined();

    // 3. Regular user calling admin GET (without mine=1) STILL sees empty inbox (isAdmin: false)
    const nonAdminRes = await callApi({
      method: 'GET',
      query: {},
      headers: { authorization: 'Bearer student-jwt' },
    });
    expect(nonAdminRes.body).toEqual({ ok: true, isAdmin: false, items: [] });

    // 4. Another user CANNOT confirm or reopen student's feedback (strict 403 ownership check)
    activeCaller = { id: 'other-user-3', email: 'other@ou.edu.vn' };
    const hijackRes = await callApi({
      method: 'POST',
      headers: { authorization: 'Bearer other-jwt' },
      body: { action: 'confirm', id: fb1Id, outcome: 'confirmed' },
    });
    expect(hijackRes.statusCode).toBe(403);

    // 5. Original student reports "Chưa ổn / Mô tả thêm" -> reopens to status='open', saves followUp & pushes owner!
    activeCaller = { id: studentId, email: 'student@ou.edu.vn' };
    const reopenRes = await callApi({
      method: 'POST',
      headers: { authorization: 'Bearer student-jwt' },
      body: {
        action: 'confirm',
        id: fb1Id,
        outcome: 'reopened',
        followUp: 'Trên iPhone vẫn bị báo lỗi ở môn thể dục 1.5 tín chỉ ạ.',
      },
    });
    expect(reopenRes.statusCode).toBe(200);
    expect(reopenRes.body).toMatchObject({ ok: true, id: fb1Id, outcome: 'reopened', status: 'open' });
    expect(pushCalls).toHaveLength(3);
    expect(pushCalls[2].userId).toBe(ownerId);
    expect(pushCalls[2].payload.title).toContain('vẫn còn lỗi');
    expect(pushCalls[2].payload.body).toContain('1.5 tín chỉ');

    // 6. Admin fixes again -> resets userConfirm to null so user gets a fresh verify prompt!
    activeCaller = { id: ownerId, email: 'owner@ou.edu.vn' };
    const patchFixedAgain = await callApi({
      method: 'PATCH',
      headers: { authorization: 'Bearer owner-jwt' },
      body: {
        id: fb1Id,
        status: 'resolved',
        adminReply: 'Đã sửa triệt để cả trên iPhone rồi nha!',
      },
    });
    expect(patchFixedAgain.statusCode).toBe(200);
    expect(patchFixedAgain.body.status).toBe('resolved');

    // 7. Student confirms "Đã ổn rồi" -> saved cleanly and returned on GET ?mine=1 (no spam push to owner)
    activeCaller = { id: studentId, email: 'student@ou.edu.vn' };
    const confirmOk = await callApi({
      method: 'POST',
      headers: { authorization: 'Bearer student-jwt' },
      body: { action: 'confirm', id: fb1Id, outcome: 'confirmed' },
    });
    expect(confirmOk.statusCode).toBe(200);
    expect(confirmOk.body).toMatchObject({ ok: true, id: fb1Id, outcome: 'confirmed', status: 'resolved' });

    const mineAfterConfirm = await callApi({
      method: 'GET',
      query: { mine: '1' },
      headers: { authorization: 'Bearer student-jwt' },
    });
    expect(mineAfterConfirm.body.resolvedFeedbacks[0]).toMatchObject({
      id: fb1Id,
      userConfirm: 'confirmed',
    });

    vi.doUnmock('../api/_shared.js');
  });
});
