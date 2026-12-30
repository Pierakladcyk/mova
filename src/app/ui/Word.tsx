/**
 * Беларусское слово с ударением. Ударение хранится отдельно (номер гласной), а знак рисуется
 * через CSS (::after), поэтому в тексте страницы его нет: копирование, поиск и перенос строки
 * работают с целым словом, экранный диктор читает слово целиком.
 */
import { Fragment } from 'react';
import stressMap from '../i18n/be.stress.json';
import { useSettings } from '../state/settings.tsx';

const VOWELS = 'аеёіоуыэюяАЕЁІОУЫЭЮЯ';
const STRESS = stressMap as Record<string, number>;

export function Stressed({ word, stress, show = true }: { word: string; stress: number; show?: boolean }) {
  const known = stress > 0 ? { 'data-s': stress } : {};
  if (!show || stress < 1)
    return (
      <span className="w" {...known}>
        {word}
      </span>
    );
  let v = 0;
  const parts: Array<string | { ch: string }> = [];
  let buf = '';
  for (const ch of word) {
    if (VOWELS.includes(ch)) {
      v++;
      if (v === stress && ch !== 'ё' && ch !== 'Ё') {
        parts.push(buf, { ch });
        buf = '';
        continue;
      }
    }
    buf += ch;
  }
  parts.push(buf);
  return (
    <span className="w" {...known}>
      {parts.map((p, i) =>
        typeof p === 'string' ? <Fragment key={i}>{p}</Fragment> : <span key={i} className={p.ch === p.ch.toUpperCase() ? 'sv up' : 'sv'}>{p.ch}</span>,
      )}
    </span>
  );
}

/** Текст из нескольких слов: ударения из словаря ударений интерфейса. */
export function BeText({ text, kind = 'ui' }: { text: string; kind?: 'ui' | 'material' }) {
  const { settings } = useSettings();
  const show = kind === 'ui' ? settings.stressUi : settings.stressMaterial;
  const tokens = text.split(/([\p{Script=Cyrillic}’]+)/u);
  return (
    <>
      {tokens.map((tok, i) => {
        // чётные куски — то, что между словами
        return i % 2 ? <Stressed key={i} word={tok} stress={STRESS[tok.toLowerCase()] ?? 0} show={show} /> : <Fragment key={i}>{tok}</Fragment>;
      })}
    </>
  );
}

/** Учебное слово с известным ударением (из данных курса или словаря). */
export function LearnWord({ word, stress }: { word: string; stress: number }) {
  const { settings } = useSettings();
  return (
    <span className="learn-word" lang="be">
      <Stressed word={word} stress={stress} show={settings.stressMaterial} />
    </span>
  );
}
