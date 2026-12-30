/** Прогноз повторений на неделю: столбик на каждый день, начиная с сегодняшнего. */
import { T } from '../i18n/i18n.tsx';

export function Forecast({ data }: { data: number[] }) {
  const max = Math.max(1, ...data);
  return (
    <div className="forecast" role="img" aria-label={data.join(', ')}>
      {data.map((n, i) => (
        <div key={i} className="fc-col">
          <span className="fc-n">{n}</span>
          <div className="fc-bar" style={{ height: `${Math.round((n / max) * 64) + 2}px` }} />
          <span className="fc-d">{i === 0 ? <T k="review.day0" /> : i === 1 ? <T k="review.day1" /> : `+${i}`}</span>
        </div>
      ))}
    </div>
  );
}
