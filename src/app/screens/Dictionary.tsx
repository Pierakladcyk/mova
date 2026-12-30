/**
 * «Слоўнік»: поиск по любой форме слова и по русскому переводу, подсказки при опечатках, фильтры
 * (часть речи, тема, частота, избранное, «изучаю», «выучено»). Ищет отдельный поток (app/dict).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Filter, Hit, SearchResult } from '../../core/dictionary/engine.ts';
import { statusOf, type WordStatus } from '../../core/srs/status.ts';
import type { Card } from '../../core/srs/fsrs.ts';
import { dict, useDictStats } from '../dict/client.ts';
import { srsAll } from '../state/db.ts';
import { useMarks } from '../state/words.ts';
import { T, TPlural, useT } from '../i18n/i18n.tsx';
import { Busel } from '../ui/Busel.tsx';
import { Icon } from '../ui/Icons.tsx';
import { Segmented } from '../ui/components.tsx';
import { BeText } from '../ui/Word.tsx';
import { WordRow } from '../ui/WordRow.tsx';

type Mine = 'all' | 'fav' | 'learning' | 'learned';
interface Search {
  q: string;
  pos: string;
  theme: string;
  tier: number;
  mine: Mine;
  limit: number;
  open: boolean;
}
const PAGE = 40;
const EMPTY: Search = { q: '', pos: '', theme: '', tier: 0, mine: 'all', limit: PAGE, open: false };
const POS = ['noun', 'verb', 'adj', 'adv', 'pron', 'num', 'prep', 'conj', 'part', 'intj', 'participle'];
const LETTERS = ['ў', 'і', '’', 'ё', 'ґ'];

/** Поиск и место в списке сохраняются, пока ученик смотрит карточку слова и возвращается. */
let last: { s: Search; scroll: number } = { s: EMPTY, scroll: 0 };

export const formatN = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

