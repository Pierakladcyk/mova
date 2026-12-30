/**
 * Учебный беларусский текст (Bt): ударения хранятся отдельно (индексы символов), знак рисует CSS.
 * Можно выделить буквы (mark) и заменить часть текста пропуском (gap) — для вставок буквы.
 */
import { Fragment, type ReactNode } from 'react';
import type { Bt } from '../../core/course/types.ts';
import { countVowels } from '../../core/text/normalize.ts';
import { useSettings } from '../state/settings.tsx';

const TOKEN = /[\p{Script=Cyrillic}’]+/gu;

interface Props {
  v: Bt;
  /** Показывать ударения (по умолчанию — как в настройках учебного материала). */
  stress?: boolean;
  mark?: [number, number];
  gap?: { at: [number, number]; content: ReactNode };
  className?: string;
  lang?: "be" | "ru";
}

export function Be({ v, stress, mark, gap, className, lang = "be" }: Props) {
  const { settings } = useSettings();
  const show = stress ?? settings.stressMaterial;
  const marks = new Set(show ? v.s : []);
  const t = v.t;
  const out: ReactNode[] = [];
  let key = 0;
  const charNode = (i: number) => {
    const ch = t[i]!;
    const inMark = mark && i >= mark[0] && i < mark[1];
    let node: ReactNode = ch;
    if (marks.has(i)) node = <span className={ch === ch.toUpperCase() ? 'sv up' : 'sv'}>{ch}</span>;
    // выделение из нескольких букв или слов — сплошная полоса: скругляем только её края
    if (inMark) node = <mark className={`mk${i === mark[0] ? ' l' : ''}${i === mark[1] - 1 ? ' r' : ''}`}>{node}</mark>;
    return <Fragment key={key++}>{node}</Fragment>;
  };
  // разбиваем на слова, чтобы слово с ударением не переносилось посередине
  let pos = 0;
  let gapDone = false;
  const pushRange = (from: number, to: number) => {
    for (let i = from; i < to; ) {
      // пропуск на несколько слов («у перад»): остаток уже показан в пропуске
      if (gap && gapDone && i >= gap.at[0] && i < gap.at[1]) {
        i = Math.min(gap.at[1], to);
        continue;
      }
      if (gap && !gapDone && i === gap.at[0]) {
        // ударная гласная сама на месте пропуска буквы (ц_гла): знак ставим над пропуском;
        // если пропущено целое слово — нет (знак над всем словом ничего не значит)
        const stressed = gap.at[1] - gap.at[0] <= 2 && [...marks].some((k) => k >= gap.at[0] && k < gap.at[1]);
        out.push(
          <span key={key++} className="gap-box">
            {stressed ? <span className="sv">{gap.content}</span> : gap.content}
          </span>,
        );
        gapDone = true;
        i = gap.at[1];
        continue;
      }
      out.push(charNode(i));
      i++;
    }
  };
  // {{!…}} — не наша норма (классическое написание, 1918 г., русское): курсивом и приглушённо
  const within = (pairs: number[] | undefined, i: number) => {
    if (pairs) for (let k = 0; k + 1 < pairs.length; k += 2) if (i >= pairs[k]! && i < pairs[k + 1]!) return true;
    return false;
  };
  for (const m of t.matchAll(TOKEN)) {
    const s = m.index ?? 0;
    const e = s + m[0].length;
    pushRange(pos, s);
    const before = out.length;
    pushRange(s, e);
    const word = out.splice(before);
    // data-s — номер ударной гласной: по нему подсказка (TapHint) отличает за́мак от замка́
    const at = v.s.find((i) => i >= s && i < e);
    out.push(
      <span
        key={key++}
        className={within(v.f, s) ? 'w alien' : within(v.x, s) ? 'w part' : 'w'}
        {...(at === undefined ? {} : { 'data-s': countVowels(t.slice(s, at + 1)) })}
        {...(lang === 'ru' && within(v.b, s) ? { lang: 'be' } : {})}
      >
        {word}
      </span>,
    );
    pos = e;
  }
  pushRange(pos, t.length);
  if (gap && !gapDone) out.push(<span key={key++} className="gap-box">{gap.content}</span>);
  return (
    <span className={className} lang={lang}>
      {out}
    </span>
  );
}

/** Текст объяснения: беларусский или русский, с беларусскими вставками. */
export function RichText({ v, lang }: { v: Bt; lang: "be" | "ru" }) {
  return <Be v={v} lang={lang} />;
}
