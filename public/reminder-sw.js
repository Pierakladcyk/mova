/*
 * Напоминания, когда приложение закрыто. Часть сервис-воркера (подключается в vite.config.ts).
 * Браузер, который это умеет, сам запускает проверку раз в несколько часов. Сеть не используется:
 * время, журнал дней и текст читаются из базы приложения на этом устройстве.
 */
const REMINDER_TAG = 'mova-reminder';

const reminderDay = (now) => {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** То же правило, что reminderDue в src/core/progress/reminder.ts (совпадение проверяет тест). */
function shouldRemind(settings, days, last, now) {
  if (!settings || !settings.reminder) return false;
  const [h, m] = String(settings.reminderTime || '19:00').split(':').map(Number);
  const at = new Date(now);
  at.setHours(h, m, 0, 0);
  const today = reminderDay(now);
  const d = (days || {})[today] || {};
  const active = (d.n || 0) > 0 || (d.words || 0) > 0 || (d.min || 0) > 0;
  return !active && last !== today && now >= at.getTime();
}

function openBase() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('busel');
    // базы ещё нет: не создаём пустую — её заведёт само приложение
    req.onupgradeneeded = () => req.transaction.abort();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const settled = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

async function checkReminder(now) {
  const db = await openBase();
  try {
    const kv = db.transaction('kv').objectStore('kv');
    const [settings, days, last, text] = await Promise.all(['settings', 'days', 'reminded', 'reminderText'].map((k) => settled(kv.get(k))));
    if (!text || !shouldRemind(settings, days, last, now)) return;
    await self.registration.showNotification(text.title, { body: text.body, lang: text.lang, tag: REMINDER_TAG, icon: 'icons/mova-192.png' });
    await settled(db.transaction('kv', 'readwrite').objectStore('kv').put(reminderDay(now), 'reminded'));
  } finally {
    db.close();
  }
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag === REMINDER_TAG) event.waitUntil(checkReminder(Date.now()).catch(() => undefined));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => (list.length ? list[0].focus() : self.clients.openWindow('./'))));
});
