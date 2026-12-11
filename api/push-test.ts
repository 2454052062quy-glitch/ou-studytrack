import type { VercelRequest, VercelResponse } from '@vercel/node';
import { sendPushToUser, verifyUserJwt } from './_shared.js';

/**
 * Authenticated endpoint triggered from PWA Settings to test Push on Mac & iPhone.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const user = await verifyUserJwt(req);
    if (!user) {
      return res.status(401).json({ error: 'Chưa đăng nhập hợp lệ.' });
    }

    const body =
      req.body && typeof req.body === 'object'
        ? (req.body as {
            title?: string;
            body?: string;
            url?: string;
            tag?: string;
          })
        : {};

    const result = await sendPushToUser(user.id, {
      title: body.title?.trim() || 'OU StudyTrack — Kết nối thành công!',
      body:
        body.body?.trim() ||
        'Thông báo đẩy trên thiết bị này đã sẵn sàng báo deadline LMS & ĐRL tức thì.',
      url: body.url?.trim() || '/',
      tag: body.tag?.trim() || 'ou-track-test',
    });

    if (result.sent === 0) {
      return res.status(200).json({
        ok: true,
        message: 'Chưa có thiết bị nào đăng ký Push (hãy bấm "Bật Push trên thiết bị này" trước).',
        ...result,
      });
    }

    return res.status(200).json({
      ok: true,
      message: `Đã gửi Push thử nghiệm tới ${result.sent} thiết bị!`,
      ...result,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Test push failed';
    return res.status(500).json({ ok: false, error: message });
  }
}
