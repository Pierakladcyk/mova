/**
 * Справочник правил: поиск, группы по разделам учебника; у правила — название, место в справочнике и в книге, объяснение
 * на языке интерфейса (в двуязычном режиме — оба), примеры, норма 1918 г., текст учебника и тренировка.
 * Маршруты: #/rules, #/rules/GRAPH (группа), #/rules/GRAPH-09 (одно правило).
 */
import { useMemo, useState } from 'react';
import { RULE_SIGNS } from '../../core/search/rule-signs.ts';
import { ruleIndex, searchRules, type RuleDoc } from '../../core/search/rules.ts';
import { loadExplain, loadPractice, useData } from '../data/course.ts';
import { T, TPlural, translate, useT } from '../i18n/i18n.tsx';
import { RuleTitle, RuleView, RULES, RULE_BY_ID, ruleNumber, ruleParagraphs } from '../ui/RuleView.tsx';
import { Icon } from '../ui/Icons.tsx';
import { go } from '../router.ts';

const GROUPS = [...new Set(RULES.map((r) => r.group))];
const MAX_HITS = 40;

function PracticeButton({ id }: { id: string }) {
  return (
    <button type="button" className="btn btn-secondary rule-practice" onClick={() => go(`practice/rule-${id}`)}>
      <T k="rules.practice" />
    </button>
  );
}

/** Правило в списке: номер и название (в найденном — раздел), по нажатию — объяснение и тренировка. */
function RuleItem({ id, found = false }: { id: string; found?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="card rule-item" id={id} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        {!found && <span className="rule-no">{ruleNumber(id)}</span>}
        <span className="rule-name">
          <b>
            <RuleTitle id={id} />
          </b>
          {found && (
            <span className="muted">
              <T k={`rules.group.${RULE_BY_ID.get(id)!.group}`} />
            </span>
          )}
        </span>
      </summary>
      {open && (
        <div className="stack" style={{ gap: 12, marginTop: 12 }}>
          <RuleView id={id} title={false} />
          <PracticeButton id={id} />
        </div>
      )}
    </details>
  );
}

/** Всё, по чему ищем: названия и объяснения на обоих языках, примеры из справочника и из заданий. */
function useRuleSearch(query: string) {
  const { data: explain } = useData(loadExplain, []);
  const { data: practice } = useData(loadPractice, []);
  const docs = useMemo<RuleDoc[]>(
    () =>
      RULES.map((r) => {
        const e = explain?.[r.id];
        const p = practice?.rules[r.id];
        return {
          id: r.id,
          pars: ruleParagraphs(r.par),
          titles: [r.title_ru, ...(p ? [p.t.be.t, p.t.ru.t] : [])],
          examples: [...(e?.ex ?? []).map((x) => x.t), ...(p?.ex ?? []).map((x) => x.v.t)],
          texts: e ? [e.be.t, e.ru.t, ...(e.n1918 ? [e.n1918.be.t, e.n1918.ru.t] : [])] : [],
        };
      }),
    [explain, practice],
  );
  const index = useMemo(() => ruleIndex(docs), [docs]);
  return useMemo(() => searchRules(query, index, docs), [query, index, docs]);
}

export function Rules({ group }: { group?: string | undefined }) {
  const { lang } = useT();
  const [query, setQuery] = useState('');
  const hits = useRuleSearch(query);
  const one = group ? RULE_BY_ID.get(group) : undefined;
  if (one) {
    return (
      <div className="stack">
        <button type="button" className="btn btn-ghost" style={{ alignSelf: 'flex-start' }} onClick={() => go(`rules/${one.group}`)}>
          ← <T k={`rules.group.${one.group}`} />
        </button>
        <div className="card stack" style={{ gap: 14 }}>
          <RuleView id={one.id} />
          <PracticeButton id={one.id} />
        </div>
      </div>
    );
  }
  if (group && GROUPS.includes(group)) {
    return (
      <div className="stack">
        <button type="button" className="btn btn-ghost" style={{ alignSelf: 'flex-start' }} onClick={() => go('rules')}>
          ← <T k="common.back" />
        </button>
        <h1>
          <T k={`rules.group.${group}`} />
        </h1>
        <div className="stack" style={{ gap: 10 }}>
          {RULES.filter((r) => r.group === group).map((r) => (
            <RuleItem key={r.id} id={r.id} />
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="stack">
      <h1>
        <T k="rules.title" />
      </h1>
      <div className="search-box">
        <Icon.search />
        <input
          type="search"
          className="field"
          value={query}
          autoComplete="off"
          spellCheck={false}
          aria-label={translate(lang, 'rules.search')}
          placeholder={translate(lang, 'rules.search')}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {query.trim() ? (
        <div className="stack" style={{ gap: 10 }}>
          <span className="muted" role="status">
            {hits.length ? <TPlural base="rules.count" n={hits.length} /> : <T k="rules.searchNone" />}
          </span>
          {hits.slice(0, MAX_HITS).map((h) => (
            <RuleItem key={h.id} id={h.id} found />
          ))}
        </div>
      ) : (
        <div className="grid2">
          {GROUPS.map((g) => (
            <a key={g} className="card rule-group" href={`#/rules/${g}`}>
              <span className="rg-sign" lang="be" aria-hidden="true">
                {RULE_SIGNS[g]}
              </span>
              <span className="rg-t">
                <b>
                  <T k={`rules.group.${g}`} />
                </b>
                <small>
                  <TPlural base="rules.count" n={RULES.filter((r) => r.group === g).length} />
                </small>
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
