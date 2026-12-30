/**
 * Критерии приёмки, которые можно проверить по готовым данным приложения (public/data).
 * Дополняют остальные тесты: таблицы учебника — textbook-tables и tables-coverage, интерфейс — i18n,
 * буквы и слова во всех текстах — npm run lint.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CourseIndex, PracticeData, SectionData } from '../src/core/course/types.ts';
import { unpackRows, type PackedWords } from '../src/core/dictionary/pack.ts';
import { MIN_KINDS, ruleCoverage } from '../src/pipeline/coverage.ts';

const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')) as T;
const registry = read<{ rules: Array<{ id: string; par: string }> } | Array<{ id: string; par: string }>>('data/curated/rules.json');
const rules = Array.isArray(registry) ? registry : registry.rules;
const practice = read<PracticeData>('public/data/practice.json');
const explain = read<Record<string, { be: { t: string }; ru: { t: string } }>>('public/data/explain.json');
const index = read<CourseIndex>('public/data/course/index.json');
const sections = index.sections.map((s) => read<SectionData>(`public/data/course/s${String(s.n).padStart(2, '0')}.json`));

/** Параграфов в учебнике 1918 года. */
const PARAGRAPHS = 110;

describe('словарь', () => {
  it('каждая строка списка слов есть в приложении', () => {
    const seen = new Set<number>();
    for (const r of unpackRows(read<PackedWords>('public/data/dict/words.json'))) for (const n of r.lines) seen.add(n);
    // строки пронумерованы подряд: пропуск номера означал бы потерянную статью
    const last = [...seen].reduce((a, b) => Math.max(a, b), 0);
    expect(last).toBeGreaterThan(120_000);
    const missing: number[] = [];
    for (let n = 1; n <= last; n++) if (!seen.has(n)) missing.push(n);
    // две записи без учебной пользы не показываются намеренно, остальные есть все до одной
    expect(missing.length, missing.join()).toBeLessThanOrEqual(2);
  });
});

describe('правила учебника', () => {
  it('каждый параграф покрыт правилом', () => {
    const covered = new Set(rules.flatMap((r) => [...String(r.par).matchAll(/\d+/g)].map((m) => Number(m[0]))));
    expect(Array.from({ length: PARAGRAPHS }, (_, i) => i + 1).filter((n) => !covered.has(n))).toEqual([]);
  });
  it('у каждого правила есть объяснение на двух языках и короткая формулировка', () => {
    const bad = rules.filter((r) => !explain[r.id]?.be.t || !explain[r.id]?.ru.t || !practice.rules[r.id]).map((r) => r.id);
    expect(bad).toEqual([]);
    expect(Object.keys(explain).length).toBe(rules.length);
  });
  it('каждое правило есть в уроках', () => {
    const taught = new Set(sections.flatMap((s) => s.lessons.flatMap((l) => l.rules)));
    expect(rules.filter((r) => !taught.has(r.id)).map((r) => r.id)).toEqual([]);
  });
  it('внутренний код правила («NOUN-08») ученик не видит: ни в текстах, ни на экранах', () => {
    const inText: string[] = [];
    // код целиком в отдельном поле — это ссылка на правило; код внутри фразы увидел бы ученик
    const walk = (v: unknown, at: string): void => {
      if (typeof v === 'string') {
        if (/\b[A-Z]{2,5}-\d\d\b/.test(v) && !/^[A-Z]{2,5}-\d\d$/.test(v)) inText.push(`${at}: ${v}`);
      } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${at}.${k}`);
    };
    walk({ practice, explain, sections, be: read('src/app/i18n/be.json'), ru: read('src/app/i18n/ru.json') }, 'данные');
    expect(inText).toEqual([]);
    const screens = readdirSync(new URL('../src/app', import.meta.url), { recursive: true }).map(String).filter((f) => f.endsWith('.tsx'));
    expect(screens.length).toBeGreaterThan(40);
    expect(screens.filter((f) => />\s*\{(?:\w+\.)?(?:rule|ruleId|id)\}\s*</.test(readFileSync(new URL(`../src/app/${f.split('\\').join('/')}`, import.meta.url), 'utf8')))).toEqual([]);
  });
  it(`каждое правило тренируют не меньше ${MIN_KINDS} видов заданий`, () => {
    const weak = ruleCoverage(rules.map((r) => r.id), sections, practice).filter((c) => c.kinds.length < MIN_KINDS);
    expect(weak).toEqual([]);
  });
});

describe('уроки', () => {
  it('готовы все разделы, у каждой единицы есть статус, неуверенного нет', () => {
    expect(index.sections.filter((s) => !s.ready)).toEqual([]);
    const bad: string[] = [];
    for (const s of sections) {
      for (const x of [...s.words, ...s.gaps, ...s.splits, ...s.forms, ...(s.parses ?? [])]) if (!x.status || x.status === 'needs_review') bad.push(`${s.n}: ${x.id} ${x.status}`);
    }
    expect(bad).toEqual([]);
  });
  it('ни в одном файле данных нет знака ударения внутри текста: он ломал бы поиск и копирование', () => {
    const files = readdirSync(new URL('../public/data', import.meta.url), { recursive: true }).map(String).filter((f) => f.endsWith('.json') && !f.endsWith('original.json'));
    expect(files.length).toBeGreaterThan(25);
    expect(files.filter((f) => /[\u0300\u0301]/.test(readFileSync(new URL(`../public/data/${f.split('\\').join('/')}`, import.meta.url), 'utf8')))).toEqual([]);
  });
});

describe('приватность', () => {
  it('собранному приложению браузер запрещает связываться с чужими адресами', () => {
    const config = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');
    const policy = [...(/const POLICY = \[([\s\S]*?)\]/.exec(config)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("connect-src 'self'");
    // кроме своего адреса разрешены только мелкие картинки, записанные прямо в стилях (data:)
    expect(policy.filter((p) => !/^[a-z-]+ '(?:none|self)'$/.test(p))).toEqual(["img-src 'self' data:"]);
    expect(config).toMatch(/plugins: \[[\s\S]*\bpolicy\(\)/);
    expect(readFileSync(new URL('../index.html', import.meta.url), 'utf8')).toContain('<meta name="referrer" content="no-referrer" />');
  });
  it('в коде приложения нет чужих адресов, кроме страницы проекта', () => {
    const root = new URL('../', import.meta.url);
    const code = ['src/app', 'src/core', 'public'].flatMap((d) => readdirSync(new URL(d, root), { recursive: true }).map((f) => `${d}/${String(f).split('\\').join('/')}`)).filter((f) => /\.(?:tsx?|js|css|html|svg)$/.test(f));
    expect(code.length).toBeGreaterThan(80);
    const found = [...code, 'index.html'].flatMap((f) => [...readFileSync(new URL(f, root), 'utf8').matchAll(/(?:https?|wss?):\/\/[^\s'"`)<]+/g)].map((m) => `${f}: ${m[0]}`));
    expect(found.filter((x) => !/https:\/\/github\.com\/|http:\/\/www\.w3\.org\//.test(x))).toEqual([]);
  });
});
