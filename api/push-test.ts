import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  applyApiCors,
  isLegacyDomainOrigin,
  sendPushToUser,
  verifyUserJwtDetailed,
} from './_shared.js';

/**
 * Authenticated endpoint triggered from PWA Settings to test Push on Mac & iPhone.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (applyApiCors(req, res)) return;
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const auth = await verifyUserJwtDetailed(req);
    if (!auth.user) {
      if (auth.reason === 'missing_header' && isLegacyDomainOrigin(req)) {
        return res.status(401).json({
          error:
            'Bạn đang mở App ở địa chỉ cũ (ou-studytrack.vercel.app) nên trình duyệt tự xóa phiên đăng nhập khi chuyển hướng. Hãy xóa icon cũ ngoài màn hình chính, mở Safari vào https://oumate.vercel.app rồi Thêm vào MH chính lại nhé!',
        });
      }
      const extra = auth.detail ? ` (${auth.detail})` : '';
      return res.status(401).json({
        error: `Phiên đăng nhập chưa hợp lệ hoặc đã hết hạn${extra}. Vui lòng đăng xuất rồi đăng nhập lại trên https://oumate.vercel.app.`,
      });
    }
    const user = auth.user;

    let rawBody: unknown = {};
    try {
      rawBody = req.body;
    } catch {
      rawBody = {};
    }
    const body =
      rawBody && typeof rawBody === 'object'
        ? (rawBody as {
            title?: string;
            body?: string;
            url?: string;
            tag?: string;
            icon?: string;
            image?: string;
            sendEmail?: boolean;
            emailHtml?: string;
          })
        : {};

    const safeHttps = (v?: string) =>
      typeof v === 'string' && /^https:\/\//i.test(v.trim()) ? v.trim() : undefined;

    const pushTitle = body.title?.trim() || 'OUMate — Kết nối thành công!';
    const pushBody =
      body.body?.trim() ||
      'Thông báo đẩy trên thiết bị này đã sẵn sàng báo deadline LMS & ĐRL tức thì.';

    const result = await sendPushToUser(user.id, {
      title: pushTitle,
      body: pushBody,
      url: body.url?.trim() || '/',
      tag: body.tag?.trim() || 'ou-track-test',
      icon: safeHttps(body.icon),
      image: safeHttps(body.image),
    });

    // Optional Gmail relay through Apps Script Web App when user requested "Gửi kèm Gmail cá nhân"
    let emailNote = '';
    let emailOk = true;
    if (body.sendEmail) {
      const gasWebAppUrl = process.env.GAS_WEBAPP_URL?.trim();
      const webhookSecret = process.env.PUSH_WEBHOOK_SECRET?.trim();
      if (!gasWebAppUrl || !webhookSecret) {
        emailOk = false;
        emailNote =
          ' Chưa cấu hình GAS_WEBAPP_URL trên Vercel nên chưa gửi thử được sang Gmail (bạn có thể chạy hàm testEveningReport trong script.google.com).';
      } else {
        try {
          const gasRes = await fetch(gasWebAppUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              secret: webhookSecret,
              action: 'send_evening_email',
              userId: user.id,
              title: pushTitle,
              body: pushBody,
              htmlBody: body.emailHtml || '',
            }),
            redirect: 'follow',
            signal: AbortSignal.timeout(15000),
          });
          const gasText = await gasRes.text();
          let gasData: { ok?: boolean; message?: string; error?: string } = {};
          try {
            gasData = JSON.parse(gasText) as typeof gasData;
          } catch {
            emailOk = false;
            emailNote =
              ' Google Apps Script cần cập nhật bản Code.gs mới (Triển khai → Phiên bản mới) để nhận gửi thử Gmail từ nút này.';
          }
          if (gasData.ok) {
            emailNote = ` ${gasData.message || 'Đã gửi kèm Gmail cá nhân!'}`;
          } else if (gasData.error) {
            emailOk = false;
            emailNote = ` Lỗi Gmail: ${gasData.error}`;
          }
        } catch (err) {
          emailOk = false;
          emailNote = ` Không kết nối được Apps Script để gửi Gmail (${err instanceof Error ? err.message : 'timeout'}).`;
        }
      }
    }

    if (result.sent === 0) {
      if (result.failed > 0) {
        const detail = result.lastStatusCode
          ? `HTTP ${result.lastStatusCode}`
          : result.lastError || 'lỗi kết nối Push';
        const cleanedHint =
          result.removed > 0
            ? ` (đã tự dọn ${result.removed} thiết bị hết hạn)`
            : '';
        return res.status(200).json({
          ok: false,
          message: `Không gửi được Push tới ${result.failed} thiết bị đã lưu (${detail})${cleanedHint}. Hãy bấm "Bật / Đăng ký lại Push trên máy này" rồi gửi thử lại nhé!${emailNote}`,
          ...result,
        });
      }

      return res.status(200).json({
        ok: false,
        message:
          'Chưa có thiết bị nào đăng ký Push trên tên miền này — hãy bấm "Bật Push trên máy này" trước rồi gửi thử lại nhé!' +
          emailNote,
        ...result,
      });
    }

    return res.status(200).json({
      ok: emailOk,
      message: `Đã gửi Push thử nghiệm tới ${result.sent} thiết bị!${emailNote}`,
      ...result,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Test push failed';
    return res.status(500).json({ ok: false, error: message });
  }
}
