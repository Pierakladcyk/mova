/** Настройки приложения: хранятся в IndexedDB (kv: 'settings'), меняются мгновенно, без перезапуска. */
import { createContext, useContext, useEffect, useLayoutEffect, useState, useCallback, type ReactNode } from 'react';
import { kvGet, kvSet } from './db.ts';
import type { Season } from '../../core/scene/look.ts';
import { setVolume } from '../ui/sound.ts';

export type UiLang = 'be' | 'ru' | 'bi';
export interface Settings {
  onboarded: boolean;
  uiLang: UiLang;
  translation: 'always' | 'tap' | 'never';
  stressUi: boolean;
  stressMaterial: boolean;
  theme: 'light' | 'dark' | 'system';
  /** Анимации; system — как настроено на устройстве («Эффекты анимации» в Windows, «Уменьшение движения» на iPhone). */
  motion: 'on' | 'off' | 'system';
  /** Уже предлагали включить анимации, выключенные на устройстве. */
  motionAsked: boolean;
  /** Цвет кнопок и выделений. Зелёного нет: зелёным отмечены верные ответы. */
  accent: 'red' | 'blue' | 'plum';
  /** Время года на картинке главной: auto — по календарю. */
  scene: 'auto' | Season;
  goalMinutes: 5 | 10 | 20 | 30;
  newWordsPerDay: number;
  lives: boolean;
  sound: boolean;
  /** Громкость звуков: тихо, обычно, громко. */
  volume: 1 | 2 | 3;
  vibration: boolean;
  /** После правильного ответа следующее задание открывается само. */
  autoNext: boolean;
  /** Клавиатура в заданиях: своя или белорусская на экране. */
  keyboard: 'system' | 'screen';
  fontSize: 'normal' | 'large' | 'huge';
  /** Напоминать о занятиях; время — «ЧЧ:ММ» по часам устройства. */
  reminder: boolean;
  reminderTime: string;
}

export const DEFAULT_SETTINGS: Settings = {
  onboarded: false,
  uiLang: 'be',
  translation: 'tap',
  stressUi: true,
  stressMaterial: true,
  theme: 'system',
  motion: 'system',
  motionAsked: false,
  accent: 'red',
  scene: 'auto',
  goalMinutes: 10,
  newWordsPerDay: 10,
  lives: false,
  sound: true,
  volume: 2,
  vibration: true,
  autoNext: false,
  keyboard: 'system',
  fontSize: 'normal',
  reminder: false,
  reminderTime: '19:00',
};

/** Что можно выбрать. Значение не из списка (файл из другой версии) заменяется обычным: иначе экран не откроется. */
const CHOICES: { [K in keyof Settings]?: ReadonlyArray<Settings[K]> } = {
  uiLang: ['be', 'ru', 'bi'],
  translation: ['always', 'tap', 'never'],
  theme: ['light', 'dark', 'system'],
  motion: ['on', 'off', 'system'],
  accent: ['red', 'blue', 'plum'],
  scene: ['auto', 'winter', 'spring', 'summer', 'autumn'],
  goalMinutes: [5, 10, 20, 30],
  volume: [1, 2, 3],
  keyboard: ['system', 'screen'],
  fontSize: ['normal', 'large', 'huge'],
};

/** Сохранённые настройки: чего в них нет или что записано не так, берётся из обычных. */
export function readSettings(saved: Partial<Settings> | undefined): Settings {
  const next = { ...DEFAULT_SETTINGS };
  for (const k of Object.keys(DEFAULT_SETTINGS) as Array<keyof Settings>) {
    const v = saved?.[k];
    const list = CHOICES[k] as readonly unknown[] | undefined;
    if (typeof v === typeof DEFAULT_SETTINGS[k] && (!list || list.includes(v))) Object.assign(next, { [k]: v });
  }
  return next;
}

/** На устройстве выбрано «меньше движения». */
export const calmDevice = (): MediaQueryList => window.matchMedia('(prefers-reduced-motion: reduce)');
/** Анимаций сейчас нет: признак на корневом элементе, по нему же их отключает theme.css. */
export const isStill = (): boolean => document.documentElement.hasAttribute('data-still');

/** То же для компонентов: меняется вслед за настройкой приложения и устройства. */
export function useStill(): boolean {
  const { settings } = useSettings();
  const [calm, setCalm] = useState(() => calmDevice().matches);
  useEffect(() => {
    const device = calmDevice();
    const on = () => setCalm(device.matches);
    device.addEventListener('change', on);
    return () => device.removeEventListener('change', on);
  }, []);
  return settings.motion === 'off' || (settings.motion === 'system' && calm);
}

interface Ctx {
  settings: Settings;
  ready: boolean;
  update: (patch: Partial<Settings>) => void;
}
const SettingsContext = createContext<Ctx>({ settings: DEFAULT_SETTINGS, ready: false, update: () => {} });

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    kvGet<Partial<Settings>>('settings').then((s) => {
      setSettings(readSettings(s));
      setReady(true);
    });
  }, []);

  // тема, цвет и размер шрифта — атрибуты корневого элемента
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', settings.theme);
    root.setAttribute('data-font', settings.fontSize);
    root.setAttribute('data-accent', settings.accent);
    root.lang = settings.uiLang === 'ru' ? 'ru' : 'be';
  }, [settings.theme, settings.fontSize, settings.accent, settings.uiLang]);

  useEffect(() => setVolume(settings.volume), [settings.volume]);

  // анимации: признак ставится до первой отрисовки и меняется вслед за настройкой устройства
  useLayoutEffect(() => {
    const device = calmDevice();
    const apply = () => {
      document.documentElement.toggleAttribute('data-still', settings.motion === 'off' || (settings.motion === 'system' && device.matches));
    };
    apply();
    device.addEventListener('change', apply);
    return () => device.removeEventListener('change', apply);
  }, [settings.motion]);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void kvSet('settings', next);
      return next;
    });
  }, []);

  return <SettingsContext.Provider value={{ settings, ready, update }}>{children}</SettingsContext.Provider>;
}

export function useSettings(): Ctx {
  return useContext(SettingsContext);
}
