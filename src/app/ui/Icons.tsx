/** Иконки навигации (SVG, цвет — currentColor). */
const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export const Icon = {
  home: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg>
  ),
  review: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M20 11a8 8 0 1 0-2.3 5.6M20 4v7h-7" /></svg>
  ),
  dictionary: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 5v16M9 7h6" /></svg>
  ),
  study: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M7 4h11a2 2 0 0 1 2 2v11M4 8h11a2 2 0 0 1 2 2v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" /></svg>
  ),
  rules: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h6" /></svg>
  ),
  profile: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle {...P} cx="12" cy="8" r="4" /><path {...P} d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>
  ),
  settings: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle {...P} cx="12" cy="12" r="3" /><path {...P} d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12a7 7 0 0 0 .1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6A7 7 0 0 0 19 12z" /></svg>
  ),
  search: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle {...P} cx="10.5" cy="10.5" r="6.5" /><path {...P} d="M20 20l-4.8-4.8" /></svg>
  ),
  read: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M12 6.5C10 5 7 4.5 3.5 4.5v13c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2v-13C17 4.5 14 5 12 6.5zM12 6.5v13" /></svg>
  ),
  down: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} strokeWidth={2.4} d="M5.5 9l6.5 6.5L18.5 9" /></svg>
  ),
  sun: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle {...P} cx="12" cy="12" r="4.4" /><path {...P} d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.4 5.4l1.5 1.5M17.1 17.1l1.5 1.5M5.4 18.6l1.5-1.5M17.1 6.9l1.5-1.5" /></svg>
  ),
  moon: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M20 14.2A8.3 8.3 0 019.8 4 8.3 8.3 0 1020 14.2z" /></svg>
  ),
  text: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M3 18.5L8.2 5.5h.6L14 18.5M4.9 14h7.2" /><path {...P} d="M20.5 11.5v7M20.5 15a2.9 3.3 0 11-5.8 0 2.9 3.3 0 015.8 0z" /></svg>
  ),
  palette: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M12 3a9 9 0 100 18c1.5 0 2-1 1.7-2.1-.4-1.5.5-2.9 2.1-2.9H18a3 3 0 003-3.2C20.6 7.3 16.8 3 12 3z" /><path {...P} strokeWidth={2.6} d="M7.6 11.500h.01M10.5 7.400h.01M15.3 7.900h.01" /></svg>
  ),
  sound: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M4 9.500v5h3.500L12 18.500v-13L7.5 9.500z" /><path {...P} d="M15.5 9a4.2 4.2 0 010 6M18 6.500a7.8 7.8 0 010 11" /></svg>
  ),
  save: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M12 3.500v11M7.5 10.500L12 15l4.5-4.500M4.5 16v2.500a2 2 0 002 2h11a2 2 0 002-2V16" /></svg>
  ),
  info: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle {...P} cx="12" cy="12" r="9" /><path {...P} d="M12 11v5.5" /><path {...P} strokeWidth={2.6} d="M12 7.600h.01" /></svg>
  ),
  erase: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M9 5.500h10a2 2 0 012 2v9a2 2 0 01-2 2H9L2.8 12zM11.5 9.500l5 5M16.5 9.500l-5 5" /></svg>
  ),
  close: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M6 6l12 12M18 6L6 18" /></svg>
  ),
  flag: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M5 21V4h11l-2 4 2 4H5" /></svg>
  ),
  fire: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M12 21a6 6 0 0 0 6-6c0-4-3-6-4-10-2 2-3 4-3 6-1-1-2-2-2-4-2 2-3 5-3 8a6 6 0 0 0 6 6z" /></svg>
  ),
  heart: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 21s-7.5-4.6-9.4-9.1C1.3 8.6 3.4 5 6.9 5c2 0 3.6 1.1 5.1 3 1.5-1.9 3.1-3 5.1-3 3.5 0 5.6 3.6 4.3 6.9C19.5 16.4 12 21 12 21z" /></svg>
  ),
  check: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} strokeWidth={3} d="M5 12.5l4.5 4.5L19 7.5" /></svg>
  ),
  star: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" /></svg>
  ),
  snow: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M12 2.5v19M3.8 7.2l16.4 9.6M20.2 7.2L3.8 16.8M9.5 4.4L12 6.6l2.5-2.2M9.5 19.6l2.5-2.2 2.5 2.2M4.4 10.6l3.2-1.1-.7-3.3M19.6 13.4l-3.2 1.1.7 3.3M19.6 10.6l-3.2-1.1.7-3.3M4.4 13.4l3.2 1.1-.7 3.3" /></svg>
  ),
  bell: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 21h4" /></svg>
  ),
  clock: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle {...P} cx="12" cy="12" r="8.5" /><path {...P} d="M12 7.5V12l3 2" /></svg>
  ),
  target: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle {...P} cx="12" cy="12" r="8.5" /><circle {...P} cx="12" cy="12" r="4" /><circle cx="12" cy="12" r="1.2" fill="currentColor" /></svg>
  ),
  bolt: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M13 3L5 13.5h6L10 21l8-10.5h-6z" /></svg>
  ),
  road: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M5 20h9a4 4 0 0 0 0-8h-4a4 4 0 0 1 0-8h9M16.5 1.8L19 4l-2.5 2.2" /></svg>
  ),
  addWord: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM12 7v6M9 10h6" /></svg>
  ),
  pencil: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3" /></svg>
  ),
  calendar: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><rect {...P} x="4" y="5" width="16" height="15" rx="2" /><path {...P} d="M4 10h16M8.5 3v4M15.5 3v4" /></svg>
  ),
  chart: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path {...P} d="M5 20v-7M12 20V5M19 20v-10M3 20h18" /></svg>
  ),
  lock: () => (
    <svg viewBox="0 0 24 24" aria-hidden="true" width="26" height="26"><rect {...P} x="5" y="11" width="14" height="10" rx="2" /><path {...P} d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
  ),
};
