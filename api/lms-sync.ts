import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSupabaseAdmin, verifyUserJwt } from './_shared.js';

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
 * Reads LMS_ICS_URL strictly from Vercel server environment variables.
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

    const lmsIcsUrl = process.env.LMS_ICS_URL;
    if (!lmsIcsUrl) {
      return res.status(400).json({
        error: 'Chưa cấu hình biến môi trường LMS_ICS_URL trên Vercel (xem SETUP.md).',
      });
    }

    const response = await fetch(lmsIcsUrl, {
      headers: { 'User-Agent': 'OU-StudyTrack/1.0' },
    });
    if (!response.ok) {
      return res.status(502).json({
        error: `Không tải được lịch LMS OU (HTTP ${response.status}).`,
      });
    }

    const icsText = await response.text();
    const events = parseMoodleIcs(icsText);

    const admin = getSupabaseAdmin();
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
        const { error } = await admin.from('tasks').insert({
          user_id: user.id,
          external_id: externalId,
          title: ev.summary,
          description: ev.description,
          course_code: ev.courseCode,
          source: 'lms',
          status: 'todo',
          progress: 0,
          priority: 'high',
          due_at: ev.dueAt,
          source_url: ev.url ?? null,
          reminder_offsets: [1440, 360, 120, 30],
          sent_reminders: [],
          updated_at: nowIso,
        });
        if (!error) created += 1;
      } else if (prev.due_at !== ev.dueAt || prev.title !== ev.summary) {
        // Preserve user's status & progress!
        const { error } = await admin
          .from('tasks')
          .update({
            title: ev.summary,
            description: ev.description,
            course_code: ev.courseCode,
            due_at: ev.dueAt,
            source_url: ev.url ?? null,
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
