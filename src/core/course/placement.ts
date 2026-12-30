/**
 * «Тэст на ўзровень» (первый запуск и настройки) и проверка «ужо ведаю гэты раздзел» на дорожке.
 *
 * Уровни идут по очереди: A → B → C. В каждом — по {PLACEMENT_PER_SECTION} задания из каждого раздела:
 * слово (вспомнить и написать) и правило. Уровень сдан — его разделы засчитываются без уроков,
 * начинается следующий. Как только сдать уже нельзя, тест заканчивается: новичку не приходится
 * проходить его до конца.
 */
import type { CourseIndexEntry, SectionData } from './types.ts';
import type { Answer } from '../srs/session.ts';
import type { Task } from './generate.ts';
import { levelTestTasks, sectionReviewTasks } from './compose.ts';

export const LEVELS = ['A', 'B', 'C'] as const;
export type Level = (typeof LEVELS)[number];

/** По сколько заданий из каждого раздела в тесте на уровень. */
export const PLACEMENT_PER_SECTION = 2;

/**
 * Сколько процентов правильных ответов нужно, чтобы засчитать разделы без уроков. Строже контрольной
 * уровня (70 %): там уроки уже пройдены, а здесь их пропускают целиком.
 */
export const SKIP_PASS = 80;

/** Все разделы уровня готовы — по нему есть контрольная, и его можно засчитать тестом. */
export function levelReady(sections: CourseIndexEntry[], level: string): boolean {
  const secs = sections.filter((s) => s.level === level);
  return secs.length > 0 && secs.every((s) => s.ready);
}

/** Уровни теста: по порядку, пока готовы все разделы (дальше неготового уровня не идём). */
export function placementLevels(sections: CourseIndexEntry[]): Level[] {
  const out: Level[] = [];
  for (const lv of LEVELS) {
    if (!levelReady(sections, lv)) break;
    out.push(lv);
  }
  return out;
}

export const placementTasks = (sections: SectionData[], seed: number): Task[] => levelTestTasks(sections, seed, PLACEMENT_PER_SECTION);

/** Проверка раздела: те же задания, что в его итоговом повторении, — слова, правила и упражнения вперемешку. */
export const sectionSkipTasks = (section: SectionData, seed: number): Task[] => sectionReviewTasks(section, seed);

/** Баллы за первые попытки: верно — 1, опечатка — 0,5 (как в accuracy). */
function points(answers: Answer[]): { got: number; done: number } {
  const first = answers.filter((a) => !a.retry);
  return { got: first.reduce((s, a) => s + (a.verdict === 'correct' ? 1 : a.verdict === 'typo' ? 0.5 : 0), 0), done: first.length };
}

/** Результат теста в процентах от всех его заданий: если тест остановлен раньше, остальные не засчитаны. */
export function testPercent(answers: Answer[], total: number): number {
  return total > 0 ? Math.round((points(answers).got / total) * 100) : 0;
}

/** Хватит ли баллов, если на все оставшиеся задания ответить верно. Нет — тест пора заканчивать. */
export function canStillPass(answers: Answer[], total: number, pass = SKIP_PASS): boolean {
  const { got, done } = points(answers);
  return total > 0 && Math.round(((got + (total - done)) / total) * 100) >= pass;
}
