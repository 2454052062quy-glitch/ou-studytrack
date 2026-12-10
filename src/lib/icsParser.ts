import type { ParsedIcsEvent } from '../types/models';

function unfoldIcsLines(icsText: string): string[] {
  return icsText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n');
}

function unescapeIcsText(value: string): string {
  return value
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

/**
 * Parses RFC 5545 DTSTART/DTEND formats:
 * - UTC: 20261215T165900Z
 * - Local / TZID: 20261215T235900 (assumed Asia/Ho_Chi_Minh +07:00)
 * - Date only: 20261215 (treated as end of day 23:59:00+07:00)
 */
export function parseIcsTimestamp(rawValue: string): string | null {
  const v = rawValue.trim();

  // YYYYMMDDTHHMMSSZ (UTC)
  const utcMatch = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (utcMatch) {
    const [, y, mo, d, h, mi, s] = utcMatch;
    return new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}Z`).toISOString();
  }

  // YYYYMMDDTHHMMSS (floating or TZID — OU Moodle uses Asia/Ho_Chi_Minh +07:00)
  const localMatch = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/);
  if (localMatch) {
    const [, y, mo, d, h, mi, s] = localMatch;
    return new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}+07:00`).toISOString();
  }

  // YYYYMMDD (All-day event)
  const dateOnlyMatch = v.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnlyMatch) {
    const [, y, mo, d] = dateOnlyMatch;
    return new Date(`${y}-${mo}-${d}T23:59:00+07:00`).toISOString();
  }

  return null;
}

/**
 * Parses Moodle / RFC 5545 .ics calendar payload into structured deadline events.
 */
export function parseIcsContent(icsText: string): ParsedIcsEvent[] {
  const lines = unfoldIcsLines(icsText);
  const events: ParsedIcsEvent[] = [];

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
      const summary = unescapeIcsText(fields.SUMMARY ?? '');
      const startAt = fields.DTSTART ? parseIcsTimestamp(fields.DTSTART) : null;
      const endAt = fields.DTEND ? parseIcsTimestamp(fields.DTEND) : startAt;

      if (uid && summary && startAt) {
        const dueAt = endAt ?? startAt;
        const rawCategories = unescapeIcsText(fields.CATEGORIES ?? '');
        const courseCode = extractCourseCode(rawCategories, summary);

        events.push({
          uid,
          summary,
          description: unescapeIcsText(fields.DESCRIPTION ?? ''),
          courseCode,
          startAt,
          endAt: dueAt,
          dueAt,
          url: fields.URL ? unescapeIcsText(fields.URL) : undefined,
          lastModified: fields['LAST-MODIFIED']
            ? (parseIcsTimestamp(fields['LAST-MODIFIED']) ?? undefined)
            : undefined,
        });
      }
      continue;
    }

    if (!inEvent) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const leftPart = line.slice(0, colonIdx);
    const valuePart = line.slice(colonIdx + 1);
    const propName = leftPart.split(';')[0].toUpperCase();
    fields[propName] = valuePart;
  }

  return events.sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}

function extractCourseCode(categories: string, summary: string): string {
  // Match OU course code pattern like ITEC2303, BADM3326, MISY3301 (including inside 261_ITEC2303_IM2402)
  const combined = `${categories} ${summary}`;
  const codeMatch = combined.match(/(?:^|[^A-Z0-9])([A-Z]{3,5}\d{4})(?:$|[^A-Z0-9])/);
  if (codeMatch) return codeMatch[1];
  return categories.split(',')[0]?.trim() ?? '';
}
