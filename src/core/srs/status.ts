/**
 * Статус слова в «Слоўніку (вучобе)»: новое → изучаю → знаю → выучено. Считается по карточке повторений:
 * пока слово на учебных шагах или возвращается чаще раза в неделю — «изучаю», до трёх недель — «знаю»,
 * дальше — «выучено». Если слово забыто, статус снова падает.
 */
import { intervalDays, type Card } from './fsrs.ts';

export type WordStatus = 'new' | 'learning' | 'known' | 'learned';
export const STATUSES: readonly WordStatus[] = ['new', 'learning', 'known', 'learned'];
export const KNOWN_DAYS = 7;
export const LEARNED_DAYS = 21;

export function statusOf(card: Card | undefined): WordStatus {
  if (!card || card.state === 'new') return 'new';
  if (card.state !== 'review') return 'learning';
  const days = intervalDays(card.stability);
  return days >= LEARNED_DAYS ? 'learned' : days >= KNOWN_DAYS ? 'known' : 'learning';
}

/** Карточка слова: «w:» — слово курса, «d:» — остальные слова словаря. */
export const isWordCard = (id: string): boolean => id.startsWith('w:') || id.startsWith('d:');
/** Карточки, которые повторяются в уроках и в «Паўтарэнні»: слова курса, вставки, формы, правила. */
export const isCourseCard = (id: string): boolean => !id.startsWith('d:');
