/** Общие элементы интерфейса: переключатель, сегменты, окно, уведомление, «Паведаміць пра памылку». */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { T, useT } from '../i18n/i18n.tsx';
import { REPORT_URL, issueUrl } from '../config.ts';
import { Icon } from './Icons.tsx';
import { keepInside, takeFocus } from './focus.ts';

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" className="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} />;
}

export function Segmented<V extends string | number>({ value, options, onChange, label }: {
  value: V;
  options: Array<{ value: V; label: ReactNode }>;
  onChange: (v: V) => void;
  label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Открытые окна снизу вверх: Esc закрывает только верхнее. */
const stack: object[] = [];

export function Modal({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: ReactNode; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const back = useRef<Element | null>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open || !box.current) return;
    const me = {};
    stack.push(me);
    // фокус — в окно, а после закрытия — туда, откуда его открыли
    if (!box.current.contains(document.activeElement)) {
      back.current = document.activeElement;
      takeFocus(box.current);
    }
    const on = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== me || e.defaultPrevented) return;
      if (e.key === 'Escape') close.current();
      // подсказка у слова открыта поверх окна и стоит в странице отдельно — её не запираем
      if (e.key === 'Tab' && box.current && !document.querySelector('.word-tip')) keepInside(box.current, e);
    };
    window.addEventListener('keydown', on);
    return () => {
      stack.splice(stack.indexOf(me), 1);
      window.removeEventListener('keydown', on);
      if (document.activeElement === document.body && back.current?.isConnected) takeFocus(back.current as HTMLElement);
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="modal-back" onClick={onClose}>
      <div ref={box} className="modal" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

/** Каждое сообщение — новый объект: повтор того же текста показывается полное время, а не остаток прежнего. */
let toastSetter: ((m: { text: string } | null) => void) | null = null;
export function showToast(text: string): void {
  toastSetter?.({ text });
}
export function ToastHost() {
  const [msg, setMsg] = useState<{ text: string } | null>(null);
  useEffect(() => {
    toastSetter = setMsg;
    return () => {
      toastSetter = null;
    };
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2600);
    return () => clearTimeout(t);
  }, [msg]);
  // место для сообщений есть на странице всегда: иначе экранный диктор может пропустить первое
  return <div role="status">{msg && <div className="toast">{msg.text}</div>}</div>;
}

/**
 * Кнопка «Паведаміць пра памылку». Когда в src/app/config.ts вписан адрес репозитория GitHub (REPORT_URL),
 * кнопка открывает страницу новой заявки с адресом задания. Пока адреса нет — кнопка неактивна («хутка»).
 */
export function ReportButton({ screen, item }: { screen: string; item: string }) {
  const { t, lang } = useT();
  const icon = (
    <span style={{ width: 16, height: 16, display: 'inline-flex' }}>
      <Icon.flag />
    </span>
  );
  if (!REPORT_URL) {
    return (
      <button type="button" className="btn btn-ghost btn-small report-btn" disabled title={t('common.soon')}>
        {icon}
        <T k="report.button" />
        <span className="chip" style={{ padding: '0 8px', fontSize: '0.75rem' }}>
          <T k="common.soon" />
        </span>
      </button>
    );
  }
  return (
    <a className="btn btn-ghost btn-small report-btn" href={issueUrl(REPORT_URL, t('report.issue', { item }), `${t('report.where', { item, screen })}\n\n${t('report.what')}\n`)} target="_blank" rel="noopener noreferrer">
      {icon}
      <T k="report.button" />
    </a>
  );
}
