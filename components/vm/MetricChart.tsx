"use client";

import { useState, type PointerEvent } from "react";

export interface MetricSeries {
  name: string;
  values: (number | null)[];
}

export interface MetricChartProps {
  title: string;
  times: Date[];
  /** At most two, which share the one axis. */
  series: MetricSeries[];
  format: (value: number) => string;
  /** Top of the axis; without it the largest value shown. */
  max?: number;
  formatTime: (time: Date) => string;
}

const WIDTH = 400;
const HEIGHT = 120;
const LINE_COLORS = [
  "stroke-[#257de0] dark:stroke-[#338ced]",
  "stroke-[#f47230] dark:stroke-[#e76624]",
];
const KEY_COLORS = ["bg-[#257de0] dark:bg-[#338ced]", "bg-[#f47230] dark:bg-[#e76624]"];

/** A line over time with a crosshair. A missing value leaves a gap. */
export function MetricChart({ title, times, series, format, max, formatTime }: MetricChartProps) {
  const [hovered, setHovered] = useState<number | null>(null);

  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null);
  const top = max ?? (Math.max(0, ...all) || 1);
  const start = times[0]?.getTime() ?? 0;
  const span = (times[times.length - 1]?.getTime() ?? 0) - start || 1;
  const x = (i: number) => ((times[i].getTime() - start) / span) * WIDTH;
  const y = (v: number) => HEIGHT - (Math.min(v, top) / top) * HEIGHT;

  const path = (values: (number | null)[]) =>
    values
      .map((v, i) =>
        v == null ? "" : `${i === 0 || values[i - 1] == null ? "M" : "L"}${x(i)},${y(v)}`
      )
      .join("");

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = start + ((event.clientX - box.left) / box.width) * span;
    let nearest = 0;
    times.forEach((time, i) => {
      if (Math.abs(time.getTime() - at) < Math.abs(times[nearest].getTime() - at)) nearest = i;
    });
    setHovered(nearest);
  };

  // The values under the crosshair, or else the latest.
  const shown = hovered != null && hovered < times.length ? hovered : times.length - 1;

  return (
    <figure className="min-w-0">
      <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-sm font-medium text-content">{title}</span>
        <span className="flex flex-wrap gap-x-3 text-sm text-console-muted">
          {series.map((s, index) => {
            const value = s.values[shown];
            return (
              <span key={s.name} className="inline-flex items-center gap-1.5">
                {series.length > 1 && (
                  <>
                    <span className={`h-0.5 w-3 ${KEY_COLORS[index]}`} aria-hidden />
                    {s.name}
                  </>
                )}
                <span className="font-medium tabular-nums text-content">
                  {value == null ? "—" : format(value)}
                </span>
              </span>
            );
          })}
        </span>
      </figcaption>
      <div className="relative">
        <span className="absolute left-0 top-0 -translate-y-full text-xs text-console-muted">
          {format(top)}
        </span>
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          className="mt-4 h-28 w-full touch-none overflow-visible"
          role="img"
          aria-label={`${title} over time`}
          onPointerMove={onPointerMove}
          onPointerLeave={() => setHovered(null)}
        >
          <rect width={WIDTH} height={HEIGHT} fill="transparent" />
          {[0, HEIGHT / 2, HEIGHT].map((line) => (
            <line
              key={line}
              x1={0}
              x2={WIDTH}
              y1={line}
              y2={line}
              vectorEffect="non-scaling-stroke"
              className="stroke-gray-200 dark:stroke-gray-800"
            />
          ))}
          {hovered != null && hovered < times.length && (
            <line
              x1={x(hovered)}
              x2={x(hovered)}
              y1={0}
              y2={HEIGHT}
              vectorEffect="non-scaling-stroke"
              className="stroke-gray-400"
            />
          )}
          {series.map((s, index) => (
            <path
              key={s.name}
              d={path(s.values)}
              fill="none"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              className={LINE_COLORS[index]}
            />
          ))}
        </svg>
      </div>
      <div className="mt-1 flex justify-between text-xs text-console-muted">
        <span>{formatTime(times[0])}</span>
        {hovered != null && hovered < times.length && (
          <span className="font-medium text-content">{formatTime(times[hovered])}</span>
        )}
        <span>{formatTime(times[times.length - 1])}</span>
      </div>
    </figure>
  );
}
