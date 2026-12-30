/** Знакомство: язык подсказок, цель на день, старт с начала или тест на уровень. */
import { useState } from 'react';
import { T, TPlural, translate, useT, type Key } from '../i18n/i18n.tsx';
import { useSettings, type Settings, type UiLang } from '../state/settings.tsx';
import { Busel } from '../ui/Busel.tsx';
import { RestoreButton } from '../ui/RestoreButton.tsx';
import { SceneView } from '../ui/Scene.tsx';
import { go } from '../router.ts';

const GOALS: Settings['goalMinutes'][] = [5, 10, 20, 30];

/** Надпись знакомства; в двуязычном режиме под ней — по-русски: новичок ещё не читает по-белорусски. */
function Line({ k }: { k: Key }) {
  const { mode } = useT();
  return (
    <span className="onboard-line">
      <T k={k} />
      {mode === 'bi' && (
        <small className="muted" lang="ru">
          {translate('ru', k)}
        </small>
      )}
    </span>
  );
}

export function Onboarding() {
  const { settings, update } = useSettings();
  const [step, setStep] = useState(0);
  const chooseLang = (l: UiLang) => {
    update({ uiLang: l });
    setStep(1);
  };
  return (
    <div className="lesson stack" style={{ paddingTop: 8 }}>
      <div className="card scene-banner onboard-scene">
        <SceneView />
        <div className="scene-ground">
          <Busel mood={step === 2 ? 'celebrate' : 'happy'} size={104} />
        </div>
      </div>
      <div className="onboard-head">
        <div>
          <h1>
            {step === 0 ? (
              <>
                <T k="onboarding.welcome" lang="be" /> <span className="muted">/ {translate('ru', 'onboarding.welcome')}</span>
              </>
            ) : (
              <T k="onboarding.welcome" />
            )}
          </h1>
          <p className="muted" style={{ margin: 0 }}>
            <T k="app.tagline" />
          </p>
        </div>
      </div>

      {step === 0 && (
        <div className="card stack">
          <h2>
            <T k="onboarding.lang" lang="be" />
            <br />
            <small className="muted">{translate('ru', 'onboarding.lang')}</small>
          </h2>
          <button type="button" className="btn btn-secondary btn-block" onClick={() => chooseLang('be')}>
            <T k="settings.uiLang.be" lang="be" />
          </button>
          <button type="button" className="btn btn-secondary btn-block" onClick={() => chooseLang('ru')}>
            {translate('ru', 'settings.uiLang.ru')}
          </button>
          <button type="button" className="btn btn-secondary btn-block" onClick={() => chooseLang('bi')}>
            <T k="settings.uiLang.bi" lang="be" />
            <span className="muted">· {translate('ru', 'settings.uiLang.bi')}</span>
          </button>
        </div>
      )}
      {step === 0 && (
        <RestoreButton className="btn btn-ghost btn-block onboard-restore">
          <T k="settings.import" lang="be" />
          <small className="muted">{translate('ru', 'settings.import')}</small>
        </RestoreButton>
      )}

      {step === 1 && (
        <div className="card stack">
          <h2>
            <Line k="onboarding.goal" />
          </h2>
          {GOALS.map((g) => (
            <button
              key={g}
              type="button"
              className={`btn btn-block ${settings.goalMinutes === g ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                update({ goalMinutes: g });
                setStep(2);
              }}
            >
              <TPlural base="minutes" n={g} />
            </button>
          ))}
        </div>
      )}

      {step === 2 && (
        <div className="card stack">
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => {
              update({ onboarded: true });
              go('home');
            }}
          >
            <Line k="onboarding.start" />
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-block"
            onClick={() => {
              update({ onboarded: true });
              go('placement');
            }}
          >
            <Line k="placement.title" />
          </button>
          <p className="muted" style={{ margin: 0, textAlign: 'center' }}>
            <Line k="placement.hint" />
          </p>
        </div>
      )}
    </div>
  );
}
