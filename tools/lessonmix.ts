/** Состав уроков раздела: npx tsx tools/lessonmix.ts 3 — сколько заданий каждого вида. */
import { readFileSync } from 'node:fs';
import type { Task } from '../src/core/course/generate.ts';
import { lessonTasks, sectionReviewTasks } from '../src/core/course/compose.ts';
import type { PracticeData, SectionData } from '../src/core/course/types.ts';
const n = Number(process.argv[2] ?? 1);
const sec = JSON.parse(readFileSync(`public/data/course/s${String(n).padStart(2, '0')}.json`, 'utf8')) as SectionData;
const practice = JSON.parse(readFileSync('public/data/practice.json', 'utf8')) as PracticeData;
const kind = (t: Task) => (t.kind === 'drill' ? `drill:${t.drill}` : t.kind === 'taps' || t.kind === 'order' || t.kind === 'type' ? `${t.kind}:${t.mode}` : t.kind);
const mix = (ts: Task[]) => Object.entries(ts.reduce<Record<string, number>>((a, t) => ((a[kind(t)] = (a[kind(t)] ?? 0) + 1), a), {})).map(([k, v]) => `${k} ${v}`).join(', ');
for (const lesson of sec.lessons) {
  const ts = lessonTasks({ section: sec, lesson, known: sec.words.filter((w) => w.lesson !== lesson.id), seed: 7, practice });
  console.log(`${lesson.id} ${lesson.be.t}: ${ts.filter((t) => t.kind !== 'intro').length} заданий — ${mix(ts)}`);
}
console.log(`${n}-R: ${mix(sectionReviewTasks(sec, 7, practice))}`);
