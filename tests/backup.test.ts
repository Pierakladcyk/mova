import { describe, it, expect } from 'vitest';
import { makeBackup, parseBackup, BACKUP_APP } from '../src/app/state/backup.ts';

describe('резервная копия', () => {
  it('экспорт и импорт дают те же данные', () => {
    const b = makeBackup({ kv: [['settings', { uiLang: 'ru' }]], events: [{ id: 1, verdict: 'correct' }] }, new Date('2026-11-29T10:00:00Z'));
    const r = parseBackup(JSON.stringify(b));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.backup.data.kv).toEqual([['settings', { uiLang: 'ru' }]]);
      expect(r.backup.data.srs).toEqual([]);
      expect(r.backup.app).toBe(BACKUP_APP);
    }
  });
  it('чужой или битый файл отклоняется', () => {
    expect(parseBackup('не json').ok).toBe(false);
    expect(parseBackup(JSON.stringify({ app: 'другое', version: 1, data: {} })).ok).toBe(false);
    expect(parseBackup(JSON.stringify({ app: BACKUP_APP, version: 99, data: {} })).ok).toBe(false);
    expect(parseBackup(JSON.stringify({ app: BACKUP_APP, version: 1, data: { kv: 'x' } })).ok).toBe(false);
  });
  it('файл первых версий, с рабочим названием, тоже принимается', () => {
    const r = parseBackup(JSON.stringify({ app: 'busel-old', version: 1, data: { kv: [['days', {}]] } }));
    expect(r.ok && r.backup.data.kv.length).toBe(1);
    expect(r.ok && r.backup.app).toBe(BACKUP_APP);
    expect(parseBackup(JSON.stringify({ app: 'movavi', version: 1, data: {} })).ok).toBe(false);
  });
  it('повреждённая запись внутри файла — отказ до того, как прогресс заменён', () => {
    const file = (data: object) => parseBackup(JSON.stringify({ app: BACKUP_APP, version: 1, data })).ok;
    const card = { id: 'w:дом', due: 1, s: 1, d: 5 };
    expect(file({ kv: [['days', {}]], srs: [card], events: [{ id: 1 }, { ts: 5 }] })).toBe(true);
    expect(file({ kv: [['days', {}], 'мусор'] })).toBe(false);
    expect(file({ kv: [[5, {}]] })).toBe(false);
    expect(file({ srs: [card, { due: 1 }] })).toBe(false);
    expect(file({ srs: [{ id: 'w:дом' }] })).toBe(false);
    expect(file({ srs: [null] })).toBe(false);
    expect(file({ events: [{ id: 'x' }] })).toBe(false);
  });
  it('испорченная дата в файле не мешает восстановить прогресс', () => {
    const r = parseBackup(JSON.stringify({ app: BACKUP_APP, version: 1, exportedAt: 'вчера', data: { kv: [['days', {}]] } }));
    expect(r.ok && r.backup.data.kv.length).toBe(1);
  });
});
