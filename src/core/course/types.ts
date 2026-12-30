/**
 * Форматы учебных данных. Исходники — `data/curated/course/sNN.json` (ударение — «+» после ударной
 * гласной, как в грамматической базе); сборка `npm run course` проверяет их и пишет `public/data/course/*.json`.
 * В собранных данных ударение хранится отдельно от текста: `s` — номера символов ударных гласных
 * в строке `t`. Поэтому в самом тексте знаков ударения нет (копирование и поиск не ломаются).
 */

/** Беларусский текст с ударениями. */
export interface Bt {
  t: string;
  /** Индексы символов в `t`, над которыми стоит ударение (над «ё» знак не ставится). */
  s: number[];
  /** Не наша норма ({{!…}}: классическое написание, формы 1918 г., русские буквы): пары [начало, конец) в `t`. */
  f?: number[];
  /** Беларусские слова внутри русского текста: пары [начало, конец) в `t`. */
  b?: number[];
  /** Буквы, звуки и части слова ({{ы}}, {{[дошч]}}) — не слова, искать их в словаре не нужно: пары [начало, конец). */
  x?: number[];
}

/** Откуда взято ударение: грамматическая база, односложное слово, «ё», проверено вручную. */
export type StressSource = 'gdb' | 'mono' | 'yo' | 'manual';

/** Откуда взято и проверено ли. `needs_review` в уроки не попадает никогда. */
export type Status = 'source' | 'generated_by_rule' | 'ai_verified' | 'needs_review';

export interface CourseWord {
  /** Беларусское написание без ударения — общий ID слова во всём курсе. */
  id: string;
  be: Bt;
  /** Переводы на русский: первый — основной. */
  ru: string[];
  /** Другие правильные написания (варианты из словаря), принимаются в ответах. */
  alt: string[];
  lesson: string;
  /** В слове есть омограф с другим ударением — заданий «поставь ударение» по нему не даём. */
  stressAmb: boolean;
  /** Ударение хотя бы в одном слове фразы проверено вручную, а не по базе. */
  stressManual: boolean;
  /** Можно ли давать задание «сколько звуков в дз/дж» (нет стыка приставки). */
  digraph: boolean;
  /** Омограф: то же написание с другим ударением и значением (ка́ра — кара́). Ударение показывается всегда. */
  homograph: boolean;
  gender?: Gender;
  /** Число: только единственное, только множественное или оба. Проверяется по грамматической базе. */
  number?: NumberKind;
  /** Часть речи (для упражнения «Якая гэта часьціна мовы?»). Проверяется по грамматической базе. */
  pos?: PosKind;
  /** Разрад прыслоўя (для упражнения «На якое пытанне адказвае прыслоўе?»). В грамматической базе слово должно быть прыслоўем. */
  advq?: AdvqKind;
  /** Спряжение глагола (1 или 2, по грамматической базе) и форма «ты …» с ударением — для упражнения «Якое спражэньне?». */
  conj?: { n: 1 | 2; ty: Bt };
  /**
   * Слова с тем же переводом: другие слова курса, у которых среди переводов есть основной перевод этого слова
   * (ха́та и дом — оба «дом»), и проверенные слова словаря (data/curated/course-synonyms.json: ма́ці — ма́тка).
   * В задании «напиши по-белорусски» они тоже засчитываются, а неверным вариантом друг для друга не бывают.
   */
  syn?: string[];
  note?: { be: Bt; ru: Bt };
  status: Status;
}

/** Вставка буквы: правильный вариант — options[answer]. */
export interface GapItem {
  id: string;
  rule: string;
  lesson: string;
  /** Текст с правильной буквой. */
  text: Bt;
  /** Позиция пропуска в text.t: [начало, конец). */
  at: [number, number];
  options: string[];
  answer: number;
  /** Одно слово (неправильные варианты не существуют в словаре) или предложение (ошибку ловит линтер). */
  kind: 'word' | 'sentence';
  /** Перевод на русский (слово или предложение). */
  ru?: string;
  status: Status;
}

export type DrillKind =
  | 'vowel'
  | 'alphabet'
  | 'syllables'
  | 'semivowel'
  | 'jot'
  | 'digraph'
  | 'gender'
  | 'number'
  | 'stress'
  | 'hardsoft'
  | 'manner'
  | 'place'
  | 'person'
  | 'voicing'
  | 'pos'
  | 'conj'
  | 'case'
  | 'advq';

/** Часьціны мовы (§ 15): імя, прымета, чысло, займя, дзеяслоў, прыслоўе, прыймя, злуч, кліч. Проверяется по грамматической базе. */
export type PosKind = 'noun' | 'adj' | 'num' | 'pron' | 'verb' | 'adv' | 'prep' | 'conj' | 'intj';

/** Разрад прыслоўя (§ 82): месца (дзе? куды? адкуль?), часу (калі?), прычыны (чаму?), спосабу дзеяння (як?). */
export type AdvqKind = 'place' | 'time' | 'cause' | 'manner';

/** Лік: толькі адзіночны (малако́), толькі множны (са́ні) або абодва (стол — сталы́). */
export type NumberKind = 'sg' | 'pl' | 'both';

