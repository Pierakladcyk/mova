/** Напоминания: время, файл календаря и часть сервис-воркера, которая работает при закрытом приложении. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { calendarFile, nextReminder, reminderDue } from '../src/core/progress/reminder.ts';
import { dayKey } from '../src/core/day.ts';

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();

describe('когда напоминать', () => {
  it('сегодня, а если время прошло — завтра (и через Новый год)', () => {
    expect(nextReminder('19:00', at(24, 9))).toBe(at(24, 19));
    expect(nextReminder('19:00', at(24, 19))).toBe(at(25, 19));
    expect(nextReminder('08:30', at(31, 22))).toBe(new Date(2027, 0, 1, 8, 30).getTime());
  });
  it('один раз в день и только если занятий ещё не было', () => {
    const o = { time: '19:00', now: at(24, 20), active: false };
    expect(reminderDue(o)).toBe(true);
    expect(reminderDue({ ...o, now: at(24, 18, 59) })).toBe(false);
    expect(reminderDue({ ...o, active: true })).toBe(false);
    expect(reminderDue({ ...o, last: '2026-12-24' })).toBe(false);
    expect(reminderDue({ ...o, last: '2026-12-23' })).toBe(true);
  });
});

describe('файл календаря', () => {
  const file = calendarFile({ time: '07:05', title: 'Мова: час павучыцца', about: 'Штодзённы напамін, пра заняткі; кожны дзень — у зручны час, пакуль ёсць жаданне вучыцца.', now: at(24, 9) });
  const lines = file.split('\r\n');
  it('ежедневное событие с напоминанием в нужное время по часам устройства', () => {
    expect(lines[0]).toBe('BEGIN:VCALENDAR');
    expect(lines.at(-2)).toBe('END:VCALENDAR');
    expect(lines).toContain('RRULE:FREQ=DAILY');
    expect(lines).toContain('DTSTART:20261225T070500');
    expect(lines).toContain('BEGIN:VALARM');
    expect(lines).toContain('SUMMARY:Мова: час павучыцца');
  });
  it('строки не длиннее 75 байт, запятые и точки с запятой экранированы', () => {
    for (const l of lines) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    expect(file.replace(/\r\n /g, '')).toContain('DESCRIPTION:Штодзённы напамін\\, пра заняткі\\; кожны дзень');
  });
  it('в файле нет ничего о пользователе и его устройстве: только постоянные строки, время и дата создания', () => {
    const keys = lines.filter((l) => l && !l.startsWith(' ')).map((l) => l.split(':')[0]);
    expect([...new Set(keys)].sort()).toEqual(
      ['ACTION', 'BEGIN', 'CALSCALE', 'DESCRIPTION', 'DTSTAMP', 'DTSTART', 'DURATION', 'END', 'METHOD', 'PRODID', 'RRULE', 'SUMMARY', 'TRANSP', 'TRIGGER', 'UID', 'VERSION'].sort(),
    );
    expect(lines).toContain('UID:mova-daily-reminder');
    expect(file).not.toMatch(/ORGANIZER|ATTENDEE|TZID|@/);
  });
});

describe('напоминание при закрытом приложении (public/reminder-sw.js)', () => {
  const code = readFileSync(new URL('../public/reminder-sw.js', import.meta.url), 'utf8');
  type Shown = Array<{ title: string; body: string }>;
  /** Сервис-воркер с подставной базой. */
  function worker(kv: Record<string, unknown>) {
    const shown: Shown = [];
    const handlers: Record<string, (e: unknown) => void> = {};
    const self = {
      addEventListener: (t: string, f: (e: unknown) => void) => void (handlers[t] = f),
      registration: { showNotification: async (title: string, o: { body: string }) => void shown.push({ title, body: o.body }) },
      clients: { matchAll: async () => [], openWindow: async () => undefined },
    };
    const later = (o: { result?: unknown; onsuccess?: () => void }) => (queueMicrotask(() => o.onsuccess?.()), o);
    const store = { get: (k: string) => later({ result: kv[k] }), put: (v: unknown, k: string) => ((kv[k] = v), later({})) };
    const indexedDB = { open: () => later({ result: { transaction: () => ({ objectStore: () => store }), close: () => undefined } }) };
    const api = new Function('self', 'indexedDB', `${code}; return { shouldRemind, checkReminder };`)(self, indexedDB) as {
      shouldRemind: (s: unknown, d: unknown, last: unknown, now: number) => boolean;
      checkReminder: (now: number) => Promise<void>;
    };
    return { ...api, shown, handlers, kv };
  }

  it('решает так же, как приложение', () => {
    const w = worker({});
    for (const time of ['00:00', '08:30', '19:00', '23:59'])
      for (const h of [0, 8, 9, 18, 19, 23])
        for (const day of [undefined, {}, { frozen: true }, { own: 1 }, { n: 3 }, { words: 2 }, { min: 1 }])
          for (const last of [undefined, '2026-12-23', '2026-12-24']) {
            const now = at(24, h, 31);
            const active = !!day && (('n' in day && !!day.n) || ('words' in day && !!day.words) || ('min' in day && !!day.min));
            expect(w.shouldRemind({ reminder: true, reminderTime: time }, { [dayKey(now)]: day }, last, now)).toBe(reminderDue({ time, now, active, last }));
          }
    expect(w.shouldRemind({ reminder: false, reminderTime: '08:00' }, {}, undefined, at(24, 20))).toBe(false);
    expect(w.shouldRemind(undefined, undefined, undefined, at(24, 20))).toBe(false);
  });
  it('показывает уведомление один раз за день текстом, который сохранило приложение', async () => {
    const w = worker({ settings: { reminder: true, reminderTime: '19:00' }, days: {}, reminderText: { title: 'Мова', body: 'Час павучыцца!', lang: 'be' } });
    await w.checkReminder(at(24, 18));
    expect(w.shown).toEqual([]);
    await w.checkReminder(at(24, 20));
    await w.checkReminder(at(24, 22));
    expect(w.shown).toEqual([{ title: 'Мова', body: 'Час павучыцца!' }]);
    expect(w.kv.reminded).toBe('2026-12-24');
  });
  it('в сеть не обращается', () => {
    expect(code).not.toMatch(/fetch|XMLHttpRequest|WebSocket|https?:|importScripts/);
    expect(Object.keys(worker({}).handlers).sort()).toEqual(['notificationclick', 'periodicsync']);
  });
});

it('значок уведомления — файл, который есть в приложении', () => {
  const used = [readFileSync('public/reminder-sw.js', 'utf8'), readFileSync('src/app/state/reminder.ts', 'utf8')].flatMap((x) => [...x.matchAll(/icons\/[\w-]+\.png/g)].map((m) => m[0]));
  expect(used.length).toBe(2);
  for (const f of used) expect(existsSync(`public/${f}`), f).toBe(true);
});
