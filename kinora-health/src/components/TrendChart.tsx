/** Dependency-free SVG trend chart with the normal range shaded. */
type Pt = { t: Date; v: number };

export function TrendChart({
  points,
  refLow,
  refHigh,
  unit,
  height = 120,
  label,
}: {
  points: Pt[];
  refLow?: number | null;
  refHigh?: number | null;
  unit?: string;
  height?: number;
  label: string;
}) {
  const W = 320;
  const H = height;
  const pad = { l: 34, r: 10, t: 10, b: 18 };
  if (points.length === 0) return null;
  const ts = points.map((p) => p.t.getTime());
  const vs = points.map((p) => p.v);
  const lo = Math.min(...vs, refLow ?? Infinity);
  const hi = Math.max(...vs, refHigh ?? -Infinity);
  const span = hi - lo || 1;
  const yMin = lo - span * 0.12;
  const yMax = hi + span * 0.12;
  const tMin = Math.min(...ts);
  const tMax = Math.max(...ts);
  const x = (t: number) => pad.l + ((t - tMin) / (tMax - tMin || 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - yMin) / (yMax - yMin)) * (H - pad.t - pad.b);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(p.t.getTime()).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
  const abnormal = (v: number) => (refLow != null && v < refLow) || (refHigh != null && v > refHigh);
  const last = points[points.length - 1];
  const fmt = (v: number) => (Math.abs(v) >= 100 ? Math.round(v).toString() : (Math.round(v * 10) / 10).toString());

  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${label}: latest ${fmt(last.v)} ${unit ?? ""}`}>
        {refLow != null && refHigh != null && (
          <rect x={pad.l} y={y(refHigh)} width={W - pad.l - pad.r} height={Math.max(0, y(refLow) - y(refHigh))} fill="#e3f4ec" />
        )}
        <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke="#e4ded4" />
        <text x={4} y={y(yMax - (yMax - yMin) * 0.12) + 4} fontSize="9" fill="#5b6b6c">{fmt(hi)}</text>
        <text x={4} y={y(yMin + (yMax - yMin) * 0.12) + 4} fontSize="9" fill="#5b6b6c">{fmt(lo)}</text>
        <path d={path} fill="none" stroke="#0F5C5C" strokeWidth="2" strokeLinejoin="round" />
        {points.map((p, i) => (
          <circle key={i} cx={x(p.t.getTime())} cy={y(p.v)} r={points.length > 20 ? 1.8 : 3.2} fill={abnormal(p.v) ? "#c53b3b" : "#0F5C5C"}>
            <title>{`${p.t.toLocaleString("en-IN")}: ${fmt(p.v)} ${unit ?? ""}`}</title>
          </circle>
        ))}
      </svg>
    </figure>
  );
}
