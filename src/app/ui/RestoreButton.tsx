/** Кнопка «Восстановить прогресс из файла»: в настройках и на первом экране (новый телефон, переустановка). */
import { useRef, type ReactNode } from 'react';
import { useT } from '../i18n/i18n.tsx';
import { parseBackup } from '../state/backup.ts';
import { importAll } from '../state/db.ts';
import { showToast } from './components.tsx';

export function RestoreButton({ className, children }: { className: string; children: ReactNode }) {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  const restore = async (file: File) => {
    const parsed = parseBackup(await file.text());
    if (!parsed.ok) return showToast(t('settings.importError'));
    try {
      await importAll(parsed.backup);
    } catch {
      return showToast(t('settings.importError'));
    }
    showToast(t('settings.imported'));
    setTimeout(() => window.location.reload(), 900);
  };
  return (
    <>
      <button type="button" className={className} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void restore(f);
          e.target.value = '';
        }}
      />
    </>
  );
}
