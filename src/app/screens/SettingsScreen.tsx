/**
 * Настройки карточками: язык и текст, внешний вид, занятия, звуки, напоминания, тест на уровень, резервная копия
 * прогресса, о приложении. Всё применяется сразу.
 */
import { useState, type ReactElement, type ReactNode } from 'react';
import { T, TPlural, useT } from '../i18n/i18n.tsx';
import { REPORT_URL } from '../config.ts';
import { calmDevice, DEFAULT_SETTINGS, useSettings, type Settings } from '../state/settings.tsx';
import { Segmented, showToast, Switch } from '../ui/components.tsx';
import { Icon } from '../ui/Icons.tsx';
import { RestoreButton } from '../ui/RestoreButton.tsx';
import { playSound, setVolume, vibrate } from '../ui/sound.ts';
import { exportAll, resetAll } from '../state/db.ts';
import { downloadFile, downloadJson } from '../state/backup.ts';
import { today } from '../state/profile.ts';
import { allowReminder, type Permission } from '../state/reminder.ts';
import { calendarFile } from '../../core/progress/reminder.ts';
import { KEYS } from '../../core/answer/keyboard.ts';

const ACCENTS: Settings['accent'][] = ['red', 'blue', 'plum'];

/** Карточка настроек с заголовком и значком. */
function Group({ title, icon: I, className = '', children }: { title: string; icon: () => ReactElement; className?: string; children: ReactNode }) {
  return (
    <section className={`card set-group ${className}`}>
      <h2>
        <span className="set-icon">
          <I />
        </span>
        <T k={title} />
      </h2>
      {children}
    </section>
  );
}

/** Как выглядит клавиатура в заданиях: уменьшенная картинка, нажать её нельзя. */
const KeyboardPicture = () => (
  <div className="kbd kbd-picture" aria-hidden="true">
    {KEYS.map((row) => (
      <div key={row} className="kbd-row">
        {[...row].map((l) => (
          <span key={l}>{l}</span>
        ))}
      </div>
    ))}
  </div>
);

const Hint = ({ k }: { k: string }) => (
  <div className="set-hint">
    <T k={k} />
  </div>
);

