import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyApiCors, getSupabaseAdmin, verifyUserJwt } from './_shared.js';

interface ParsedEvent {
  uid: string;
  summary: string;
  description: string;
  courseCode: string;
  dueAt: string;
  url?: string;
}

function parseIcsTimestamp(raw: string): string | null {
  const v = raw.trim();
  const utc = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (utc) {
    return new Date(`${utc[1]}-${utc[2]}-${utc[3]}T${utc[4]}:${utc[5]}:${utc[6]}Z`).toISOString();
  }
  const local = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/);
  if (local) {
    return new Date(`${local[1]}-${local[2]}-${local[3]}T${local[4]}:${local[5]}:${local[6]}+07:00`).toISOString();
  }
  const dateOnly = v.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnly) {
    return new Date(`${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}T23:59:00+07:00`).toISOString();
  }
  return null;
}

function unescapeIcs(v: string): string {
  return v
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

function parseMoodleIcs(icsText: string): ParsedEvent[] {
  const lines = icsText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n');

  const events: ParsedEvent[] = [];
  let inEvent = false;
  let fields: Record<string, string> = {};

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line === 'BEGIN:VEVENT') {
      inEvent = true;
      fields = {};
      continue;
    }
    if (line === 'END:VEVENT') {
      inEvent = false;
      const uid = fields.UID?.trim();
      const summary = unescapeIcs(fields.SUMMARY ?? '');
      const dtStart = fields.DTSTART ? parseIcsTimestamp(fields.DTSTART) : null;
      const dtEnd = fields.DTEND ? parseIcsTimestamp(fields.DTEND) : dtStart;

      if (uid && summary && (dtEnd || dtStart)) {
        const categories = unescapeIcs(fields.CATEGORIES ?? '');
        const codeMatch = `${categories} ${summary}`.match(/(?:^|[^A-Z0-9])([A-Z]{3,5}\d{4})(?:$|[^A-Z0-9])/);
        events.push({
          uid,
          summary,
          description: unescapeIcs(fields.DESCRIPTION ?? ''),
          courseCode: codeMatch ? codeMatch[1] : categories.split(',')[0]?.trim() || '',
          dueAt: (dtEnd || dtStart)!,
          url: fields.URL ? unescapeIcs(fields.URL) : undefined,
        });
      }
      continue;
    }
    if (!inEvent) continue;
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const prop = line.slice(0, idx).split(';')[0].toUpperCase();
    fields[prop] = line.slice(idx + 1);
  }
  return events;
}