/** Род имени: мужчынскі, жаноцкі, ніякі, агульны (сірата, калека). Проверяется по грамматической базе. */
export type Gender = 'm' | 'f' | 'n' | 'c';

/** Перенос слова: правильный вариант — options[answer]; неверные нарушают правила переноса. */
export interface SplitItem {
  id: string;
  rule: string;
  lesson: string;
  word: Bt;
  options: string[];
  answer: number;
  status: Status;
}

/**
 * «Выбери форму»: исходное слово → нужная форма (стол → сталы́). Правильный вариант — options[answer];
 * при сборке он сверяется с формами грамматической базы по тегу (NP — им. п. мн. ч. и т. д.), неверные
 * варианты такой формой этого слова быть не должны.
 */
export interface FormItem {
  /** Другие верные формы с тем же тегом — для ввода («маёю» и «маёй»). */
  also?: string[];
  /** Во ввод не ставим: форм винительного склона несколько (живое и неживое), контекст их не различает. */
  noType?: boolean;
  id: string;
  rule: string;
  lesson: string;
  base: Bt;
  /** Тег формы в грамматической базе: NP — назоўны склон множнага ліку, GS — родны адзіночнага і т. д. */
  tag: string;
  /** Правильная форма с ударением (варианты показываются без ударения, чтобы не подсказывать). */
  form: Bt;
  options: string[];
  answer: number;
  /** У исходного слова есть омограф с другим ударением (вада́ — ва́да): ударение показывается всегда. */
  stressBase?: boolean;
  /** Предложение с правильной формой («Я ба́чу стол.») и место формы в нём — форма выбирается в контексте. */
  ctx?: Bt;
  at?: [number, number];
  /** Перевод исходного слова (или предложения, если есть ctx). */
  ru?: string;
  /** Неверный вариант — тоже слово («Сядзь» и «Сядзьце, калі ласка!»): без перевода предложения не решить, показываем его всегда. */
  needRu?: true;
  status: Status;
}

/** Часціны сказа (§ 105–106): дзейнік, сказнік, азначэнне, дапаўненне, акалічнасць. */
export type SentencePart = 'subj' | 'pred' | 'attr' | 'obj' | 'adv';
/**
 * Что спрашивается о предложении: `part` — какая это часціна сказа (выделенные слова);
 * `size` — кароткі ці развіты; `subject` — поўны, няпоўны ці безасабовы (§ 107).
 */
export type ParseAsk = 'part' | 'size' | 'subject';

/**
 * «Разбор предложения»: выделенные слова (или весь сказ) и вопрос о них. Ответ — ключ из `choices`
 * (варианты всегда в порядке учебника). Сборка сверяет ответ с грамматической базой: дзейнік — в назоўным склоне,
 * сказнік — спрягаемая форма дзеяслова и т. д.
 */
export interface ParseItem {
  id: string;
  rule: string;
  lesson: string;
  text: Bt;
  /** Выделенные символы в text.t: [начало, конец); у вопросов о всём сказе с контекстом — этот сказ. */
  at?: [number, number];
  ask: ParseAsk;
  answer: string;
  choices: string[];
  ru?: string;
  status: Status;
}

export interface Lesson {
  id: string;
  be: Bt;
  ru: string;
  rules: string[];
  words: string[];
  gaps: string[];
  splits: string[];
  forms: string[];
  /** Задания «разбор предложения» (раздел 22). */
  parses?: string[];
  drills: DrillKind[];
}

export interface RuleExplain {
  be: Bt;
  ru: Bt;
  /** Примеры (беларусские). */
  ex: Bt[];
  /** Пометка о норме 1918 г., если она отличается от словаря. */
  n1918?: { be: Bt; ru: Bt };
  status: Status;
}

export interface SectionData {
  n: number;
  words: CourseWord[];
  gaps: GapItem[];
  splits: SplitItem[];
  forms: FormItem[];
  /** Разбор предложения (раздел 22); в старых данных поля нет. */
  parses?: ParseItem[];
  lessons: Lesson[];
  explain: Record<string, RuleExplain>;
}

export interface CourseIndexEntry {
  n: number;
  level: string;
  /** Название раздела; ударения — из словаря ударений интерфейса. */
  be: string;
  ru: string;
  rules: string[];
  /** Есть ли уже уроки (данные раздела собраны). */
  ready: boolean;
  lessons: Array<{ id: string; be: Bt; ru: string }>;
  /** Текст для чтения этого раздела: id и название. */
  text?: { id: string; title: Bi };
}

export interface CourseIndex {
  sections: CourseIndexEntry[];
}

// ---------- дополнительные задания (data/curated/practice → public/data/practice.json) ----------
/** Текст на двух языках: формулировка или вариант ответа показывается на языке задания (BE/RU). */
export interface Bi {
  be: Bt;
  ru: Bt;
}

/** Пример к правилу; `at` — выделенное место, где правило действует. */
export interface RuleExample {
  v: Bt;
  at?: [number, number];
  ru?: string;
}

