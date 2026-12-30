/**
 * Таблица всех форм слова: окончание выделено цветом, буквы, которые чередуются в основе, подчёркнуты.
 * Формы берутся из словаря как есть; пустая клетка значит, что такой формы в словаре нет.
 */
import { Fragment, type ReactNode } from 'react';
import type { Cell, TableSection, WordTable } from '../../core/dictionary/table.ts';
import { T } from '../i18n/i18n.tsx';
import { useSettings } from '../state/settings.tsx';

const VOWELS = 'аеёіоуыэюя';

/** Форма с ударением, выделенным окончанием и чередованием. */
export function FormText({ c }: { c: Cell }) {
  const { settings } = useSettings();
  let v = 0;
  const chars = [...c.f].map((ch, i) => {
    const low = ch.toLowerCase();
    const stressed = VOWELS.includes(low) && ++v === c.s && low !== 'ё' && settings.stressMaterial;
    const cls = i >= c.end ? 'end' : c.alt && i >= c.alt[0] && i < c.alt[1] ? 'alt' : '';
    return { ch, cls, stressed };
  });
  // соседние буквы одного вида — одним элементом, чтобы подчёркивание было сплошным
  const runs: Array<{ cls: string; list: typeof chars }> = [];
  for (const x of chars) {
    const last = runs[runs.length - 1];
    if (last && last.cls === x.cls) last.list.push(x);
    else runs.push({ cls: x.cls, list: [x] });
  }
  return (
    <span className="wf-form w" lang="be">
      {runs.map((r, i) => {
        const inner = r.list.map((x, j) => (x.stressed ? <span key={j} className={x.ch === x.ch.toUpperCase() ? 'sv up' : 'sv'}>{x.ch}</span> : <Fragment key={j}>{x.ch}</Fragment>));
        return r.cls ? (
          <span key={i} className={`wf-${r.cls}`}>
            {inner}
          </span>
        ) : (
          <Fragment key={i}>{inner}</Fragment>
        );
      })}
      {c.src === 'rule' && <sup className="wf-src">1918</sup>}
      {c.src === 'model' && <sup className="wf-src">≈</sup>}
    </span>
  );
}

function CellView({ list }: { list: Cell[] }) {
  if (!list.length) return <span className="muted">—</span>;
  return (
    <>
      {list.map((c, i) => (
        <span key={i} className="wf-var">
          <FormText c={c} />
        </span>
      ))}
    </>
  );
}

/** Заголовок строки: падеж с вопросом, лицо, время. */
function RowHead({ section, h }: { section: TableSection; h: string }) {
  if (section.k === 'cases') {
    return (
      <>
        <T k={`forms.case.${h}`} />
        <small>
          <T k={`forms.q.${h}`} />
        </small>
      </>
    );
  }
  return <T k={`forms.row.${h}`} />;
}

/** Одна строка с тремя-четырьмя столбцами (прошедшее время) на телефоне не помещается — показываем столбиком. */
function Upright({ s }: { s: TableSection }) {
  return (
    <table role="table" className="wf-table cols1">
      <tbody role="rowgroup">
        {s.cols.map((c, i) => (
          <tr key={c} role="row">
            <th role="rowheader" scope="row">
              <T k={`forms.col.${c}`} />
            </th>
            <td role="cell">
              <CellView list={s.rows[0]!.cells[i]!} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Пояснения под таблицей: что значат цвет, подчёркивание и значки. */
function Legend({ all }: { all: Cell[] }) {
  const { settings } = useSettings();
  const has = (src: Cell['src']) => all.some((c) => c.src === src);
  const list: ReactNode[] = [];
  if (all.some((c) => c.end < c.f.length))
    list.push(
      <span key="end" className="wf-end">
        <T k="forms.legend.end" />
      </span>,
    );
  if (all.some((c) => c.alt))
    list.push(
      <span key="alt" className="wf-alt">
        <T k="forms.legend.alt" />
      </span>,
    );
  if (has('rule'))
    list.push(
      <span key="rule">
        <sup className="wf-src">1918</sup> <T k="forms.legend.rule" />
      </span>,
    );
  if (has('model'))
    list.push(
      <span key="model">
        <sup className="wf-src">≈</sup> <T k="forms.legend.model" />
      </span>,
    );
  if (settings.stressMaterial && all.some((c) => !c.s)) list.push(<T key="nostress" k="forms.legend.nostress" />);
  return list.length ? <p className="muted wf-note wf-legend">{list}</p> : null;
}

/** Две колонки помещаются рядом на экране телефона: самая длинная форма — не больше 13 букв (с пометкой «1918» — 11). */
const fits = (s: TableSection) => s.cols.length === 2 && s.rows.every((r) => r.cells.flat().every((c) => c.f.length + (c.src === 'rule' || c.src === 'model' ? 2 : 0) <= 13));

export function FormsTable({ table }: { table: WordTable }) {
  const all = [...table.sections.flatMap((s) => s.rows.flatMap((r) => r.cells.flat())), ...table.other];
  return (
    <div className="wf">
      {table.sections.map((s) => (
        <div key={s.k} className="wf-sec">
          {!['cases', 'one', 'degrees', 'inf'].includes(s.k) && (
            <h4>
              <T k={`forms.sec.${s.k}`} />
            </h4>
          )}
          {s.rows.length === 1 && s.cols.length > 2 ? <Upright s={s} /> : (
          <div className="wf-scroll">
            <table role="table" className={`wf-table cols${s.cols.length}${fits(s) ? ' fit' : ''}`}>
              {s.cols.length > 1 && (
                <thead role="rowgroup">
                  <tr role="row">
                    <td role="cell" />
                    {s.cols.map((c) => (
                      <th key={c} role="columnheader" scope="col">
                        <T k={`forms.col.${c}`} />
                      </th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody role="rowgroup">
                {s.rows.map((r) => (
                  <tr key={r.h} role="row">
                    <th role="rowheader" scope="row">
                      <RowHead section={s} h={r.h} />
                    </th>
                    {r.cells.map((c, i) => (
                      <td key={i} role="cell">
                        <CellView list={c} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </div>
      ))}
      {table.noAcc && (
        <p className="muted wf-note">
          <T k="forms.noAcc" />
        </p>
      )}
      {table.other.length > 0 && (
        <div className="wf-sec">
          <h4>
            <T k="forms.other" />
          </h4>
          <p className="wf-others">
            {table.other.map((c, i) => (
              <span key={i} className="wf-var">
                <FormText c={{ ...c, src: 'dict' }} />
              </span>
            ))}
          </p>
          <p className="muted wf-note">
            <T k="forms.otherNote" />
          </p>
        </div>
      )}
      <Legend all={all} />
    </div>
  );
}
