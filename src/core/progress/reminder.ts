/**
 * Напоминание о занятиях: когда напоминать и файл календаря. Чистые функции — сами уведомления показывают
 * src/app/state/reminder.ts (приложение открыто) и public/reminder-sw.js (закрыто).
 */
import { dayKey } from '../day.ts';

const pad = (n: number) => String(n).padStart(2, '0');
/** Время «ЧЧ:ММ» в указанный день (по часам устройства). */
export function timeOfDay(time: string, day: number): number {
  const [h, m] = time.split(':').map(Number) as [number, number];
  const d = new Date(day);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}

/** Ближайшее время напоминания: сегодня, а если оно прошло — завтра. */
export function nextReminder(time: string, now: number): number {
  const at = timeOfDay(time, now);
  if (at > now) return at;
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  return timeOfDay(time, d.getTime());
}

/** Пора ли напомнить: время наступило, сегодня ещё не занимались и сегодня ещё не напоминали. */
export const reminderDue = (o: { time: string; now: number; active: boolean; last?: string | undefined }): boolean => !o.active && o.last !== dayKey(o.now) && o.now >= timeOfDay(o.time, o.now);

/** Строка файла календаря — не длиннее 75 байт, продолжение начинается с пробела (RFC 5545). */
function fold(line: string): string {
  const out: string[] = [];
  let cur = '';
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > 74) {
      out.push(cur);
      cur = ' ';
      size = 1;
    }
    cur += ch;
    size += n;
  }
  return [...out, cur].join('\r\n');
}
const text = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');

/** Ежедневное событие с напоминанием для календаря телефона или компьютера. Личных данных в файле нет. */
export function calendarFile(o: { time: string; title: string; about: string; now: number }): string {
  const start = new Date(nextReminder(o.time, o.now));
  const local = `${start.getFullYear()}${pad(start.getMonth() + 1)}${pad(start.getDate())}T${pad(start.getHours())}${pad(start.getMinutes())}00`;
  const stamp = `${new Date(o.now).toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
  return (
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Mova//Reminder//BE',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      // имя события постоянное: новый файл с другим временем заменит прежнее напоминание, а не добавит второе
      'UID:mova-daily-reminder',
      `DTSTAMP:${stamp}`,
      `DTSTART:${local}`,
      'DURATION:PT15M',
      'RRULE:FREQ=DAILY',
      `SUMMARY:${text(o.title)}`,
      `DESCRIPTION:${text(o.about)}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${text(o.title)}`,
      'TRIGGER:PT0M',
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR',
    ]
      .map(fold)
      .join('\r\n') + '\r\n'
  );
}
