import type { ClassSession, TaskItem } from '../types/models';
import { stripTaskEventPrefix } from './taskHighlight';

function escapeIcsValue(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function toIcsUtc(iso: string): string {
  return new Date(iso)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

export function exportScheduleToIcs(
  sessions: ClassSession[],
  calendarName = 'TKB OU',
): string {
  const nowStamp = toIcsUtc(new Date().toISOString());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//OUMate//TKB Export//VI',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeIcsValue(calendarName)}`,
    'X-WR-TIMEZONE:Asia/Ho_Chi_Minh',
  ];

  for (const s of sessions) {
    if (s.deletedAt) continue;
    const modeTag = s.isOnline ? '[ONLINE] ' : '';
    const summary = `${modeTag}${s.courseName} (${s.courseCode})`;
    const description = [
      `Mã môn: ${s.courseCode} - Nhóm: ${s.groupCode}`,
      `Lớp: ${s.className} (${s.credits} TC)`,
      `Tiết: ${s.startPeriod} -> ${s.startPeriod + s.periodCount - 1} (${s.periodCount} tiết)`,
      `Giảng viên: ${s.lecturer || 'Đang cập nhật'}`,
      `Phòng: ${s.room}`,
    ].join('\n');

    lines.push(
      'BEGIN:VEVENT',
      `UID:tkb-${s.id}@ou-studytrack`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART:${toIcsUtc(s.startAt)}`,
      `DTEND:${toIcsUtc(s.endAt)}`,
      `SUMMARY:${escapeIcsValue(summary)}`,
      `LOCATION:${escapeIcsValue(s.room)}`,
      `DESCRIPTION:${escapeIcsValue(description)}`,
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function exportTasksToIcs(
  tasks: TaskItem[],
  calendarName = 'LMS & Deadlines OU',
): string {
  const nowStamp = toIcsUtc(new Date().toISOString());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//OUMate//Deadlines Export//VI',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeIcsValue(calendarName)}`,
    'X-WR-TIMEZONE:Asia/Ho_Chi_Minh',
  ];

  for (const t of tasks) {
    if (t.deletedAt) continue;
    const dueMs = new Date(t.dueAt).getTime();
    const startIso = new Date(dueMs - 30 * 60 * 1000).toISOString();

    lines.push(
      'BEGIN:VEVENT',
      `UID:task-${t.id}@ou-studytrack`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART:${toIcsUtc(startIso)}`,
      `DTEND:${toIcsUtc(t.dueAt)}`,
      `SUMMARY:${escapeIcsValue(`[${t.source.toUpperCase()}] ${stripTaskEventPrefix(t.title)}`)}`,
      `DESCRIPTION:${escapeIcsValue(
        `${t.description ?? ''}\nTiến độ: ${t.progress}%${t.sourceUrl ? `\nLink: ${t.sourceUrl}` : ''}`.trim(),
      )}`,
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/calendar;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
