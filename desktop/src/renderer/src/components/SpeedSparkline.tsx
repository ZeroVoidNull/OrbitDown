import * as React from "react";
import type { SpeedSample } from "@/store/useTorrentsStore";

export function SpeedSparkline({
  samples,
  width = 220,
  height = 56,
}: {
  samples: SpeedSample[];
  width?: number;
  height?: number;
}) {
  const padded = samples.length >= 2 ? samples : [{ dl: 0, up: 0 }, ...(samples.length ? samples : [{ dl: 0, up: 0 }])];
  const peak = Math.max(
    1024,
    ...padded.map((s) => Math.max(s.dl, s.up)),
  );

  const buildPath = (selector: (s: SpeedSample) => number) => {
    const stepX = width / Math.max(1, padded.length - 1);
    return padded
      .map((sample, idx) => {
        const x = +(idx * stepX).toFixed(1);
        const ratio = Math.min(1, Math.max(0, selector(sample) / peak));
        const y = +(height - 4 - ratio * (height - 8)).toFixed(1);
        return `${idx === 0 ? "M" : "L"}${x},${y}`;
      })
      .join(" ");
  };

  const dlPath = buildPath((s) => s.dl);
  const upPath = buildPath((s) => s.up);

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="block overflow-visible"
      aria-hidden="true"
    >
      <line
        x1={0}
        y1={height - 4}
        x2={width}
        y2={height - 4}
        stroke="currentColor"
        strokeOpacity={0.14}
        strokeWidth={1}
      />
      <path
        d={upPath}
        fill="none"
        stroke="#16a34a"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0.85}
      />
      <path
        d={dlPath}
        fill="none"
        stroke="#2563eb"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
