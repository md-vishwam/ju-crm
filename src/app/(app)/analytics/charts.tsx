import { monthLabel, type Summary } from "@/lib/analytics-rules";

/**
 * Two plain charts drawn on the server (no chart library): revenue beside supplier cost each month,
 * and profit each month about a zero line. Hovering a bar shows its value. The tables below them
 * hold the same numbers.
 */

// Checked for colour-blind readers against the card colour (see DESIGN.md).
const REVENUE = "#008c80";
const COST = "#dd6b3d";
const PROFIT = "#0f4c4a";

const W = 600;
const H = 240;
const PAD = { left: 56, right: 8, top: 12, bottom: 28 };

const short = (n: number) => {
  const a = Math.abs(n);
  const s = a >= 1_000_000 ? `${Math.round(a / 100_000) / 10}m` : a >= 1000 ? `${Math.round(a / 100) / 10}k` : String(Math.round(a));
  return `${n < 0 ? "-" : ""}$${s}`;
};
const full = (n: number) => `AUD ${n.toLocaleString("en-AU", { maximumFractionDigits: 0 })}`;

/** Gridline values: zero and a few round steps up (and down) to the largest value. */
function ticks(min: number, max: number): number[] {
  const span = Math.max(max - min, 1);
  const raw = span / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + step / 2; v += step) out.push(Math.round(v));
  return out;
}

function Frame({ label, lo, hi, children, months }: { label: string; lo: number; hi: number; children: (y: (v: number) => number, x: (i: number) => number, band: number) => React.ReactNode; months: Summary["months"] }) {
  const t = ticks(lo, hi);
  const min = Math.min(...t, 0);
  const max = Math.max(...t, 0);
  const plotH = H - PAD.top - PAD.bottom;
  const y = (v: number) => PAD.top + plotH * (1 - (v - min) / (max - min || 1));
  const band = (W - PAD.left - PAD.right) / Math.max(months.length, 1);
  const x = (i: number) => PAD.left + band * i;
  const every = months.length > 18 ? 3 : months.length > 12 ? 2 : 1;
  return (
    // On a phone the chart keeps readable labels and scrolls sideways inside its box.
    <div className="-mx-1 overflow-x-auto px-1">
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full min-w-[540px]" role="img" aria-label={label}>
      {t.map((v) => (
        <g key={v}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke={v === 0 ? "#9a8f78" : "#e3dbc8"} strokeWidth={v === 0 ? 1 : 0.5} />
          <text x={PAD.left - 6} y={y(v) + 4} textAnchor="end" fontSize="12" fill="#6b6255">
            {short(v)}
          </text>
        </g>
      ))}
      {months.map((m, i) =>
        i % every === 0 ? (
          <text key={m.key} x={x(i) + band / 2} y={H - 8} textAnchor="middle" fontSize="12" fill="#6b6255">
            {monthLabel(m.key)}
          </text>
        ) : null,
      )}
      {children(y, x, band)}
    </svg>
    </div>
  );
}

/** A bar from the zero line to `v`, with 4px rounding on the end away from zero. */
function Bar({ x, w, y0, y1, fill, title }: { x: number; w: number; y0: number; y1: number; fill: string; title: string }) {
  const top = Math.min(y0, y1);
  const h = Math.abs(y1 - y0);
  if (h < 0.5) return null;
  const r = Math.min(4, h, w / 2);
  const up = y1 < y0;
  const d = up
    ? `M${x},${y0} V${top + r} Q${x},${top} ${x + r},${top} H${x + w - r} Q${x + w},${top} ${x + w},${top + r} V${y0} Z`
    : `M${x},${y0} V${top + h - r} Q${x},${top + h} ${x + r},${top + h} H${x + w - r} Q${x + w},${top + h} ${x + w},${top + h - r} V${y0} Z`;
  return (
    <path d={d} fill={fill}>
      <title>{title}</title>
    </path>
  );
}

export function RevenueCostChart({ months }: { months: Summary["months"] }) {
  const hi = Math.max(0, ...months.flatMap((m) => [m.revenue, m.cost]));
  return (
    <figure className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: REVENUE }} /> Revenue
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COST }} /> Paid to suppliers
        </span>
      </div>
      <Frame label="Revenue and supplier cost each month" lo={0} hi={hi} months={months}>
        {(y, x, band) =>
          months.map((m, i) => {
            const w = Math.max(2, Math.min(18, (band - 10) / 2));
            const mid = x(i) + band / 2;
            return (
              <g key={m.key}>
                <Bar x={mid - w - 1} w={w} y0={y(0)} y1={y(m.revenue)} fill={REVENUE} title={`${monthLabel(m.key)}: revenue ${full(m.revenue)} (${m.trips} trips)`} />
                <Bar x={mid + 1} w={w} y0={y(0)} y1={y(m.cost)} fill={COST} title={`${monthLabel(m.key)}: paid to suppliers ${full(m.cost)}`} />
              </g>
            );
          })
        }
      </Frame>
    </figure>
  );
}

export function ProfitChart({ months }: { months: Summary["months"] }) {
  const vals = months.map((m) => m.profit);
  return (
    <Frame label="Profit each month" lo={Math.min(0, ...vals)} hi={Math.max(0, ...vals)} months={months}>
      {(y, x, band) =>
        months.map((m, i) => {
          const w = Math.max(3, Math.min(28, band - 12));
          return <Bar key={m.key} x={x(i) + (band - w) / 2} w={w} y0={y(0)} y1={y(m.profit)} fill={PROFIT} title={`${monthLabel(m.key)}: profit ${full(m.profit)}`} />;
        })
      }
    </Frame>
  );
}