export function Dictionary() {
  const { t, lang } = useT();
  const { stats, error } = useDictStats();
  const marks = useMarks();
  const [s, setS] = useState<Search>(last.s);
  const [found, setFound] = useState<{ key: string; r: SearchResult } | null>(null);
  const [cards, setCards] = useState<Map<string, Card> | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const restore = useRef(last.scroll);

  useEffect(() => {
    last = { s, scroll: last.scroll };
  }, [s]);
  useEffect(() => {
    void srsAll().then((list) => setCards(new Map(list.map((c) => [c.id, c]))));
    const on = () => (last = { ...last, scroll: window.scrollY });
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);

  const filtered = !!(s.pos || s.theme || s.tier || s.mine !== 'all');
  /** Карточки со статусом «изучаю» и «знаю» или «выучено». */
  const byStatus = useMemo(() => {
    const pick = (want: WordStatus[]) => [...(cards?.values() ?? [])].filter((c) => want.includes(statusOf(c))).map((c) => c.id);
    return { learning: pick(['learning', 'known']), learned: pick(['learned']) };
  }, [cards]);

  const key = JSON.stringify([s.q.trim(), s.pos, s.theme, s.tier, s.mine, s.limit, s.mine === 'fav' ? marks?.fav.length : 0]);
  const active = !!s.q.trim() || filtered;
  useEffect(() => {
    if (!active || !marks || !cards) return;
    let alive = true;
    const wait = setTimeout(
      () => {
        void (async () => {
          const filter: Filter = {};
          if (s.pos) filter.pos = s.pos;
          if (s.theme) filter.theme = s.theme;
          if (s.tier) filter.tier = s.tier;
          if (s.mine === 'fav') filter.ids = marks.fav;
          else if (s.mine !== 'all') filter.ids = await dict.idsOf(byStatus[s.mine]);
          const r = await dict.search(s.q, filter, s.limit);
          if (alive) setFound({ key, r });
        })();
      },
      s.q ? 90 : 0,
    );
    return () => {
      alive = false;
      clearTimeout(wait);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, active, marks === null, cards === null]);

  // вернулись с карточки: ставим страницу туда же
  useEffect(() => {
    if (!found || !restore.current) return;
    window.scrollTo(0, restore.current);
    restore.current = 0;
  }, [found]);

  const set = (patch: Partial<Search>) => setS((old) => ({ ...old, limit: PAGE, ...patch }));
  const type = (ch: string) => {
    const el = input.current;
    const at = el?.selectionStart ?? s.q.length;
    set({ q: s.q.slice(0, at) + ch + s.q.slice(el?.selectionEnd ?? at) });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + 1, at + 1);
    });
  };
  const r = active ? found?.r : undefined;
  const list = (hits: Hit[]) => hits.map((h) => <WordRow key={h.id + (h.via?.f ?? '')} hit={h} status={cards ? statusOf(cards.get(h.card)) : undefined} />);
  const more = r && (r.beTotal > r.be.length || r.ruTotal > r.ru.length);

  return (
    <div className="stack">
      <h1>
        <T k="dict.title" />
      </h1>
      <div className="dict-top">
        <div className="dict-field">
          <span className="dict-lens" aria-hidden="true">
            <Icon.search />
          </span>
          <input
            ref={input}
            className="field"
            type="search"
            value={s.q}
            onChange={(e) => set({ q: e.target.value })}
            placeholder={t('dict.search')}
            aria-label={t('dict.search')}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
        </div>
        <div className="letters dict-letters" role="group" aria-label={t('lesson.letters')}>
          {LETTERS.map((ch) => (
            <button key={ch} type="button" onClick={() => type(ch)} lang="be">
              {ch}
            </button>
          ))}
          <button type="button" className={`dict-filter-btn${filtered ? ' on' : ''}`} aria-expanded={s.open} onClick={() => setS((o) => ({ ...o, open: !o.open }))}>
            <T k="dict.filters" />
          </button>
        </div>
        {s.open && (
          <div className="card dict-filters">
            <label>
              <T k="dict.f.pos" />
              <select className="field" value={s.pos} onChange={(e) => set({ pos: e.target.value })}>
                <option value="">{t('dict.f.all')}</option>
                {POS.map((p) => (
                  <option key={p} value={p}>
                    {t(`drill.pos.${p}`)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <T k="dict.f.theme" />
              <select className="field" value={s.theme} onChange={(e) => set({ theme: e.target.value })}>
                <option value="">{t('dict.f.all')}</option>
                {stats?.themes.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x[lang]} ({x.n})
                  </option>
                ))}
              </select>
            </label>
            <label>
              <T k="dict.f.tier" />
              <select className="field" value={s.tier} onChange={(e) => set({ tier: Number(e.target.value) })}>
                <option value={0}>{t('dict.f.all')}</option>
                {[1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    {t(`dict.tier${n}`)}
                  </option>
                ))}
              </select>
            </label>
            <div className="dict-mine">
              <Segmented<Mine>
                label={t('dict.f.mine')}
                value={s.mine}
                onChange={(mine) => set({ mine })}
                options={(['all', 'fav', 'learning', 'learned'] as const).map((v) => ({ value: v, label: <T k={`dict.mine.${v}`} /> }))}
              />
            </div>
            {filtered && (
              <button type="button" className="btn btn-ghost btn-small" onClick={() => set({ pos: '', theme: '', tier: 0, mine: 'all' })}>
                <T k="dict.f.reset" />
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="empty">
          <Busel mood="sad" size={96} />
          <p>
            <T k="dict.error" />
          </p>
          <button type="button" className="btn btn-secondary" onClick={() => window.location.reload()}>
            <T k="dict.retry" />
          </button>
        </div>
      )}
      {!stats && !error && (
        <p className="muted dict-wait" role="status">
          <span className="dict-spin" aria-hidden="true" />
          <T k="dict.loading" />
        </p>
      )}

      {stats && !active && (
        <>
          <p className="muted" style={{ margin: 0 }}>
            <T k="dict.stats" params={{ n: formatN(stats.articles), m: formatN(stats.translated) }} /> <T k="tip.about" />
          </p>
          <h2 className="dict-h">
            <T k="dict.themes" />
          </h2>
          <div className="theme-chips">
            {stats.themes.map((x) => (
              <button key={x.id} type="button" className="chip theme-chip" onClick={() => set({ theme: x.id, open: true })}>
                {lang === 'be' ? <BeText text={x.be} /> : x.ru} <small>{x.n}</small>
              </button>
            ))}
          </div>
        </>
      )}

      {stats && active && r && (
        <div aria-live="polite">
          {r.maybe.length > 0 && (
            <section className="card dw-group maybe">
              <h2>
                <T k="dict.maybe" />
              </h2>
              {list(r.maybe)}
            </section>
          )}
          {r.be.length > 0 && (
            <section className="card dw-group">
              <h2>
                <T k="dict.be" /> <small className="muted">{formatN(r.beTotal)}</small>
              </h2>
              {list(r.be)}
            </section>
          )}
          {r.ru.length > 0 && (
            <section className="card dw-group">
              <h2>
                <T k="dict.ru" /> <small className="muted">{formatN(r.ruTotal)}</small>
              </h2>
              {list(r.ru)}
            </section>
          )}
          {!r.be.length && !r.ru.length && !r.maybe.length && (
            <div className="empty">
              <Busel mood="think" size={96} />
              <p>
                <T k={s.mine !== 'all' && !s.q.trim() ? `dict.none.${s.mine}` : 'dict.none'} />
              </p>
            </div>
          )}
          {more && (
            <button type="button" className="btn btn-secondary btn-block" style={{ marginTop: 12 }} onClick={() => set({ limit: s.limit + 100 })}>
              <T k="dict.more" />
            </button>
          )}
          {r.be.length + r.ru.length > 0 && !more && (
            <p className="muted" style={{ textAlign: 'center' }}>
              <TPlural base="words" n={r.beTotal + r.ruTotal} />
            </p>
          )}
        </div>
      )}
    </div>
  );
}
