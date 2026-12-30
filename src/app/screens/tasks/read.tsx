/** Первый экран чтения: сам текст. Прочитали — «Да пытанняў». */
import { useEffect } from 'react';
import type { Task } from '../../../core/course/generate.ts';
import { T, TPrompt } from '../../i18n/i18n.tsx';
import { Passage } from '../../ui/Passage.tsx';
import { isNext } from '../../ui/focus.ts';
import type { Lang } from './common.tsx';

export function ReadView({ task, lang, onNext }: { task: Extract<Task, { kind: 'read' }>; lang: Lang; onNext: () => void }) {
  useEffect(() => {
    // Enter на слове или на кнопке RU открывает подсказку или перевод, а не вопросы
    const on = (e: KeyboardEvent) => void (isNext(e) && onNext());
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onNext]);
  return (
    <>
      <div className="card task">
        <TPrompt k="read.prompt" lang={lang} />
        <Passage text={task.text} lang={lang} />
      </div>
      <button type="button" className="btn btn-primary btn-block" style={{ marginTop: 16 }} onClick={onNext}>
        <T k="read.toQuestions" lang={lang} />
      </button>
    </>
  );
}
