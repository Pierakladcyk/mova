/**
 * Напоминания о занятиях. Всё происходит на самом устройстве: приложение не обращается ни к каким серверам.
 *   1. Приложение открыто или свёрнуто — таймер до назначенного времени, затем уведомление.
 *   2. Закрыто — браузер, если умеет, сам запускает проверку (public/reminder-sw.js).
 *   3. Надёжный способ для любого устройства — ежедневное событие в календаре (файл .ics).
 * Если сегодня уже занимались, напоминания нет.
 */
import { useEffect } from 'react';
import { dayKey } from '../../core/day.ts';
import { isActive } from '../../core/progress/days.ts';
import { nextReminder, reminderDue } from '../../core/progress/reminder.ts';
import { useT } from '../i18n/i18n.tsx';
import { kvGet, kvSet } from './db.ts';
import { loadDays } from './progress.ts';
import { useSettings } from './settings.tsx';

const TAG = 'mova-reminder';
/** Приложение на экране — не отвлекаем, проверяем ещё раз чуть позже. */
const LATER = 10 * 60_000;
const LONGEST = 6 * 3_600_000;

export type Permission = 'granted' | 'denied' | 'none';
type PeriodicSync = { register: (tag: string, o: { minInterval: number }) => Promise<void>; unregister: (tag: string) => Promise<void> };

const registration = async (): Promise<ServiceWorkerRegistration | undefined> => ('serviceWorker' in navigator ? navigator.serviceWorker.getRegistration().catch(() => undefined) : undefined);

/** Проверка в фоне, когда приложение закрыто: есть не во всех браузерах. */
async function background(on: boolean): Promise<void> {
  const sync = ((await registration()) as (ServiceWorkerRegistration & { periodicSync?: PeriodicSync }) | undefined)?.periodicSync;
  if (!sync) return;
  try {
    if (on) await sync.register(TAG, { minInterval: 2 * 3_600_000 });
    else await sync.unregister(TAG);
  } catch {
    // браузер не разрешил — остаются таймер и календарь
  }
}

/** Спросить разрешение на уведомления (только по нажатию пользователя). */
export async function allowReminder(): Promise<Permission> {
  if (!('Notification' in window)) return 'none';
  const answer = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  return answer === 'granted' ? 'granted' : 'denied';
}

async function show(title: string, body: string, lang: string): Promise<void> {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const options = { body, lang, tag: TAG, icon: `${import.meta.env.BASE_URL}icons/mova-192.png` };
  try {
    const reg = await registration();
    if (reg?.active) await reg.showNotification(title, options);
    else new Notification(title, options);
  } catch {
    // уведомления недоступны
  }
}

/** Живёт, пока открыто приложение (App.tsx). */
export function useReminder(): void {
  const { settings, ready } = useSettings();
  const { t, lang } = useT();
  const on = ready && settings.reminder;
  const time = settings.reminderTime;
  const title = t('app.name');
  const body = t('reminder.text');
  useEffect(() => {
    if (!ready) return;
    void background(on);
    // текст для уведомления, которое покажет сервис-воркер: язык интерфейса ему неизвестен
    if (on) void kvSet('reminderText', { title, body, lang });
  }, [ready, on, title, body, lang]);
  useEffect(() => {
    if (!on) return;
    let timer: ReturnType<typeof setTimeout>;
    let stop = false;
    const check = async () => {
      const now = Date.now();
      const active = isActive((await loadDays())[dayKey(now)]);
      const due = reminderDue({ time, now, active, last: await kvGet<string>('reminded') });
      const visible = document.visibilityState === 'visible';
      if (stop) return;
      if (due && !visible) {
        await kvSet('reminded', dayKey(now));
        await show(title, body, lang);
      }
      if (!stop) timer = setTimeout(() => void check(), due && visible ? LATER : Math.min(LONGEST, nextReminder(time, now) - now + 500));
    };
    void check();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [on, time, title, body, lang]);
}
