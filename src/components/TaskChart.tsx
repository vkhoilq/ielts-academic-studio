"use client";

import type { Task1ChartSpec } from "@/lib/types";

const SERIES_COLORS = [
  "#4f46e5", // indigo-600
  "#0ea5e9", // sky-500
  "#10b981", // emerald-500
  "#f59e0b", // amber-500
  "#ec4899", // pink-500
  "#8b5cf6", // violet-500
];

function formatNumber(val: number): string {
  if (Number.isInteger(val)) return String(val);
  return Number(val.toFixed(1)).toString();
}

function niceMax(rawMax: number): number {
  if (rawMax <= 0) return 10;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const norm = rawMax / magnitude;
  let step = 1;
  if (norm <= 1.2) step = 1.2;
  else if (norm <= 1.5) step = 1.5;
  else if (norm <= 2) step = 2;
  else if (norm <= 3) step = 3;
  else if (norm <= 4) step = 4;
  else if (norm <= 5) step = 5;
  else if (norm <= 6) step = 6;
  else if (norm <= 8) step = 8;
  else step = 10;
  return step * magnitude;
}

function BarOrLineChart({ spec }: { spec: Task1ChartSpec }) {
  const width = 620;
  const height = 310;
  const pad = { top: 24, right: 24, bottom: 58, left: 56 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const allValues = spec.series.flatMap((s) => s.values);
  const rawMax = Math.max(...allValues, 1);
  const yMax = niceMax(rawMax);
  const ticks = 5;

  const count = spec.categories.length;
  const seriesCount = spec.series.length;

  const yPos = (val: number) => pad.top + plotH - (val / yMax) * plotH;

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto min-w-[340px] sm:min-w-[440px]"
        role="img"
        aria-label={spec.title}
      >
        {/* Horizontal gridlines + Y ticks */}
        {Array.from({ length: ticks + 1 }).map((_, idx) => {
          const val = (yMax / ticks) * idx;
          const y = yPos(val);
          return (
            <g key={idx}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                stroke="#e2e8f0"
                strokeDasharray={idx === 0 ? undefined : "3 3"}
              />
              <text
                x={pad.left - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-500 text-[11px]"
              >
                {formatNumber(val)}
              </text>
            </g>
          );
        })}

        {/* Y-axis label */}
        {spec.yAxisLabel || spec.unit ? (
          <text
            x={14}
            y={pad.top + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90, 14, ${pad.top + plotH / 2})`}
            className="fill-slate-600 text-[11px] font-medium"
          >
            {spec.yAxisLabel || spec.unit}
          </text>
        ) : null}

        {/* Bars or Lines */}
        {spec.chartType === "bar"
          ? spec.categories.map((cat, catIdx) => {
              const groupW = plotW / count;
              const innerW = groupW * 0.72;
              const barW = Math.max(8, innerW / seriesCount - 3);
              const groupStart = pad.left + catIdx * groupW + (groupW - innerW) / 2;

              return (
                <g key={cat}>
                  {spec.series.map((s, sIdx) => {
                    const val = s.values[catIdx] ?? 0;
                    const y = yPos(val);
                    const h = pad.top + plotH - y;
                    const x = groupStart + sIdx * (barW + 3);
                    const color = SERIES_COLORS[sIdx % SERIES_COLORS.length];
                    return (
                      <g key={s.name}>
                        <rect
                          x={x}
                          y={y}
                          width={barW}
                          height={Math.max(1, h)}
                          rx={3}
                          fill={color}
                        />
                        <text
                          x={x + barW / 2}
                          y={y - 4}
                          textAnchor="middle"
                          className="fill-slate-700 text-[10px] font-medium"
                        >
                          {formatNumber(val)}
                        </text>
                      </g>
                    );
                  })}
                  <text
                    x={pad.left + catIdx * groupW + groupW / 2}
                    y={pad.top + plotH + 18}
                    textAnchor="middle"
                    className="fill-slate-700 text-[11px]"
                  >
                    {cat.length > 14 ? `${cat.slice(0, 13)}…` : cat}
                  </text>
                </g>
              );
            })
          : (() => {
              const stepX = count > 1 ? plotW / (count - 1) : plotW;
              return (
                <g>
                  {spec.categories.map((cat, catIdx) => {
                    const x =
                      count > 1
                        ? pad.left + catIdx * stepX
                        : pad.left + plotW / 2;
                    return (
                      <text
                        key={cat}
                        x={x}
                        y={pad.top + plotH + 18}
                        textAnchor="middle"
                        className="fill-slate-700 text-[11px]"
                      >
                        {cat.length > 14 ? `${cat.slice(0, 13)}…` : cat}
                      </text>
                    );
                  })}

                  {spec.series.map((s, sIdx) => {
                    const color = SERIES_COLORS[sIdx % SERIES_COLORS.length];
                    const pts = spec.categories.map((_, idx) => {
                      const val = s.values[idx] ?? 0;
                      const x =
                        count > 1
                          ? pad.left + idx * stepX
                          : pad.left + plotW / 2;
                      const y = yPos(val);
                      return { x, y, val };
                    });
                    const d = pts
                      .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x} ${p.y}`)
                      .join(" ");

                    return (
                      <g key={s.name}>
                        <path
                          d={d}
                          fill="none"
                          stroke={color}
                          strokeWidth={2.5}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        {pts.map((p, idx) => (
                          <g key={idx}>
                            <circle
                              cx={p.x}
                              cy={p.y}
                              r={4}
                              fill="#ffffff"
                              stroke={color}
                              strokeWidth={2.5}
                            />
                            <text
                              x={p.x}
                              y={p.y - 8}
                              textAnchor="middle"
                              className="fill-slate-700 text-[10px] font-medium"
                            >
                              {formatNumber(p.val)}
                            </text>
                          </g>
                        ))}
                      </g>
                    );
                  })}
                </g>
              );
            })()}

        {/* X-axis baseline & label */}
        <line
          x1={pad.left}
          x2={width - pad.right}
          y1={pad.top + plotH}
          y2={pad.top + plotH}
          stroke="#94a3b8"
        />
        {spec.xAxisLabel ? (
          <text
            x={pad.left + plotW / 2}
            y={height - 10}
            textAnchor="middle"
            className="fill-slate-600 text-[11px] font-medium"
          >
            {spec.xAxisLabel}
          </text>
        ) : null}
      </svg>

      {/* Legend */}
      <div className="mt-2 flex flex-wrap items-center justify-center gap-4 text-xs text-slate-700">
        {spec.series.map((s, idx) => (
          <div key={s.name} className="flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-sm"
              style={{
                backgroundColor: SERIES_COLORS[idx % SERIES_COLORS.length],
              }}
            />
            <span className="font-medium">{s.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function PieCharts({ spec }: { spec: Task1ChartSpec }) {
  const pies = spec.series.slice(0, 2);

  return (
    <div className="space-y-4">
      <div
        className={`grid gap-6 ${
          pies.length > 1 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"
        }`}
      >
        {pies.map((series) => {
          const total =
            series.values.reduce((acc, v) => acc + Math.max(0, v), 0) || 1;
          let currentAngle = -Math.PI / 2;
          const cx = 100;
          const cy = 100;
          const r = 80;

          return (
            <div key={series.name} className="flex flex-col items-center">
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-600">
                {series.name}
              </div>
              <svg viewBox="0 0 200 200" className="h-48 w-48">
                {spec.categories.map((cat, idx) => {
                  const val = Math.max(0, series.values[idx] ?? 0);
                  const sliceAngle = (val / total) * Math.PI * 2;
                  const startAngle = currentAngle;
                  const endAngle = currentAngle + sliceAngle;
                  currentAngle = endAngle;

                  const x1 = cx + r * Math.cos(startAngle);
                  const y1 = cy + r * Math.sin(startAngle);
                  const x2 = cx + r * Math.cos(endAngle);
                  const y2 = cy + r * Math.sin(endAngle);
                  const largeArc = sliceAngle > Math.PI ? 1 : 0;

                  const midAngle = startAngle + sliceAngle / 2;
                  const lx = cx + r * 0.62 * Math.cos(midAngle);
                  const ly = cy + r * 0.62 * Math.sin(midAngle);
                  const pct = Math.round((val / total) * 100);
                  const color = SERIES_COLORS[idx % SERIES_COLORS.length];

                  if (val <= 0) return null;

                  return (
                    <g key={cat}>
                      <path
                        d={`M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`}
                        fill={color}
                        stroke="#ffffff"
                        strokeWidth={2}
                      />
                      {pct >= 6 ? (
                        <text
                          x={lx}
                          y={ly + 4}
                          textAnchor="middle"
                          className="fill-white text-[11px] font-semibold"
                        >
                          {pct}%
                        </text>
                      ) : null}
                    </g>
                  );
                })}
              </svg>
            </div>
          );
        })}
      </div>

      {/* Category Legend */}
      <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-slate-700">
        {spec.categories.map((cat, idx) => (
          <div key={cat} className="flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-sm"
              style={{
                backgroundColor: SERIES_COLORS[idx % SERIES_COLORS.length],
              }}
            />
            <span>{cat}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function DataTable({ spec }: { spec: Task1ChartSpec }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="min-w-full divide-y divide-slate-200 text-sm">
        <thead className="bg-slate-100">
          <tr>
            <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
              {spec.xAxisLabel || "Category"}
            </th>
            {spec.series.map((s) => (
              <th
                key={s.name}
                className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                {s.name}
                {spec.unit ? ` (${spec.unit})` : ""}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {spec.categories.map((cat, idx) => (
            <tr key={cat} className="hover:bg-slate-50">
              <td className="px-3 py-2 font-medium text-slate-800">{cat}</td>
              {spec.series.map((s) => (
                <td
                  key={s.name}
                  className="px-3 py-2 text-right font-mono text-slate-700"
                >
                  {formatNumber(s.values[idx] ?? 0)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TaskChart({ spec }: { spec: Task1ChartSpec }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-slate-900">{spec.title}</h3>
        {spec.subtitle ? (
          <p className="text-xs text-slate-500 mt-0.5">{spec.subtitle}</p>
        ) : null}
        {spec.unit && spec.chartType !== "table" ? (
          <p className="text-[11px] font-medium text-slate-500 mt-0.5">
            Unit: {spec.unit}
          </p>
        ) : null}
      </div>

      {spec.chartType === "table" ? (
        <DataTable spec={spec} />
      ) : spec.chartType === "pie" ? (
        <PieCharts spec={spec} />
      ) : (
        <BarOrLineChart spec={spec} />
      )}
    </div>
  );
}
