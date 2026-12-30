/**
 * Правило учебника: название, место в справочнике и в книге, объяснение на языке интерфейса, примеры, пометка о норме 1918 г.
 * и — в свёрнутом блоке — страницы и текст самого учебника.
 * Код правила («NOUN-08») — внутренний: он стоит в данных и в адресе, но на экране вместо него — название.
 */
import { useState } from 'react';
import rulesData from '../../../data/curated/rules.json';
import { T, useT } from '../i18n/i18n.tsx';
import { Be, RichText } from './Rich.tsx';
import { loadExplain, loadOriginal, loadPractice, useData } from '../data/course.ts';

export interface RuleMeta {
  id: string;
  group: string;
  par: string;
  pagesK: string;
  pagesL: string;
  title_ru: string;
}
export const RULES = rulesData as RuleMeta[];
export const RULE_BY_ID = new Map(RULES.map((r) => [r.id, r]));

/** Номер правила в своей группе: «NOUN-08» → 8. */
export const ruleNumber = (id: string): number => Number(id.split('-')[1]);

/** Параграфы учебника, к которым относится правило: «33–34» → 33, 34; «25.1» → 25; «2, 101» → 2, 101. */
export function ruleParagraphs(par: string): string[] {
  const out: string[] = [];
  for (const m of par.matchAll(/(\d+)(?:–(\d+))?(?:\.\d+)?/g)) {
    const from = Number(m[1]);
    const to = Number(m[2] ?? m[1]);
    for (let n = from; n <= to; n++) if (!out.includes(String(n))) out.push(String(n));
  }
  return out;
}

/** Название правила простым текстом — для программ чтения с экрана. */
export function useRuleName(id: string | null, lang: 'be' | 'ru'): string {
  const { data } = useData(loadPractice, []);
  return (id && data?.rules[id]?.t[lang].t) || '';
}

/** Короткое название правила на языке интерфейса. */
export function RuleTitle({ id, lang: force }: { id: string; lang?: 'be' | 'ru' }) {
  const { lang: uiLang } = useT();
  const lang = force ?? uiLang;
  const { data, error } = useData(loadPractice, []);
  const t = data?.rules[id]?.t;
  if (t) return <Be v={t[lang]} lang={lang} />;
  // пока названия грузятся — пусто; если не загрузились — описание, которое всегда есть в приложении
  return error ? <span lang="ru">{RULE_BY_ID.get(id)?.title_ru}</span> : null;
}

/** Где искать правило: «Существительное · правило 8 · учебник 1918 года, § 21». */
function RulePlace({ r, lang }: { r: RuleMeta; lang: 'be' | 'ru' }) {
  return (
    <p className="muted rule-place">
      <T k={`rules.group.${r.group}`} lang={lang} /> · <T k="rules.no" params={{ n: ruleNumber(r.id) }} lang={lang} /> · <T k="rules.par" params={{ p: r.par }} lang={lang} />
    </p>
  );
}

/** Текст 1918 г.: абзацы, таблицы (строки с «|») и номера страниц издания. */
function OriginalText({ text }: { text: string }) {
  const blocks: Array<{ table: boolean; lines: string[] }> = [];
  for (const line of text.split('\n')) {
    const table = line.startsWith('|');
    if (!line.trim()) {
      blocks.push({ table: false, lines: [] });
      continue;
    }
    const last = blocks[blocks.length - 1];
    if (last && last.table === table && last.lines.length) last.lines.push(line);
    else blocks.push({ table, lines: [line] });
  }
  const cells = (line: string) => line.replace(/^\||\|\s*$/g, '').split('|').map((c) => c.trim());
  return (
    <>
      {blocks
        .filter((b) => b.lines.length)
        .map((b, i) =>
          b.table ? (
            <div key={i} className="orig-table">
              <table>
                <tbody>
                  {b.lines.map((l, k) => (
                    <tr key={k}>
                      {cells(l).map((c, j) => (
                        <td key={j}>{c}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            b.lines.map((l, k) => (/^〈.+〉$/.test(l.trim()) ? <div key={`${i}-${k}`} className="orig-page">{l.trim().replace(/[〈〉]/g, '')}</div> : <p key={`${i}-${k}`}>{l.replace(/〈(.+?)〉/g, '($1)')}</p>))
          ),
        )}
    </>
  );
}

function Original({ r, lang }: { r: RuleMeta; lang: 'be' | 'ru' }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="original" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <T k="rules.original" lang={lang} />
      </summary>
      {open && <OriginalBody r={r} lang={lang} />}
    </details>
  );
}
function OriginalBody({ r, lang }: { r: RuleMeta; lang: 'be' | 'ru' }) {
  const { data, error } = useData(loadOriginal, []);
  if (error) return null;
  return (
    <>
      <p className="hint">
        <T k="rules.originalNote" lang={lang} />
      </p>
      <p className="hint">
        <T k={r.pagesL && r.pagesL !== '—' ? 'rules.pages' : 'rules.pagesOne'} params={{ k: r.pagesK, l: r.pagesL }} lang={lang} />
      </p>
      {data &&
        ruleParagraphs(r.par)
          .filter((p) => data[p])
          .map((p) => (
            <div key={p} className="orig" lang="be">
              <b>§ {p}</b>
              <OriginalText text={data[p]!} />
            </div>
          ))}
    </>
  );
}

export function RuleView({ id, lang: force, title = true }: { id: string; lang?: 'be' | 'ru'; title?: boolean }) {
  const { mode, lang: uiLang } = useT();
  const lang = force ?? uiLang;
  const { data: explain, error } = useData(loadExplain, []);
  const r = RULE_BY_ID.get(id);
  if (!r) return null;
  const e = explain?.[id];
  const both = mode === 'bi' && lang === 'be';
  return (
    <div className="rule-view stack" style={{ gap: 8 }}>
      {title && (
        <h3 className="rule-title">
          <RuleTitle id={id} lang={lang} />
        </h3>
      )}
      <RulePlace r={r} lang={lang} />
      {e ? (
        <>
          <p style={{ margin: 0 }}>
            <RichText v={lang === 'ru' ? e.ru : e.be} lang={lang} />
          </p>
          {both && (
            <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
              <RichText v={e.ru} lang="ru" />
            </p>
          )}
          {e.ex.length > 0 && (
            <div>
              <b>
                <T k="rules.examples" lang={lang} />:
              </b>{' '}
              {e.ex.map((x, i) => (
                <span key={i}>
                  {/* после примера-предложения («Ідзі́ сюды́!») запятая не нужна */}
                  {i > 0 && (/[.?!…]$/.test(e.ex[i - 1]!.t) ? ' ' : ', ')}
                  <Be v={x} className="learn-word" />
                </span>
              ))}
            </div>
          )}
          {e.n1918 && (
            <div className="note-1918">
              <b>
                <T k="rules.n1918" lang={lang} />:
              </b>{' '}
              <RichText v={lang === 'ru' ? e.n1918.ru : e.n1918.be} lang={lang} />
            </div>
          )}
          <Original r={r} lang={lang} />
        </>
      ) : (
        error && (
          <p className="muted" style={{ margin: 0 }}>
            <T k="rules.error" lang={lang} />
          </p>
        )
      )}
    </div>
  );
}