export function SettingsScreen() {
  const { t } = useT();
  const { settings: s, update } = useSettings();
  /** Ответ браузера на просьбу показывать уведомления. */
  const [allowed, setAllowed] = useState<Permission>(() => (!('Notification' in window) ? 'none' : Notification.permission === 'denied' ? 'denied' : 'granted'));
  const remind = async (on: boolean) => {
    if (!on) return update({ reminder: false });
    const answer = await allowReminder();
    setAllowed(answer);
    update({ reminder: answer === 'granted' });
  };

  /** Переключатель «да — нет». */
  const row = (label: string, control: ReactNode, hint?: string) => (
    <div className="setting">
      <div>
        <T k={label} />
        {hint && <Hint k={hint} />}
      </div>
      {control}
    </div>
  );
  /** Выбор из нескольких вариантов; подписи — settings.<поле>.<вариант>, если не заданы свои. */
  const pick = <K extends keyof Settings>(key: K, values: ReadonlyArray<Settings[K] & (string | number)>, o: { hint?: string | undefined; label?: (v: Settings[K]) => ReactNode; after?: ReactNode; below?: ReactNode; onPick?: (v: Settings[K]) => void } = {}) => (
    <div className="setting-col">
      <T k={LABEL[key] ?? `settings.${key}`} />
      <Segmented<Settings[K] & (string | number)>
        label={t(LABEL[key] ?? `settings.${key}`)}
        value={s[key] as Settings[K] & (string | number)}
        onChange={(v) => {
          update({ [key]: v } as Partial<Settings>);
          o.onPick?.(v);
        }}
        options={values.map((v) => ({ value: v, label: o.label ? o.label(v) : <T k={v === 'system' && key !== 'keyboard' ? 'settings.theme.system' : `settings.${key}.${v}`} /> }))}
      />
      {o.after}
      {o.hint && <Hint k={o.hint} />}
      {o.below}
    </div>
  );

  return (
    <div className="stack settings">
      <h1>
        <T k="settings.title" />
      </h1>

      <Group title="settings.sec.text" icon={Icon.text}>
        {pick('uiLang', ['be', 'ru', 'bi'], { hint: 'settings.uiLang.biHint' })}
        {pick('translation', ['always', 'tap', 'never'])}
        <div className="setting-col">
          <T k="settings.stress" />
          <Segmented<'all' | 'learn' | 'none'>
            label={t('settings.stress')}
            value={s.stressMaterial ? (s.stressUi ? 'all' : 'learn') : 'none'}
            onChange={(v) => update({ stressUi: v === 'all', stressMaterial: v !== 'none' })}
            options={(['all', 'learn', 'none'] as const).map((v) => ({ value: v, label: <T k={`settings.stress.${v}`} /> }))}
          />
          <Hint k="settings.stress.hint" />
        </div>
        {pick('fontSize', ['normal', 'large', 'huge'])}
      </Group>

      <Group title="settings.sec.look" icon={Icon.palette}>
        {pick('theme', ['light', 'dark', 'system'])}
        <div className="setting-col">
          <T k="settings.accent" />
          <div className="swatches" role="group" aria-label={t('settings.accent')}>
            {ACCENTS.map((a) => (
              <button key={a} type="button" className={`swatch ${a}`} aria-pressed={s.accent === a} onClick={() => update({ accent: a })}>
                <i>
                  <Icon.check />
                </i>
                <T k={`settings.accent.${a}`} />
              </button>
            ))}
          </div>
        </div>
        {pick('scene', ['auto', 'winter', 'spring', 'summer', 'autumn'], { hint: 'settings.scene.hint' })}
        {pick('motion', ['on', 'off', 'system'], { hint: s.motion === 'system' && calmDevice().matches ? 'settings.motion.calm' : undefined })}
      </Group>

      <Group title="settings.sec.study" icon={Icon.target}>
        {pick('goalMinutes', [5, 10, 20, 30], { label: (m) => <TPlural base="minutes" n={m} /> })}
        {pick('newWordsPerDay', [5, 10, 15, 20], { label: (n) => String(n) })}
        {pick('keyboard', ['system', 'screen'], { hint: s.keyboard === 'screen' ? 'settings.keyboard.hintScreen' : 'settings.keyboard.hintSystem', below: s.keyboard === 'screen' && <KeyboardPicture /> })}
        {row('settings.autoNext', <Switch label={t('settings.autoNext')} checked={s.autoNext} onChange={(v) => update({ autoNext: v })} />, 'settings.autoNextHint')}
        {row('settings.lives', <Switch label={t('settings.lives')} checked={s.lives} onChange={(v) => update({ lives: v })} />, 'settings.livesHint')}
      </Group>

      <Group title="settings.sec.sound" icon={Icon.sound}>
        {row('settings.sound', <Switch label={t('settings.sound')} checked={s.sound} onChange={(v) => update({ sound: v })} />)}
        {s.sound &&
          pick('volume', [1, 2, 3], {
            // сразу слышно, как будет
            onPick: (v) => {
              setVolume(v);
              playSound('ok');
            },
            after: (
              <button type="button" className="btn btn-ghost btn-small" style={{ alignSelf: 'flex-start' }} onClick={() => playSound('done')}>
                <span className="btn-i">
                  <Icon.sound />
                </span>
                <T k="settings.soundTest" />
              </button>
            ),
          })}
        {row(
          'settings.vibration',
          <Switch
            label={t('settings.vibration')}
            checked={s.vibration}
            onChange={(v) => {
              update({ vibration: v });
              if (v) vibrate();
            }}
          />,
        )}
      </Group>

      <Group title="reminder.title" icon={Icon.bell}>
        {row('reminder.on', <Switch label={t('reminder.on')} checked={s.reminder} onChange={(v) => void remind(v)} />, allowed === 'granted' ? 'reminder.about' : `reminder.${allowed}`)}
        {row(
          'reminder.time',
          <input
            type="time"
            className="field time-field"
            value={s.reminderTime}
            aria-label={t('reminder.time')}
            onChange={(e) => {
              if (e.target.value) update({ reminderTime: e.target.value });
            }}
          />,
        )}
        <div className="set-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => downloadFile('mova-reminder.ics', calendarFile({ time: s.reminderTime, title: `${t('app.name')}: ${t('reminder.event')}`, about: t('reminder.eventAbout'), now: Date.now() }), 'text/calendar')}
          >
            <T k="reminder.calendar" />
          </button>
          <Hint k="reminder.calendarHint" />
        </div>
      </Group>

      <Group title="home.course" icon={Icon.road}>
        <div className="set-actions">
          <Hint k="settings.placementHint" />
          <a className="btn btn-secondary" href="#/placement">
            <T k="placement.title" />
          </a>
        </div>
      </Group>

      <Group title="settings.backup" icon={Icon.save}>
        <div className="set-actions">
          <button type="button" className="btn btn-secondary" onClick={async () => downloadJson(`mova-progress-${today()}.json`, await exportAll())}>
            <T k="settings.export" />
          </button>
          <RestoreButton className="btn btn-secondary">
            <T k="settings.import" />
          </RestoreButton>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              if (!window.confirm(t('settings.defaultsConfirm'))) return;
              // знакомство уже пройдено, язык подсказок остаётся: иначе следующий экран был бы непонятен
              update({ ...DEFAULT_SETTINGS, onboarded: true, motionAsked: s.motionAsked, uiLang: s.uiLang });
              showToast(t('settings.defaultsDone'));
            }}
          >
            <T k="settings.defaults" />
          </button>
          <button
            type="button"
            className="btn btn-ghost set-danger"
            onClick={async () => {
              if (!window.confirm(t('settings.resetConfirm'))) return;
              await resetAll();
              window.location.reload();
            }}
          >
            <T k="settings.reset" />
          </button>
        </div>
      </Group>

      <Group title="about.title" icon={Icon.info} className="about">
        <p>
          <T k="about.free" />
        </p>
        <ul>
          {['about.rules', 'about.words', 'about.forms', 'about.ours'].map((k) => (
            <li key={k}>
              <T k={k} />
            </li>
          ))}
        </ul>
        <a className="btn btn-ghost" href="./licenses.txt" target="_blank" rel="noopener noreferrer">
          <T k="about.licenses" />
        </a>
        <p className="set-hint">
          <T k="about.licensesHint" />
        </p>
        {REPORT_URL && (
          <a className="btn btn-ghost" href={REPORT_URL} target="_blank" rel="noopener noreferrer">
            <T k="about.source" />
          </a>
        )}
      </Group>
    </div>
  );
}

/** Подписи, которые называются не так, как поле. */
const LABEL: { [K in keyof Settings]?: string } = { goalMinutes: 'settings.goal', newWordsPerDay: 'settings.newWords' };
