/** Каркас: верхняя панель с узором, нижняя навигация на телефоне, боковая — на ПК. */
import type { ReactElement, ReactNode } from 'react';
import { useSettings } from '../state/settings.tsx';
import { T, useT } from '../i18n/i18n.tsx';
import { Icon } from './Icons.tsx';
import { ToastHost } from './components.tsx';
import { reveal } from './transition.ts';

/** short — подпись в нижнем меню телефона, если обычная туда не помещается. */
const NAV: Array<{ id: string; key: string; short?: string; icon: () => ReactElement; mobile: boolean }> = [
  { id: 'home', key: 'nav.home', icon: Icon.home, mobile: true },
  { id: 'review', key: 'nav.review', icon: Icon.review, mobile: true },
  { id: 'dictionary', key: 'nav.dictionary', icon: Icon.dictionary, mobile: true },
  { id: 'study', key: 'nav.study', short: 'nav.studyShort', icon: Icon.study, mobile: true },
  { id: 'rules', key: 'nav.rules', icon: Icon.rules, mobile: true },
  { id: 'profile', key: 'nav.profile', icon: Icon.profile, mobile: false },
  { id: 'settings', key: 'nav.settings', icon: Icon.settings, mobile: false },
];

function NavLink({ id, k, icon: I, current }: { id: string; k: string; icon: () => ReactElement; current: string }) {
  return (
    <a className="navbtn" href={`#/${id}`} aria-current={current === id ? 'page' : undefined}>
      <I />
      <span>
        <T k={k} />
      </span>
    </a>
  );
}

/** Светлые и тёмные цвета одной кнопкой: новые цвета расходятся от неё кругом. */
function ThemeButton() {
  const { t } = useT();
  const { settings, update } = useSettings();
  const dark = settings.theme === 'dark' || (settings.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const next = dark ? 'light' : 'dark';
  const label = `${t('settings.theme')}: ${t(`settings.theme.${next}`)}`;
  const I = dark ? Icon.sun : Icon.moon;
  return (
    <button type="button" className="btn btn-ghost icon-btn theme-btn" aria-label={label} title={label} onClick={(e) => reveal(e.currentTarget, () => update({ theme: next }))}>
      <span key={next} className="theme-i">
        <I />
      </span>
    </button>
  );
}

export function Layout({ current, children, bare = false }: { current: string; children: ReactNode; bare?: boolean }) {
  const { t } = useT();
  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-in">
          <a className="brand" href="#/home">
            <img className="brand-icon" src={`${import.meta.env.BASE_URL}icons/mova-96.png`} alt="" width={32} height={32} />
            <T k="app.name" />
          </a>
          <span className="spacer" />
          <ThemeButton />
          {!bare &&
            (['profile', 'settings'] as const).map((id) => {
              const I = Icon[id];
              return (
                <a key={id} className="btn btn-ghost icon-btn top-link" href={`#/${id}`} aria-label={t(`nav.${id}`)} title={t(`nav.${id}`)} aria-current={current === id ? 'page' : undefined}>
                  <span style={{ width: 24, height: 24, display: 'inline-flex' }}>
                    <I />
                  </span>
                </a>
              );
            })}
        </div>
        <div className="ornament" aria-hidden="true" />
      </header>
      <div className="main">
        <div className={bare ? '' : 'with-side'}>
          {!bare && (
            <nav className="sidenav" aria-label={t('nav.menu')}>
              {NAV.map((n) => (
                <NavLink key={n.id} id={n.id} k={n.key} icon={n.icon} current={current} />
              ))}
            </nav>
          )}
          <main style={{ flex: 1, minWidth: 0 }}>
            <div className="page" key={current}>
              {children}
            </div>
          </main>
        </div>
      </div>
      {!bare && (
        <nav className="bottomnav" aria-label={t('nav.menu')}>
          {NAV.filter((n) => n.mobile).map((n) => (
            <NavLink key={n.id} id={n.id} k={n.short ?? n.key} icon={n.icon} current={current} />
          ))}
        </nav>
      )}
      <ToastHost />
    </div>
  );
}
