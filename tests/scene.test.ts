/** Картинка на главной: время года и суток по часам устройства, без сети и местоположения. */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dayPart, lookAt, moonPhase, seasonOf, type Season } from '../src/core/scene/look.ts';

const at = (month: number, day: number, h: number, m = 0) => new Date(2026, month - 1, day, h, m);

describe('время года и суток', () => {
  it('время года — по месяцу', () => {
    expect([...Array(12).keys()].map(seasonOf)).toEqual(['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter']);
  });
  it('приветствие — по часу', () => {
    expect([0, 4, 5, 10, 11, 17, 18, 22, 23].map(dayPart)).toEqual(['night', 'night', 'morning', 'morning', 'day', 'day', 'evening', 'evening', 'night']);
  });
  it('зимой в пять вечера темно, летом в девять вечера ещё светло', () => {
    expect(lookAt(at(12, 21, 18)).night).toBeGreaterThan(0.9);
    expect(lookAt(at(12, 21, 18)).sun).toBeNull();
    expect(lookAt(at(6, 21, 20, 30)).sun).not.toBeNull();
    expect(lookAt(at(6, 21, 20, 30)).night).toBeLessThan(0.2);
  });
  it('в любой месяц и час краски есть, а солнце и луна не выходят за край неба', () => {
    for (let month = 1; month <= 12; month++)
      for (let min = 0; min < 1440; min += 20) {
        const l = lookAt(at(month, 15, Math.floor(min / 60), min % 60));
        for (const c of Object.values(l.sky)) expect(c.length === 3 && c.every(Number.isFinite)).toBe(true);
        expect(l.night).toBeGreaterThanOrEqual(0);
        expect(l.night).toBeLessThanOrEqual(1);
        // надпись — в левом верхнем углу, поэтому светила держатся правой половины
        for (const s of [l.sun, l.moon]) if (s) expect(s.x >= 0.4 && s.x <= 1 && s.y >= 0 && s.y <= 1.1).toBe(true);
      }
  });
  it('выбранное время года важнее календаря', () => {
    for (const s of ['winter', 'spring', 'summer', 'autumn'] as Season[]) expect(lookAt(at(12, 30, 12), s).season).toBe(s);
    expect(lookAt(at(12, 30, 12)).season).toBe('winter');
  });
  it('фаза луны — настоящая', () => {
    // затмения 2026 года: солнечное 12 августа — новолуние, лунное 28 августа — полнолуние
    const newMoon = moonPhase(Date.UTC(2026, 7, 12, 17, 37));
    expect(Math.min(newMoon, 1 - newMoon)).toBeLessThan(0.03);
    expect(Math.abs(moonPhase(Date.UTC(2026, 7, 28, 4, 18)) - 0.5)).toBeLessThan(0.03);
  });
});

it('картинка ничего не узнаёт из сети, не спрашивает место и ничего не сохраняет', () => {
  const files = ['src/core/scene/look.ts', 'src/app/ui/Scene.tsx', ...readdirSync('src/app/ui/scene').map((f) => `src/app/ui/scene/${f}`)];
  expect(files.length).toBeGreaterThan(3);
  for (const f of files) expect(readFileSync(f, 'utf8').match(/fetch\(|XMLHttp|WebSocket|sendBeacon|EventSource|geolocation|navigator\.|https?:|localStorage|indexedDB|kvSet|timeZone|new Image|url\(/g), f).toBeNull();
});
