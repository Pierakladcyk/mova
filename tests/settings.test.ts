/** Сохранённые настройки: старые и чужие значения не должны мешать приложению открыться. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, readSettings } from '../src/app/state/settings.tsx';
import { KEYS } from '../src/core/answer/keyboard.ts';

describe('настройки', () => {
  it('первого запуска — обычные', () => {
    expect(readSettings(undefined)).toEqual(DEFAULT_SETTINGS);
  });
  it('из прежней версии: выбранное остаётся, новое — обычное', () => {
    const old = { onboarded: true, uiLang: 'ru', theme: 'dark', motion: 'on', fontSize: 'large', goalMinutes: 20, newWordsPerDay: 5, lives: true, sound: false } as const;
    expect(readSettings(old)).toEqual({ ...DEFAULT_SETTINGS, ...old });
  });
  it('непонятное значение заменяется обычным', () => {
    const bad = { scene: 'monsoon', volume: 9, accent: 1, fontSize: null, theme: 'neon', lives: 'yes', newWordsPerDay: '10', лишнее: 1 } as never;
    expect(readSettings(bad)).toEqual(DEFAULT_SETTINGS);
  });
});

it('на экранной клавиатуре есть все белорусские буквы и апостроф, каждая — один раз', () => {
  const keys = [...KEYS.join('')];
  expect([...keys].sort()).toEqual([...'абвгґдеёжзійклмнопрстуўфхцчшыьэюя’'].sort());
});