/**
 * On-demand manual LMS sync triggered from PWA Settings ("Quét LMS OU ngay lập tức").
 * Reads lms_ics_url from Supabase user_settings first, falling back to LMS_ICS_URL env var.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (applyApiCors(req, res)) return;
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const user = await verifyUserJwt(req);
    if (!user) {
      return res.status(401).json({ error: 'Chưa đăng nhập hợp lệ.' });
    }

    const admin = getSupabaseAdmin();

    // 1. Strictly load THIS authenticated user's own saved LMS .ics URL from user_settings.
    //    NEVER expose a global owner LMS_ICS_URL to other signed-in accounts!
    let lmsIcsUrl = '';
    const { data: settingsRow } = await admin
      .from('user_settings')
      .select('lms_ics_url')
      .eq('user_id', user.id)
      .maybeSingle();

    const ownerUserId = process.env.SUPABASE_USER_ID?.trim() || '';
    if (settingsRow && typeof settingsRow.lms_ics_url === 'string' && settingsRow.lms_ics_url.trim()) {
      lmsIcsUrl = settingsRow.lms_ics_url.trim();
    } else if (ownerUserId && user.id === ownerUserId && process.env.LMS_ICS_URL?.trim()) {
      lmsIcsUrl = process.env.LMS_ICS_URL.trim();
    }

    // 2. Prefer routing through Google Apps Script Web App (GAS_WEBAPP_URL) because
    //    lms.ou.edu.vn firewall blocks Vercel AWS datacenter IPs while Google network connects cleanly!
    const gasWebAppUrl = process.env.GAS_WEBAPP_URL?.trim();
    const webhookSecret = process.env.PUSH_WEBHOOK_SECRET?.trim();
    if (gasWebAppUrl && webhookSecret) {
      try {
        const gasRes = await fetch(gasWebAppUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            secret: webhookSecret,
            action: 'sync_lms',
            userId: user.id,
            lmsIcsUrl: lmsIcsUrl || undefined,
          }),
          redirect: 'follow',
          signal: AbortSignal.timeout(25000),
        });
        const gasText = await gasRes.text();
        let gasData: { ok?: boolean; message?: string; error?: string } = {};
        try {
          gasData = JSON.parse(gasText) as typeof gasData;
        } catch {
          return res.status(502).json({
            ok: false,
            error: `Google Apps Script trả về không phải JSON (HTTP ${gasRes.status}). Hãy kiểm tra Web App đã chọn "Who has access: Anyone" chưa.`,
          });
        }
        if (!gasData.ok) {
          return res.status(502).json({
            ok: false,
            error: gasData.error || 'Apps Script báo lỗi khi quét LMS.',
          });
        }
        return res.status(200).json(gasData);
      } catch (gasErr) {
        return res.status(502).json({
          ok: false,
          error: `Không gọi được Google Apps Script Web App: ${gasErr instanceof Error ? gasErr.message : String(gasErr)}`,
        });
      }
    }

    if (!lmsIcsUrl) {
      return res.status(400).json({
        error: 'Chưa có link LMS .ics của tài khoản này. Hãy dán link lịch LMS OU vào ô Cài đặt bên trên rồi bấm Lưu.',
      });
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(lmsIcsUrl);
    } catch {
      return res.status(400).json({ error: 'Link LMS .ics không đúng định dạng URL.' });
    }
    if (parsedUrl.protocol !== 'https:') {
      return res.status(400).json({ error: 'Link LMS .ics bắt buộc dùng giao thức HTTPS.' });
    }

    let response: Response;
    try {
      response = await fetch(parsedUrl.toString(), {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/calendar, text/plain, */*',
        },
        signal: AbortSignal.timeout(15000),
      });
    } catch (fetchErr) {
      const cause =
        typeof fetchErr === 'object' && fetchErr !== null && 'cause' in fetchErr
          ? (fetchErr as { cause?: { code?: string; message?: string } }).cause
          : undefined;
      const detail = cause?.code || cause?.message || (fetchErr instanceof Error ? fetchErr.message : String(fetchErr));
      return res.status(502).json({
        ok: false,
        error: `Tường lửa ${parsedUrl.hostname} chặn IP server Vercel (${detail}). Hãy cấu hình GAS_WEBAPP_URL trên Vercel để nút này chạy xuyên qua Google Apps Script (hoặc đợi Apps Script tự quét mỗi 10 phút).`,
      });
    }
    if (!response.ok) {
      return res.status(502).json({
        error: `Không tải được lịch LMS OU (HTTP ${response.status}).`,
      });
    }

    const icsText = await response.text();
    // C03 & X07: Reject HTML login pages / non-iCalendar bodies without deleting existing LMS deadlines!
    if (!/BEGIN:VCALENDAR/i.test(icsText)) {
      const looksHtml = /<!doctype\s+html|<html[\s>]/i.test(icsText);
      return res.status(502).json({
        ok: false,
        error: looksHtml
          ? 'Link LMS trả về trang đăng nhập/HTML (có thể token đã hết hạn). Các deadline cũ vẫn được bảo toàn — hãy lấy lại link Xuất lịch (.ics) mới.'
          : 'Nội dung trả về từ URL không phải định dạng lịch iCalendar (thiếu BEGIN:VCALENDAR).',
      });
    }
    const events = parseMoodleIcs(icsText);

    const { data: existingRows, error: fetchErr } = await admin
      .from('tasks')
      .select('id, external_id, due_at, title')
      .eq('user_id', user.id)
      .eq('source', 'lms');
    if (fetchErr) throw fetchErr;

    const existingMap = new Map(
      (existingRows ?? []).map((r) => [r.external_id as string, r]),
    );

    let created = 0;
    let updated = 0;
    const nowIso = new Date().toISOString();

    for (const ev of events) {
      const externalId = `lms:${ev.uid}`;
      const prev = existingMap.get(externalId);

      if (!prev) {
        const isHistoricalPast = new Date(ev.dueAt).getTime() < Date.now() - 3600000;
        const { error } = await admin.from('tasks').insert({
          user_id: user.id,
          external_id: externalId,
          title: ev.summary,
          description: ev.description,
          course_code: ev.courseCode,
          source: 'lms',
          status: isHistoricalPast ? 'done' : 'todo',
          progress: isHistoricalPast ? 100 : 0,
          priority: 'high',
          due_at: ev.dueAt,
          source_url: ev.url ?? null,
          reminder_offsets: [1440, 360, 120, 30],
          sent_reminders: [],
          updated_at: nowIso,
        });
        if (!error) created += 1;
      } else if (prev.due_at !== ev.dueAt || prev.title !== ev.summary) {
        // X05: Preserve user's status & progress; reset sent_reminders when deadline actually moved!
        const dueChanged = prev.due_at !== ev.dueAt;
        const { error } = await admin
          .from('tasks')
          .update({
            title: ev.summary,
            description: ev.description,
            course_code: ev.courseCode,
            due_at: ev.dueAt,
            source_url: ev.url ?? null,
            ...(dueChanged ? { sent_reminders: [] } : {}),
            updated_at: nowIso,
          })
          .eq('id', prev.id);
        if (!error) updated += 1;
      }
    }

    await admin.from('sync_logs').insert({
      user_id: user.id,
      source: 'api-lms',
      status: 'ok',
      summary: `Quét LMS thủ công: ${events.length} sự kiện (+${created} mới, ${updated} cập nhật)`,
    });

    return res.status(200).json({
      ok: true,
      message: `Quét LMS thành công: ${events.length} sự kiện (+${created} mới, ${updated} cập nhật).`,
      total: events.length,
      created,
      updated,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Manual LMS sync failed';
    return res.status(500).json({ ok: false, error: message });
  }
}
