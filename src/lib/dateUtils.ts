export function toLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatTimeHHMM(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatDateTimeVN(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Chưa rõ';
  return d.toLocaleString('vi-VN', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatDateShortVN(ymd: string): string {
  const dateOnly = ymd.split('T')[0] ?? ymd;
  const parts = dateOnly.split('-');
  if (parts.length !== 3) return dateOnly;
  return `${parts[2]}/${parts[1]}`;
}

export function getVietnameseWeekdayLabel(dayOfWeek: number): string {
  if (dayOfWeek === 8) return 'Chủ nhật';
  return `Thứ ${dayOfWeek}`;
}

export function getWeekDates(anchorDate: Date = new Date()): {
  monday: Date;
  days: { dateKey: string; dayOfWeek: number; label: string; shortDate: string; isToday: boolean }[];
} {
  const todayKey = toLocalDateKey(new Date());
  const d = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate());
  const jsDay = d.getDay(); // 0=Sun, 1=Mon..6=Sat
  const offsetToMonday = jsDay === 0 ? -6 : 1 - jsDay;
  const monday = new Date(d);
  monday.setDate(d.getDate() + offsetToMonday);

  const days = Array.from({ length: 7 }, (_, idx) => {
    const cur = new Date(monday);
    cur.setDate(monday.getDate() + idx);
    const dateKey = toLocalDateKey(cur);
    const dayOfWeek = idx === 6 ? 8 : idx + 2;
    return {
      dateKey,
      dayOfWeek,
      label: dayOfWeek === 8 ? 'CN' : `T${dayOfWeek}`,
      shortDate: `${String(cur.getDate()).padStart(2, '0')}/${String(cur.getMonth() + 1).padStart(2, '0')}`,
      isToday: dateKey === todayKey,
    };
  });

  return { monday, days };
}

export function toDatetimeLocalValue(iso?: string): string {
  const d = iso ? new Date(iso) : new Date(Date.now() + 24 * 60 * 60 * 1000);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
