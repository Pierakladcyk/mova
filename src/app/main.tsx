import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/fonts.css';
import './ui/theme.css';
import './ui/polish.css';
import './ui/motion.css';
import './ui/tasks.css';
import './ui/dict.css';
import './ui/progress.css';
import './ui/home.css';
import { App } from './App.tsx';
import { migrateCards } from './state/migrate.ts';

const render = () =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );

// сначала перенос прогресса после переименований (обычно доли секунды); не дольше 3 с — потом запускаемся в любом случае
let started = false;
const start = () => {
  if (started) return;
  started = true;
  render();
};
migrateCards().finally(start);

// установленное приложение (окно с ярлыка): просим браузер не стирать прогресс, если на диске мало места
if (matchMedia('(display-mode: standalone)').matches) {
  navigator.storage?.persisted?.()
    .then((p) => p || navigator.storage.persist())
    .catch(() => {});
}
setTimeout(start, 3000);
