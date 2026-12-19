import type { Visit } from '../domain/types';
import { formatDate, scoreColor } from './format';

/** Small line chart of overall score per visit (R20). Placeholder until M7 polishes it. */
export function ScoreTrend({ visits }: { visits: Visit[] }) {
  const pts = visits.filter((v) => v.overall != null);
  const w = 280;
  const h = 90;
  const pad = 18;
  const x = (i: number) => pad + (pts.length === 1 ? 0 : (i * (w - 2 * pad)) / (pts.length - 1));
  const y = (s: number) => h - pad - ((s - 1) / 9) * (h - 2 * pad);
  return (
    <section>
      <h2>Score over time</h2>
      <svg class="trend" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Scores: ${pts.map((p) => p.overall).join(', ')}`}>
        <polyline fill="none" stroke="currentColor" stroke-width="2" points={pts.map((p, i) => `${x(i)},${y(p.overall!)}`).join(' ')} />
        {pts.map((p, i) => (
          <g key={p.visit_id}>
            <circle cx={x(i)} cy={y(p.overall!)} r="5" fill={scoreColor(p.overall)} stroke="#fff" stroke-width="1.5" />
            <text x={x(i)} y={y(p.overall!) - 8} text-anchor="middle" font-size="11">{p.overall}</text>
            <text x={x(i)} y={h - 2} text-anchor="middle" font-size="9" fill="#666">{p.date ? formatDate(p.date) : `Visit ${i + 1}`}</text>
          </g>
        ))}
      </svg>
    </section>
  );
}