/**
 * Короткое название правила и примеры — для заданий «якое правіла тут дзейнічае» и «які прыклад на правіла».
 * `why` — правила, названия которых точно не подходят к этим примерам; `not` — правила, чьи примеры точно
 * не подходят к этому названию (наборы проверены вручную: spots.json).
 */
export interface RulePractice {
  t: Bi;
  ex: RuleExample[];
  why: string[];
  not: string[];
}

/** «Раскладзі па групах»: `c` — номер столбца. */
export interface SortItem {
  id: string;
  rule: string;
  q: Bi;
  cols: Bi[];
  items: Array<{ v: Bt; at?: [number, number]; c: number }>;
  /** Ударения показывать только после ответа (иначе они подскажут). */
  hideStress?: boolean;
}

/** Вопрос по правилу: правильный ответ — options[0]. */
export interface QuizItem {
  id: string;
  rule: string;
  q: Bi;
  options: Bi[];
}

/** Пары «беларусское — беларусское». */
export interface MatchItem {
  id: string;
  rule?: string;
  q: Bi;
  pairs: Array<[Bt, Bt]>;
}

/** Знак препинания, его правило и название. */
export interface SignItem {
  rule: string;
  sign: string;
  name: Bi;
}

/** Таблица форм: строки с подписью и формой (из грамматической базы). */
export interface TableItem {
  id: string;
  rule: string;
  base: Bt;
  ru: string;
  rows: Array<{ l: Bi; v: Bt }>;
}

export interface CommaItem {
  id: string;
  rule: string;
  text: Bt;
  ru: string;
}

/** Сказ по схеме: кусочки по порядку и часціны сказа. */
export interface SchemeItem {
  id: string;
  rule: string;
  parts: Array<{ p: SentencePart; v: Bt }>;
  extra: Bt[];
  ru: string;
}

/** Состав слова: `cuts` — номера символов, с которых начинаются новые части. */
export interface PartsItem {
  id: string;
  rule: string;
  ask: 'all' | 'prefix' | 'compound';
  word: Bt;
  cuts: number[];
  extra: string[];
  ru: string;
}

/** «Утвары слова па ўзоры»: образец и слова, от которых надо образовать. */
export interface DeriveItem {
  id: string;
  rule: string;
  q: Bi;
  model: [Bt, Bt];
  items: Array<{ from: Bt; to: Bt; accepted: string[] }>;
}

/** «Як чытаецца — як пішацца»: say — произношение, wrong — неверные чтения, spell — неверные написания. */
export interface SoundItem {
  id: string;
  rule: string;
  word: Bt;
  say: string;
  wrong: string[];
  spell: string[];
}

export interface ThemeItem {
  id: string;
  name: Bi;
  words: string[];
  /** Темы, слова которых рядом не ставим: «лишнее» было бы спорным. */
  near: string[];
}

/** Подсказка к слову текста: место, начальная форма, перевод, часть речи и характеристика формы (ключи строк gram.*). */
export interface WordGloss {
  at: [number, number];
  l: Bt;
  ru: string;
  pos: string;
  g: string[];
  /** ID слова курса, если это слово из уроков. */
  id?: string;
}
/** Короткий текст или диалог раздела: предложения с переводом, вопросы (первый вариант верный) и «найди все ошибки». */
export interface ReadingText {
  id: string;
  section: number;
  title: Bi;
  lines: Array<{ v: Bt; ru: string; words: WordGloss[] }>;
  questions: Array<{ q: Bi; options: Bi[] }>;
  /** Какие строки показать и какие слова в них испортить. */
  proof: { lines: number[]; wrong: Array<{ right: string; wrong: string; rule: string }> };
}
export interface TextsData {
  texts: ReadingText[];
}

export interface PracticeData {
  rules: Record<string, RulePractice>;
  sorts: SortItem[];
  quizzes: QuizItem[];
  matches: MatchItem[];
  signs: SignItem[];
  tables: TableItem[];
  commas: CommaItem[];
  schemes: SchemeItem[];
  parts: PartsItem[];
  families: Bt[][];
  derive: DeriveItem[];
  sounds: SoundItem[];
  /** Пары антонимов — ID слов курса. */
  antonyms: Array<[string, string]>;
  themes: ThemeItem[];
  /** ID слова курса → эмодзи. */
  emoji: Record<string, string>;
  /** Числа словами: 1–20, десятки, сотни, тысяча. */
  numbers: Record<string, Bt>;
  /** Часть речи (у имени — с родом или числом) по грамматической базе: ID слова → «noun:m», «verb», «adj»… Только однозначные. */
  classes: Record<string, string>;
  /** Имена и названия (беларусские и русские): на плитках остаются с большой буквы. */
  names: string[];
  /** Формы, которые есть только в учебнике 1918 г.: во вводе это не ошибка, а пометка. */
  old: string[];
  /**
   * Перевод предложения из плиток: какие чужие слова сюда не ставим — с ними получился бы второй верный перевод
   * («У нас ёсць дом» и плитка «хата»). ID предложения → слова с маленькой буквы, беларусские и русские.
   */
  avoid: Record<string, { be?: string[]; ru?: string[] }>;
}
